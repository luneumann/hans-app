import type { Api, Household } from "../api";
import { toApiError } from "../errors";
import { isUnfinished, NEW_SPARROW, type Room } from "../readings";
import { RadioError, type Net, type SparrowInfo, type SparrowLink, type SparrowRadio, type SparrowStatus } from "./radio";

/**
 * bt_off, bt_denied, not_found, lost, update: rund ums Bluetooth · foreign: gehört nicht zur Wohnung (WLAN-Wechsel)
 * taken, full, limited: Antworten beim Anmelden · not_ready: Die Datenbank kann es noch nicht · server: Fehler mit Text
 */
export type Problem = "bt_off" | "bt_denied" | "not_found" | "lost" | "update" | "foreign" | "taken" | "full" | "limited" | "not_ready" | "server";
/** Er hängt beim Verbinden fest, prüft aber selbst weiter. */
export type Stuck = "wifi_failed" | "no_internet" | "server_unreachable";

export type Step =
  | { at: "check" }
  | { at: "home"; busy?: boolean; error?: string }
  | { at: "resume" }
  | { at: "guide" }
  | { at: "search"; what: "search" | "connect" | "restart" }
  | { at: "choose"; names: string[] }
  | { at: "known"; room: Room }
  | { at: "problem"; kind: Problem; text?: string; minutes?: number }
  | { at: "nets"; nets: Net[] | null; error?: string }
  | { at: "password"; net: Net; error?: string }
  | { at: "joining"; ssid: string | null; phase: "connecting" | "checking"; stuck?: Stuck; gaveUp?: boolean }
  | { at: "room"; name: string; outdoor: boolean; busy?: boolean; error?: string }
  | { at: "waiting"; name: string; slow: boolean }
  | { at: "done"; name: string; room: Room | null; needsOutdoor: boolean };

/** add: neuer Sparrow · wifi: nur das WLAN wechseln · resume: ein angefangener, bei dem nur der Raum oder alles fehlt */
export type Start =
  | { mode: "add"; household: Household | null }
  | { mode: "wifi"; household: Household }
  | { mode: "resume"; household: Household; room: Room };

type Deps = {
  api: Pick<Api, "createHousehold" | "rooms" | "canRegister" | "registerSparrow" | "updateDevice" | "removeDevice">;
  radio: SparrowRadio;
  sleep?: (ms: number) => Promise<void>;
};

const POLL_MS = 3000;
const SLOW_AFTER = 20; // so viele Abfragen, dann „dauert länger“
/**
 * So lange fragt die App nach der WLAN-Übergabe hans-status ab, nach der Uhr ab der Antwort auf apply
 * (beim WLAN-Wechsel ohne Übergabe ab Beginn der Abfrage), Anfragezeit eingerechnet. Festgelegt von „Sparrow Code“:
 * nach 45 s ohne WLAN meldet der Sparrow selbst wifi_failed, die Internetprüfung braucht danach bis zu etwa 15 s.
 */
export const JOIN_DEADLINE_MS = 75_000;

/**
 * Der Weg von der Suche bis zum ersten Messwert, nach docs/SPARROW-EINRICHTUNG.md.
 *
 * Angemeldet wird vor dem WLAN, mit dem Platzhalter „Neuer Sparrow“ als Raum: Sonst weist der Server die
 * erste Meldung ab. Bricht jemand danach ab, erkennt die Übersicht am Platzhalter, dass noch etwas fehlt.
 * Ein Sparrow, der schon zur Wohnung gehört, wird nie noch einmal angemeldet, denn das überschriebe seinen Raum.
 */
export class SetupFlow {
  step: Step;
  household: Household | null;
  /** Der Sparrow gehört schon zur Wohnung, hat aber noch keinen Raum. */
  unfinished: string | null = null;
  private device: string | null = null;
  /** Er hat schon gemessen: Freigeben würde den Verlauf löschen. */
  private measured = false;
  private name = "";
  private link: SparrowLink | null = null;
  private nets: Net[] = [];
  private run = 0;
  private listeners = new Set<() => void>();
  private sleep: (ms: number) => Promise<void>;

  constructor(private deps: Deps, readonly start: Start) {
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.household = start.household;
    if (start.mode === "resume") {
      this.device = this.unfinished = start.room.id;
      this.measured = !!start.room.latest;
      this.step = start.room.latest ? { at: "room", name: "", outdoor: false } : { at: "resume" };
    } else this.step = start.mode === "add" ? { at: "check" } : { at: "guide" };
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => { this.listeners.delete(l); };
  };
  current = () => this.step;

  private go(step: Step) {
    this.step = step;
    this.listeners.forEach((l) => l());
  }

  /** Neuer Anlauf. Antworten älterer Anläufe dürfen nichts mehr anzeigen. */
  private begin(): () => boolean {
    const me = ++this.run;
    return () => me === this.run;
  }

  private hangUp() {
    this.link?.close();
    this.link = null;
  }

  /** Fenster zu: Laufendes verfällt. */
  stop() {
    this.run++;
    this.hangUp();
  }

  /** Was beim Schließen auf dem Spiel steht. */
  get leaving(): "free" | "unfinished" | "joining" {
    if (this.step.at === "joining") return "joining";
    return this.unfinished ? "unfinished" : "free";
  }

  private problem(kind: Problem, more: { text?: string; minutes?: number } = {}) {
    this.hangUp();
    this.go({ at: "problem", kind, ...more });
  }

  private trouble(e: unknown) {
    if (e instanceof RadioError) return this.problem(e.kind);
    const err = toApiError(e);
    if (err.kind === "setup") this.problem("not_ready");
    else this.problem("server", { text: err.message });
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
  toGuide() {
    this.begin();
    this.hangUp();
    this.name = "";
    this.go({ at: "guide" });
  }

  async search() {
    const ok = this.begin();
    this.hangUp();
    this.name = "";
    this.go({ at: "search", what: "search" });
    try {
      const state = await this.deps.radio.state();
      if (!ok()) return;
      if (state !== "on") return this.problem(state === "off" ? "bt_off" : "bt_denied");
      const names = await this.deps.radio.search();
      if (ok()) this.go({ at: "choose", names });
    } catch (e) {
      if (ok()) this.trouble(e);
    }
  }

  async choose(name: string) {
    const ok = this.begin();
    this.hangUp();
    this.name = name;
    this.go({ at: "search", what: "connect" });
    try {
      const info = await this.connect(ok);
      if (info) await this.admit(info, ok);
    } catch (e) {
      if (ok()) this.trouble(e);
    }
  }

  private async connect(ok: () => boolean): Promise<SparrowInfo | null> {
    const link = await this.deps.radio.connect(this.name);
    if (!ok()) {
      link.close();
      return null;
    }
    this.link = link;
    const info = await link.info();
    return ok() ? info : null;
  }

  private async admit(info: SparrowInfo, ok: () => boolean) {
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
        const r = await api.registerSparrow(home, info, NEW_SPARROW, false);
        if (r.status !== "ok") {
          if (ok()) this.problem(r.status, { minutes: r.minutes });
          return;
        }
      }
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

  /** Nach einem Abriss kann der Sparrow schon weiter sein, dann nicht noch einmal von vorn. */
  private async carryOn(ok: () => boolean) {
    const status = await this.link!.status();
    if (!ok()) return;
    if (status === "waiting" || status === "wrong_password" || status === "network_not_found") return this.look(ok);
    return this.watch(null, ok);
  }

  async scan() {
    if (!this.link) return this.search();
    const ok = this.begin();
    try {
      await this.look(ok);
    } catch (e) {
      if (ok()) this.trouble(e);
    }
  }

  private async look(ok: () => boolean) {
    this.go({ at: "nets", nets: null });
    const found = await this.link!.scan();
    if (!ok()) return;
    // Ein Name steht oft mehrfach in der Luft (Repeater): der stärkste zählt
    const best = new Map<string, Net>();
    for (const n of found) if (n.ssid && n.signal > (best.get(n.ssid)?.signal ?? -1)) best.set(n.ssid, n);
    this.nets = [...best.values()].sort((a, b) => b.signal - a.signal);
    this.go({ at: "nets", nets: this.nets });
  }

  pick(net: Net) {
    if (net.sec === "unsupported") return;
    if (net.sec === "open") this.join(net, "");
    else this.go({ at: "password", net });
  }

  toNets() {
    this.begin();
    this.go({ at: "nets", nets: this.nets });
  }

  async join(net: Net, password: string) {
    const link = this.link;
    if (!link) return this.search();
    const ok = this.begin();
    this.go({ at: "joining", ssid: net.ssid, phase: "connecting" });
    try {
      const taken = await link.join(net, password);
      if (!ok()) return;
      if (!taken) return this.go({ at: "joining", ssid: net.ssid, phase: "connecting", stuck: "wifi_failed" });
      await this.watch(net, ok);
    } catch (e) {
      if (ok()) this.trouble(e);
    }
  }

  /** Fragt den Sparrow, wie weit er ist, bis er online ist, jemand etwas ändern muss oder die Frist um ist. */
  private async watch(net: Net | null, ok: () => boolean) {
    const ssid = net?.ssid ?? null;
    const deadline = Date.now() + JOIN_DEADLINE_MS;
    const phase = (status: SparrowStatus) => (status === "waiting" || status === "connecting" || status === "wifi_failed" ? "connecting" : "checking");
    const show = (status: SparrowStatus, stuck?: Stuck, gaveUp?: boolean) => this.go({ at: "joining", ssid, phase: phase(status), stuck, ...(gaveUp && { gaveUp }) });
    let last: SparrowStatus = "waiting";
    for (let first = true; ; first = false) {
      const left = deadline - Date.now();
      // Frist um: nicht weiter fragen. Kam zuletzt kein Internet, bleibt es dabei, sonst antwortet das WLAN nicht
      if (left <= 0) return show(last, last === "no_internet" || last === "server_unreachable" ? last : "wifi_failed", true);
      await this.sleep(Math.min(first ? 1500 : 1000, left)); // gleich nach der Übergabe könnte noch der alte Zustand dastehen
      if (!ok()) return;
      const status = await this.link!.status();
      if (!ok()) return;
      last = status;
      switch (status) {
        case "online": return this.joined(ok);
        case "wrong_password":
          return this.go(net && net.sec !== "open"
            ? { at: "password", net, error: "Das hat nicht geklappt. Prüf das Passwort." }
            : { at: "nets", nets: this.nets, error: "Das WLAN hat den Sparrow nicht hereingelassen. Versuch es noch einmal." });
        case "network_not_found":
          return this.go({ at: "nets", nets: this.nets, error: `${ssid ? `„${ssid}“` : "Das WLAN"} ist gerade nicht zu finden. Stell den Sparrow näher an den Router.` });
        case "wifi_failed":
          return show(status, status);
        case "no_internet":
        case "server_unreachable":
          show(status, status); // der Sparrow prüft selbst neu, also weiter fragen
          break;
        default:
          show(status);
      }
    }
  }

  private async joined(ok: () => boolean) {
    // Klappt das Beenden nicht, startet er trotzdem, sobald seine Einrichtung abläuft
    await this.link?.end("done").catch(() => {});
    if (!ok()) return;
    this.hangUp();
    if (this.unfinished) this.go({ at: "room", name: "", outdoor: false });
    else this.go({ at: "done", name: "", room: null, needsOutdoor: false }); // nur das WLAN gewechselt
  }

  /** Anderes WLAN, obwohl der Sparrow schon mit einem beschäftigt ist: Dafür muss er neu starten. */
  async otherWifi() {
    const ok = this.begin();
    this.go({ at: "search", what: "restart" });
    await this.link?.end("again").catch(() => {});
    this.hangUp();
    for (let i = 0; i < 3; i++) {
      await this.sleep(i ? 2000 : 6000);
      if (!ok()) return;
      try {
        const info = await this.connect(ok);
        if (!info) return;
        if (info.id !== this.device) return this.problem("lost");
        return await this.carryOn(ok);
      } catch (e) {
        if (!ok()) return;
        this.hangUp();
        if (i === 2) this.trouble(e);
      }
    }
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
      if (i === SLOW_AFTER) this.go({ at: "waiting", name, slow: true });
      await this.sleep(POLL_MS);
      if (!ok()) return;
    }
  }

  another() {
    this.device = this.unfinished = null;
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
