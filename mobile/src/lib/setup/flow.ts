import type { Api, Household } from "../api";
import { errorText } from "../errors";
import { isUnfinished, NEW_SPARROW, type Room } from "../readings";
import { parsePairCode } from "./code";
import { RadioError, type JoinPhase, type JoinReason, type Net, type SparrowLink, type SparrowRadio } from "./radio";

export type Problem = "bt_off" | "bt_denied" | "not_found" | "lost" | "code";

export type Step =
  | { at: "home"; busy?: boolean; error?: string }
  | { at: "resume" }
  | { at: "code"; code: string; busy?: boolean; error?: string }
  | { at: "known"; room: Room }
  | { at: "search" }
  | { at: "problem"; kind: Problem }
  | { at: "nets"; nets: Net[] | null; error?: string }
  | { at: "password"; net: Net; error?: string }
  | { at: "joining"; net: Net; phase: JoinPhase }
  | { at: "room"; name: string; outdoor: boolean; busy?: boolean; error?: string }
  | { at: "waiting"; name: string; slow: boolean }
  | { at: "done"; name: string; room: Room | null; needsOutdoor: boolean };

/** add: neuer Sparrow · wifi: nur das WLAN wechseln · resume: ein angefangener, bei dem nur der Raum oder alles fehlt */
export type Start =
  | { mode: "add"; household: Household | null; code?: string }
  | { mode: "wifi"; household: Household }
  | { mode: "resume"; household: Household; room: Room };

type Deps = {
  api: Pick<Api, "createHousehold" | "rooms" | "claimDevice" | "updateDevice" | "removeDevice">;
  radio: SparrowRadio;
  sleep?: (ms: number) => Promise<void>;
};

const POLL_MS = 3000;
const SLOW_AFTER = 20; // so viele Abfragen, dann „dauert länger“

export function joinError(reason: JoinReason, ssid: string): string {
  switch (reason) {
    case "password": return "Das Passwort stimmt nicht.";
    case "not_found": return `„${ssid}“ ist gerade nicht zu finden. Stell den Sparrow näher an den Router.`;
    case "dhcp": return `„${ssid}“ lässt den Sparrow nicht rein. Starte den Router einmal neu.`;
    case "no_internet": return `„${ssid}“ hat kein Internet. Läuft es am Handy?`;
    case "timeout": return "Das hat zu lange gedauert. Stell den Sparrow näher an den Router.";
    default: return "Das hat nicht geklappt. Versuch es noch einmal.";
  }
}

/**
 * Der Weg vom Code bis zum ersten Messwert.
 *
 * Gekoppelt wird gleich nach dem Code, mit dem Platzhalter „Neuer Sparrow“ als Raum: Nur so sagt der
 * Server, ob der Code stimmt, und Messungen von vor dem Koppeln verwirft er. Bricht jemand danach ab,
 * erkennt die Übersicht am Platzhalter, dass noch etwas fehlt.
 */
export class SetupFlow {
  step: Step;
  household: Household | null;
  /** Der Sparrow gehört schon zur Wohnung, hat aber noch keinen Raum. */
  unfinished: string | null = null;
  private device: string | null = null;
  private code = "";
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
      this.step = start.room.latest ? { at: "room", name: "", outdoor: false } : { at: "resume" };
    } else if (!start.household) this.step = { at: "home" };
    else this.step = { at: "code", code: start.mode === "add" ? start.code ?? "" : "" };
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

  // 3 Wohnung -----------------------------------------------------------------------------------
  async nameHome(name: string) {
    const ok = this.begin();
    this.go({ at: "home", busy: true });
    try {
      const id = await this.deps.api.createHousehold(name);
      this.household = { id, name, role: "owner" };
      if (ok()) this.toCode(this.start.mode === "add" ? this.start.code : undefined);
    } catch (e) {
      if (ok()) this.go({ at: "home", error: errorText(e) });
    }
  }

  // 4 Sparrow -----------------------------------------------------------------------------------
  toCode(code = this.code) {
    this.begin();
    this.hangUp();
    this.go({ at: "code", code });
  }

  async submitCode(raw: string) {
    const step = this.step;
    if (step.at !== "code" || step.busy || !this.household) return;
    const code = parsePairCode(raw);
    if (!code) return this.go({ at: "code", code: raw, error: "So sieht kein Code von Hans aus. Er hat zehn Zeichen." });
    this.code = code;
    if (this.start.mode === "wifi") return this.search(); // gehört schon dazu, den Code prüft der Sparrow selbst

    const ok = this.begin();
    const { api } = this.deps;
    const home = this.household.id;
    this.go({ at: "code", code, busy: true });
    try {
      const before = (await api.rooms(home)).filter((r) => !isUnfinished(r));
      if (!ok()) return;
      const r = await api.claimDevice(code, home, NEW_SPARROW, false);
      if (r.status !== "ok" || !r.device_id) {
        const error =
          r.status === "taken" ? "Dieser Sparrow gehört schon zu einer anderen Wohnung. Lass dich dorthin einladen."
          : r.status === "limited" ? `Zu viele Versuche. Probier es in ${r.minutes === 1 ? "einer Minute" : `${r.minutes ?? 15} Minuten`} wieder.`
          : "Diesen Code kennt Hans nicht. Vergleich ihn mit dem auf deinem Sparrow.";
        if (ok()) this.go({ at: "code", code, error });
        return;
      }
      if (r.kind === "display") {
        if (ok()) this.go({ at: "code", code: "", error: "Das ist ein Display. Einrichten kann die App bisher nur Sparrows." });
        return;
      }
      this.device = r.device_id;
      const old = before.find((x) => x.id === r.device_id);
      if (old) {
        // Das Koppeln hat seinen Raumnamen überschrieben. Auch nach dem Schließen zurücksetzen.
        const restored = await this.restore(old);
        if (!ok()) return;
        if (restored) return this.go({ at: "known", room: old });
        return this.go({ at: "room", name: old.name, outdoor: old.outdoor, error: "Die Verbindung war kurz weg. Bitte bestätige den Raum." });
      }
      this.unfinished = r.device_id;
      if (ok()) await this.search();
    } catch (e) {
      if (ok()) this.go({ at: "code", code, error: errorText(e) });
    }
  }

  private async restore(room: Room): Promise<boolean> {
    for (let i = 0; i < 3; i++) {
      try {
        await this.deps.api.updateDevice(room.id, room.name, room.outdoor);
        return true;
      } catch {
        await this.sleep(1000);
      }
    }
    return false;
  }

  // 5 WLAN --------------------------------------------------------------------------------------
  async search() {
    const ok = this.begin();
    this.hangUp();
    this.go({ at: "search" });
    try {
      const state = await this.deps.radio.state();
      if (!ok()) return;
      if (state !== "on") return this.go({ at: "problem", kind: state === "off" ? "bt_off" : "bt_denied" });
      const link = await this.deps.radio.find(this.code);
      if (!ok()) return link.close();
      this.link = link;
      await this.scan();
    } catch (e) {
      if (ok()) this.trouble(e);
    }
  }

  private trouble(e: unknown) {
    this.hangUp();
    this.go({ at: "problem", kind: e instanceof RadioError ? e.kind : "lost" });
  }

  async scan() {
    const link = this.link;
    if (!link) return this.search();
    const ok = this.begin();
    this.go({ at: "nets", nets: null });
    try {
      const found = await link.scan();
      if (!ok()) return;
      // Ein Name steht oft mehrfach in der Luft (Repeater): der stärkste zählt
      const best = new Map<string, Net>();
      for (const n of found) if (n.ssid && n.signal > (best.get(n.ssid)?.signal ?? -1)) best.set(n.ssid, n);
      this.nets = [...best.values()].sort((a, b) => b.signal - a.signal);
      this.go({ at: "nets", nets: this.nets });
    } catch (e) {
      if (ok()) this.trouble(e);
    }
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
    this.go({ at: "joining", net, phase: "connecting" });
    try {
      const r = await link.join(net, password, (phase) => { if (ok()) this.go({ at: "joining", net, phase }); });
      if (!ok()) return;
      if (!r.ok) {
        const error = joinError(r.reason, net.ssid);
        return this.go(r.reason === "password" && net.sec !== "open" ? { at: "password", net, error } : { at: "nets", nets: this.nets, error });
      }
      this.hangUp();
      if (this.unfinished) this.go({ at: "room", name: "", outdoor: false });
      else this.go({ at: "done", name: "", room: null, needsOutdoor: false }); // nur das WLAN gewechselt
    } catch (e) {
      if (ok()) this.trouble(e);
    }
  }

  // 6 Raum --------------------------------------------------------------------------------------
  async saveRoom(name: string, outdoor: boolean) {
    if (!this.device || (this.step.at === "room" && this.step.busy)) return;
    const ok = this.begin();
    this.go({ at: "room", name, outdoor, busy: true });
    try {
      await this.deps.api.updateDevice(this.device, name, outdoor);
      this.unfinished = null;
      if (ok()) await this.firstValue(name);
    } catch (e) {
      if (ok()) this.go({ at: "room", name, outdoor, error: errorText(e) });
    }
  }

  // 7 Fertig ------------------------------------------------------------------------------------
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
    this.toCode("");
  }

  /** Nur solange noch nichts gemessen ist: Freigeben löscht den Verlauf. */
  get discardable(): boolean {
    return !!this.unfinished && !(this.start.mode === "resume" && this.start.room.id === this.unfinished && this.start.room.latest);
  }

  /** „Doch nicht hinzufügen“: gibt den Sparrow frei. Wirft, wenn es nicht klappt. */
  async discard() {
    if (!this.unfinished || !this.discardable) return;
    this.stop();
    await this.deps.api.removeDevice(this.unfinished);
    this.unfinished = this.device = null;
  }
}
