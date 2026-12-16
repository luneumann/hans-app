import type { Api, Household } from "../api";
import { toApiError } from "../errors";
import type { WifiMemory } from "../wifiMemory";
import { ConnectFlow, type LinkStep } from "../setup/connect";
import type { PanelInfo, PanelRadio } from "../setup/radio";
import { claimText, NEW_PANEL, roomOptions, shownRooms, type Layout, type Options } from "./panel";
import type { Place } from "./places";

/**
 * code: fresh heißt, das Panel startet gerade neu und der Code kommt erst noch
 * online: im WLAN und laut Panel schon in einem Haushalt
 */
export type PanelStep =
  | LinkStep
  | { at: "home"; busy?: boolean; error?: string }
  | { at: "online" }
  | { at: "code"; fresh: boolean; busy?: boolean; error?: string }
  | { at: "room"; name: string; outdoor: boolean; busy?: boolean; error?: string }
  | { at: "layout"; options: Options; layout: Layout; rooms: string[]; busy?: boolean; error?: string }
  | { at: "place"; busy?: boolean; error?: string }
  | { at: "done"; place: boolean };

type Deps = {
  api: Pick<Api, "createHousehold" | "rooms" | "panels" | "claimPanel" | "updateDevice" | "setPanel" | "weatherPlace" | "setWeatherPlace">;
  /** null: kein Bluetooth, dann beginnt es beim Code */
  radio?: PanelRadio | null;
  /** Gemerkte WLAN-Passwörter. Fehlt das, gibt es keinen Vorschlag. */
  wifi?: WifiMemory | null;
  sleep?: (ms: number) => Promise<void>;
};

/**
 * Panel einrichten, nach docs/PANEL-EINRICHTUNG.md: (Wohnung) → suchen → WLAN → Code → Raum → Layout → Wetterort.
 *
 * Der Code steht erst auf dem Panel, wenn es im WLAN ist. Zugeordnet wird gleich danach, mit dem Platzhalter
 * „Neues Panel“ als Raum. So fällt ein falscher Code sofort auf. Bricht jemand danach ab, zeigt das Panel schon
 * ein Bild, und im Haushalt geht es weiter.
 *
 * WLAN wechseln ist derselbe Weg und endet nach dem WLAN.
 */
export class PanelFlow extends ConnectFlow<PanelInfo, PanelStep> {
  protected readonly it = "das Panel";
  household: Household | null;
  /** Gehört ab hier zum Haushalt. */
  id: string | null = null;
  private paired = false;
  private before: Set<string> | null = null;
  private lost = false;

  constructor(private deps: Deps, start: { household: Household | null; resume?: string }) {
    super(deps.radio ?? null, deps.sleep, deps.wifi);
    this.household = start.household;
    this.id = start.resume ?? null;
    this.step = !start.household ? { at: "home" } : start.resume ? { at: "room", name: "", outdoor: false } : this.first();
  }

  get bluetooth() { return !!this.deps.radio; }
  private first(): PanelStep { return this.bluetooth ? { at: "guide" } : { at: "code", fresh: false }; }

  /** „Nochmal versuchen“ */
  async again() { if (this.step.at === "problem") await this.search(); }

  protected async admit(info: PanelInfo, ok: () => boolean) {
    this.paired = info.paired;
    await this.carryOn(ok);
  }
  protected same = (info: PanelInfo) => info.name === this.name;
  protected joined() {
    // paired kann veraltet sein: Wurde es inzwischen entfernt, zeigt es doch einen Code. Deshalb führt auch „online“ dorthin.
    if (this.paired) this.go({ at: "online" });
    else this.toCode(true);
  }

  /** Auch ohne Bluetooth erreichbar, wenn das Panel seinen Code schon zeigt. */
  toCode(fresh = false) {
    this.begin();
    this.hangUp();
    this.go({ at: "code", fresh });
  }

  async nameHome(name: string) {
    if (this.step.at !== "home" || this.step.busy) return;
    const ok = this.begin();
    this.go({ at: "home", busy: true });
    try {
      const id = await this.deps.api.createHousehold(name);
      this.household = { id, name, role: "owner" };
      if (ok()) this.go(this.first());
    } catch (e) {
      if (ok()) this.go({ at: "home", error: toApiError(e).message });
    }
  }

  async claim(code: string) {
    if (this.step.at !== "code" || this.step.busy) return;
    const { fresh } = this.step;
    const ok = this.begin();
    const { api } = this.deps;
    const home = this.household!.id;
    this.go({ at: "code", fresh, busy: true });
    try {
      const now = (await api.panels(home)).map((p) => p.id);
      // Ging beim letzten Versuch nur die Antwort verloren, ist das Panel schon da und sein Code verbraucht
      const arrived = this.lost ? now.find((id) => !this.before!.has(id)) : undefined;
      if (!ok()) return;
      if (arrived) this.id = arrived;
      else {
        this.before = new Set(now);
        this.lost = true;
        const r = await api.claimPanel(home, code, NEW_PANEL);
        this.lost = false;
        if (r.status === "ok") this.id = r.id;
        else {
          if (ok()) this.go({ at: "code", fresh, error: claimText(r) });
          return;
        }
      }
      if (ok()) this.go({ at: "room", name: "", outdoor: false });
    } catch (e) {
      if (ok()) this.go({ at: "code", fresh, error: toApiError(e).message });
    }
  }

  async saveRoom(name: string) {
    if (this.step.at !== "room" || this.step.busy) return;
    const ok = this.begin();
    const { api } = this.deps;
    this.go({ at: "room", name, outdoor: false, busy: true });
    try {
      await api.updateDevice(this.id!, name, false);
      const options = roomOptions(await api.rooms(this.household!.id));
      if (ok()) this.go({ at: "layout", options, layout: 1, rooms: shownRooms(options, []) });
    } catch (e) {
      if (ok()) this.go({ at: "room", name, outdoor: false, error: toApiError(e).message });
    }
  }

  async saveLayout(layout: Layout, rooms: string[]) {
    const { step } = this;
    if (step.at !== "layout" || step.busy) return;
    const ok = this.begin();
    const { api } = this.deps;
    const shown = { at: "layout" as const, options: step.options, layout, rooms };
    this.go({ ...shown, busy: true });
    try {
      await api.setPanel(this.id!, layout, rooms);
      const place = await api.weatherPlace(this.household!.id); // gilt für alle Panels des Haushalts
      if (ok()) this.go(place ? { at: "done", place: true } : { at: "place" });
    } catch (e) {
      if (ok()) this.go({ ...shown, error: toApiError(e).message });
    }
  }

  async savePlace(place: Place | null) {
    if (this.step.at !== "place" || this.step.busy) return;
    if (!place) return this.go({ at: "done", place: false });
    const ok = this.begin();
    this.go({ at: "place", busy: true });
    try {
      await this.deps.api.setWeatherPlace(this.household!.id, place);
      if (ok()) this.go({ at: "done", place: true });
    } catch (e) {
      if (ok()) this.go({ at: "place", error: toApiError(e).message });
    }
  }
}
