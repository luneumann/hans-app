import type { Api, Household } from "../api";
import { toApiError } from "../errors";
import type { WifiMemory } from "../wifiMemory";
import { isUnfinished, NEW_SPARROW, type Room } from "../readings";
import { ConnectFlow, type LinkStep } from "./connect";
import type { SparrowInfo, SparrowRadio } from "./radio";

export { JOIN_DEADLINE_MS, type LinkStep, type Problem, type Stuck } from "./connect";

export type Step =
  | LinkStep
  | { at: "check" }
  | { at: "home"; busy?: boolean; error?: string }
  | { at: "resume"; busy?: boolean }
  | { at: "known"; room: Room }
  | { at: "room"; name: string; outdoor: boolean; busy?: boolean; error?: string }
  | { at: "waiting"; name: string; slow: boolean }
  /** benannt und verbunden, aber noch ohne Messwert */
  | { at: "connected"; name: string }
  | { at: "done"; name: string; room: Room | null; needsOutdoor: boolean };

/** add: neuer Sparrow · wifi: nur das WLAN wechseln · resume: ein angefangener, bei dem nur der Raum oder alles fehlt */
export type Start =
  | { mode: "add"; household: Household | null }
  | { mode: "wifi"; household: Household }
  | { mode: "resume"; household: Household; room: Room };

type Deps = {
  api: Pick<Api, "createHousehold" | "rooms" | "canRegister" | "registerSparrow" | "updateDevice" | "removeDevice">;
  radio: SparrowRadio;
  /** Gemerkte WLAN-Passwörter. Fehlt das, gibt es keinen Vorschlag. */
  wifi?: WifiMemory | null;
  sleep?: (ms: number) => Promise<void>;
};

const POLL_MS = 3000;
const SILENT_AFTER = 3; // so viele Abfragen Geduld, wenn er sich meldet, aber nichts misst
const SLOW_AFTER = 20; // so viele Abfragen, dann „dauert länger“
/**
 * Der Weg von der Suche bis zum ersten Messwert, nach docs/SPARROW-EINRICHTUNG.md.
 *
 * Angemeldet wird vor dem WLAN, mit dem Platzhalter „Neuer Sparrow“ als Raum: Sonst weist der Server die
 * erste Meldung ab. Bricht jemand danach ab, erkennt die Übersicht am Platzhalter, dass noch etwas fehlt.
 * Ein Sparrow, der schon zur Wohnung gehört, wird nie noch einmal angemeldet, denn das überschriebe seinen Raum.
 */
export class SetupFlow extends ConnectFlow<SparrowInfo, Step> {
  protected readonly it = "den Sparrow";
  household: Household | null;
  /** Der Sparrow gehört schon zur Wohnung, hat aber noch keinen Raum. */
  unfinished: string | null = null;
  /** Die Antwort aufs Anmelden ging verloren: Er kann schon zur Wohnung gehören. */
  private unsure = false;
  private device: string | null = null;
  /** Er hat schon gemessen: Freigeben würde den Verlauf löschen. */
  private measured = false;

  constructor(private deps: Deps, readonly start: Start) {
    super(deps.radio, deps.sleep, deps.wifi);
    this.household = start.household;
    if (start.mode === "resume") {
      this.device = this.unfinished = start.room.id;
      this.measured = !!start.room.latest;
      // Hat er sich schon gemeldet, ist er im WLAN, und Bluetooth fände ihn nicht mehr: Es fehlt nur der Raum
      this.step = start.room.latest || start.room.seenAt ? { at: "room", name: "", outdoor: false } : { at: "resume" };
    } else this.step = start.mode === "add" ? { at: "check" } : { at: "guide" };
  }

  /** Was beim Schließen auf dem Spiel steht. */
  get leaving(): "free" | "unfinished" | "joining" {
    if (this.step.at === "joining") return "joining";
    return this.unfinished ? "unfinished" : "free";
  }

  /** Gehört er (vielleicht) schon zur Wohnung, muss es von überall einen Weg zurück in die Übersicht geben. */
  get resumable(): boolean { return !!this.unfinished || this.unsure; }

  /** „Weiter einrichten“: Vielleicht hat er sich gemeldet, seit die Übersicht geladen wurde. */
  async resume() {
    if (this.step.at !== "resume" || this.step.busy) return;
    const ok = this.begin();
    this.go({ at: "resume", busy: true });
    const rooms = await this.deps.api.rooms(this.household!.id).catch(() => null); // ohne Netz: der Weg über Bluetooth
    if (!ok()) return;
    const room = rooms?.find((r) => r.id === this.device);
    if (!room?.latest && !room?.seenAt) return this.toGuide();
    this.measured = !!room.latest;
    this.go({ at: "room", name: "", outdoor: false });
  }

  /** „Nochmal versuchen“ */
  async again() {
    const { step } = this;
    if (step.at !== "problem") return;
    if (step.kind === "not_ready" || (step.kind === "server" && !this.name)) return this.check();
    if (step.kind === "server") return this.choose(this.name);
    return this.search();
  }

  // Wohnung -------------------------------------------------------------------------------------
  /** Geht das Anmelden überhaupt schon? Sonst bliebe am Ende eine leere Wohnung zurück. */
  async check() {
    const ok = this.begin();
    this.go({ at: "check" });
    try {
      const ready = await this.deps.api.canRegister();
      if (!ok()) return;
      if (!ready) return this.problem("not_ready");
      this.go(this.household ? { at: "guide" } : { at: "home" });
    } catch (e) {
      if (ok()) this.trouble(e);
    }
  }

  async nameHome(name: string) {
    const ok = this.begin();
    this.go({ at: "home", busy: true });
    try {
      const id = await this.deps.api.createHousehold(name);
      this.household = { id, name, role: "owner" };
      if (ok()) this.go({ at: "guide" });
    } catch (e) {
      if (ok()) this.go({ at: "home", error: toApiError(e).message });
    }
  }

  // Sparrow finden und anmelden -----------------------------------------------------------------
  protected async admit(info: SparrowInfo, ok: () => boolean) {
    const { api } = this.deps;
    const home = this.household!.id;
    const mine = (await api.rooms(home)).find((r) => r.id === info.id);
    if (!ok()) return;
    if (!mine && this.start.mode === "wifi") return this.problem("foreign");
    if (mine && !isUnfinished(mine)) {
      this.device = mine.id;
      this.unfinished = null;
      if (this.start.mode !== "wifi") return this.go({ at: "known", room: mine });
    } else {
      if (!mine) {
        const r = await api.registerSparrow(home, info, NEW_SPARROW, false).catch((e) => {
          const { kind } = toApiError(e);
          this.unsure = kind === "offline" || kind === "other"; // alles andere ist eine klare Absage
          throw e;
        });
        if (r.status !== "ok") {
          if (ok()) this.problem(r.status, { minutes: r.minutes });
          return;
        }
      }
      this.unsure = false;
      this.device = this.unfinished = info.id;
      this.measured = !!mine?.latest;
    }
    if (ok()) await this.carryOn(ok);
  }

  // WLAN ----------------------------------------------------------------------------------------
  /** Bei einem schon eingerichteten: sein WLAN wechseln. */
  async changeWifi() {
    if (!this.link) return this.search();
    const ok = this.begin();
    try {
      await this.carryOn(ok);
    } catch (e) {
      if (ok()) this.trouble(e);
    }
  }

  protected same = (info: SparrowInfo) => info.id === this.device;

  protected joined() {
    if (this.unfinished) this.go({ at: "room", name: "", outdoor: false });
    else this.go({ at: "done", name: "", room: null, needsOutdoor: false }); // nur das WLAN gewechselt
  }

  // Raum ----------------------------------------------------------------------------------------
  async saveRoom(name: string, outdoor: boolean) {
    if (!this.device || (this.step.at === "room" && this.step.busy)) return;
    const ok = this.begin();
    this.go({ at: "room", name, outdoor, busy: true });
    try {
      await this.deps.api.updateDevice(this.device, name, outdoor);
      this.unfinished = null;
      if (ok()) await this.firstValue(name);
    } catch (e) {
      if (ok()) this.go({ at: "room", name, outdoor, error: toApiError(e).message });
    }
  }

  // Fertig --------------------------------------------------------------------------------------
  private async firstValue(name: string) {
    const ok = this.begin();
    this.go({ at: "waiting", name, slow: false });
    for (let i = 1; ; i++) {
      const rooms = await this.deps.api.rooms(this.household!.id).catch(() => null);
      if (!ok()) return;
      const room = rooms?.find((r) => r.id === this.device);
      if (room?.latest) return this.go({ at: "done", name, room, needsOutdoor: !rooms!.some((r) => r.outdoor) });
      if (room?.seenAt && i >= SILENT_AFTER) return this.go({ at: "connected", name });
      if (i === SLOW_AFTER) this.go({ at: "waiting", name, slow: true });
      await this.sleep(POLL_MS);
      if (!ok()) return;
    }
  }

  another() {
    this.device = this.unfinished = null;
    this.unsure = false;
    this.toGuide();
  }

  get discardable(): boolean {
    return !!this.unfinished && !this.measured;
  }

  /** „Doch nicht hinzufügen“: gibt den Sparrow frei. Wirft, wenn es nicht klappt. */
  async discard() {
    if (!this.unfinished || !this.discardable) return;
    this.stop();
    await this.deps.api.removeDevice(this.unfinished);
    this.unfinished = this.device = null;
  }
}
