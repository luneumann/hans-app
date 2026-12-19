import { toApiError } from "../errors";
import type { WifiMemory } from "../wifiMemory";
import { RadioError, type Link, type LinkStatus, type Net, type Radio } from "./radio";

/**
 * bt_off, bt_denied, not_found, lost, update: rund ums Bluetooth · foreign: gehört nicht zur Wohnung (WLAN-Wechsel)
 * taken, full, limited: Antworten beim Anmelden · not_ready: Die Datenbank kann es noch nicht · server: Fehler mit Text
 */
export type Problem = "bt_off" | "bt_denied" | "not_found" | "lost" | "update" | "foreign" | "taken" | "full" | "limited" | "not_ready" | "server";
/** Er hängt beim Verbinden fest, prüft aber selbst weiter. unknown: Frist um, und das WLAN ist nachweislich nicht schuld. */
export type Stuck = "wifi_failed" | "no_internet" | "server_unreachable" | "unknown";

/** Die Schritte, die jedes Gerät mit Bluetooth gleich durchläuft. */
export type LinkStep =
  | { at: "guide" }
  | { at: "search"; what: "search" | "connect" | "restart" }
  | { at: "choose"; names: string[] }
  | { at: "problem"; kind: Problem; text?: string; minutes?: number }
  | { at: "nets"; nets: Net[] | null; error?: string }
  /** saved: gemerktes Passwort für dieses Netz */
  | { at: "password"; net: Net; saved?: string; error?: string }
  | { at: "joining"; ssid: string | null; phase: "connecting" | "checking"; stuck?: Stuck; gaveUp?: boolean };

/**
 * So lange fragt die App nach der WLAN-Übergabe hans-status ab, nach der Uhr ab der Antwort auf apply
 * (beim WLAN-Wechsel ohne Übergabe ab Beginn der Abfrage), Anfragezeit eingerechnet. Festgelegt von „Sparrow Code“:
 * nach 45 s ohne WLAN meldet der Sparrow selbst wifi_failed, die Internetprüfung braucht danach bis zu etwa 15 s.
 */
export const JOIN_DEADLINE_MS = 75_000;
/** So lange darf das Beenden bei „Später weitermachen“ höchstens aufhalten. */
export const LATER_MS = 3000;

/**
 * Gerät suchen, verbinden und ins WLAN bringen. Sparrow und Panel sprechen dasselbe Protokoll; was davor und
 * danach kommt, legen SetupFlow und PanelFlow fest.
 */
export abstract class ConnectFlow<I, S extends { at: string }> {
  step!: S | LinkStep;
  protected name = "";
  protected link: Link<I> | null = null;
  private nets: Net[] = [];
  /** Diesem Gerät zuletzt übergeben */
  private tried: { name: string; ssid: string } | null = null;
  private run = 0;
  private listeners = new Set<() => void>();

  constructor(private radio: Radio<I> | null, protected sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)), private wifi?: WifiMemory | null) {}

  /** Für Sätze: „den Sparrow“, „das Panel“ */
  protected abstract readonly it: string;
  /** Nach dem Verbinden: darf es weitergehen? Wenn ja, endet das mit carryOn(). */
  protected abstract admit(info: I, ok: () => boolean): Promise<void>;
  /** Nach dem Neustart wieder dasselbe Gerät? */
  protected abstract same(info: I): boolean;
  /** Im WLAN, die Verbindung zum Handy ist beendet. */
  protected abstract joined(): void;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => { this.listeners.delete(l); };
  };
  current = () => this.step;

  protected go(step: S | LinkStep) {
    this.step = step;
    this.listeners.forEach((l) => l());
  }

  /** Neuer Anlauf. Antworten älterer Anläufe dürfen nichts mehr anzeigen. */
  protected begin(): () => boolean {
    const me = ++this.run;
    return () => me === this.run;
  }

  protected hangUp() {
    this.link?.close();
    this.link = null;
  }

  /** Fenster zu: Laufendes verfällt. */
  stop() {
    this.run++;
    this.hangUp();
  }

  /**
   * „Später weitermachen“. Hat das Gerät das WLAN schon gespeichert, legt es mit „done“ gleich los, statt bis zum Ende
   * seiner Einrichtung zu warten. Bei unklarem Zustand kein „done“. Danach ist die Verbindung in jedem Fall weg.
   */
  async later() {
    const { step, link } = this;
    this.begin(); // die laufende Abfrage darf nichts mehr anzeigen
    const saved = step.at === "joining" && "stuck" in step && (step.stuck === "no_internet" || step.stuck === "server_unreachable");
    if (link && saved) await Promise.race([link.end("done").catch(() => {}), this.sleep(LATER_MS)]);
    this.stop();
  }

  protected problem(kind: Problem, more: { text?: string; minutes?: number } = {}) {
    this.hangUp();
    this.go({ at: "problem", kind, ...more });
  }

  protected trouble(e: unknown) {
    if (e instanceof RadioError) return this.problem(e.kind);
    const err = toApiError(e);
    if (err.kind === "setup") this.problem("not_ready");
    else this.problem("server", { text: err.message });
  }

  // Finden ---------------------------------------------------------------------------------------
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
      const state = await this.radio!.state();
      if (!ok()) return;
      if (state !== "on") return this.problem(state === "off" ? "bt_off" : "bt_denied");
      const names = await this.radio!.search();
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

  protected async connect(ok: () => boolean): Promise<I | null> {
    const link = await this.radio!.connect(this.name);
    if (!ok()) {
      link.close();
      return null;
    }
    this.link = link;
    const info = await link.info();
    return ok() ? info : null;
  }

  // WLAN -----------------------------------------------------------------------------------------
  /** Nach einem Abriss kann der Sparrow schon weiter sein, dann nicht noch einmal von vorn. */
  protected async carryOn(ok: () => boolean) {
    const status = await this.link!.status();
    if (!ok()) return;
    // Das Ergebnis kam erst nach einem Abriss an
    if (status === "wrong_password" && this.tried?.name === this.name) this.wifi?.drop(this.tried.ssid);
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

  protected async look(ok: () => boolean) {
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
    if (net.sec === "open") return void this.join(net, "");
    const ok = this.begin();
    this.go({ at: "password", net });
    // Der Vorschlag kommt nach, damit ein klemmender Schlüsselbund niemanden aufhält
    this.wifi?.find(net.ssid).then((saved) => { if (saved && ok()) this.go({ at: "password", net, saved }); });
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
      this.tried = { name: this.name, ssid: net.ssid };
      await this.watch(net, ok, password);
    } catch (e) {
      if (ok()) this.trouble(e);
    }
  }

  /** Fragt den Sparrow, wie weit er ist, bis er online ist, jemand etwas ändern muss oder die Frist um ist. */
  protected async watch(net: Net | null, ok: () => boolean, password = "") {
    const ssid = net?.ssid ?? null;
    const deadline = Date.now() + JOIN_DEADLINE_MS;
    let phase: "connecting" | "checking" = "connecting";
    const show = (status: LinkStatus, stuck?: Stuck, gaveUp?: boolean) => {
      if (status !== "unknown") phase = status === "waiting" || status === "connecting" || status === "wifi_failed" ? "connecting" : "checking";
      this.go({ at: "joining", ssid, phase, stuck, ...(gaveUp && { gaveUp }) });
    };
    let last: LinkStatus = "waiting";
    for (let first = true; ; first = false) {
      const left = deadline - Date.now();
      // Frist um: nicht weiter fragen. Dem WLAN nur anlasten, was am WLAN liegt: Bei checking steht es schon
      if (left <= 0) return show(last, last === "no_internet" || last === "server_unreachable" ? last : last === "unknown" || last === "checking" ? "unknown" : "wifi_failed", true);
      await this.sleep(Math.min(first ? 1500 : 1000, left)); // gleich nach der Übergabe könnte noch der alte Zustand dastehen
      if (!ok()) return;
      const status = await this.link!.status();
      if (!ok()) return;
      last = status;
      switch (status) {
        case "online":
          if (net && net.sec !== "open") this.wifi?.keep(net.ssid, password); // erst jetzt ist sicher, dass es stimmt
          return this.finish(ok);
        case "wrong_password":
          if (net) this.wifi?.drop(net.ssid);
          return this.go(net && net.sec !== "open"
            ? { at: "password", net, error: "Das hat nicht geklappt. Prüf das Passwort." }
            : { at: "nets", nets: this.nets, error: `Das WLAN hat ${this.it} nicht hereingelassen. Versuch es noch einmal.` });
        case "network_not_found":
          return this.go({ at: "nets", nets: this.nets, error: `${ssid ? `„${ssid}“` : "Das WLAN"} ist gerade nicht zu finden. Stell ${this.it} näher an den Router.` });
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

  private async finish(ok: () => boolean) {
    // Klappt das Beenden nicht, startet er trotzdem, sobald seine Einrichtung abläuft
    await this.link?.end("done").catch(() => {});
    if (!ok()) return;
    this.hangUp();
    this.joined();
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
        if (!this.same(info)) return this.problem("lost");
        return await this.carryOn(ok);
      } catch (e) {
        if (!ok()) return;
        this.hangUp();
        if (i === 2) this.trouble(e);
      }
    }
  }
}
