import type { Api, Household } from "../api";
import { toApiError } from "../errors";
import { claimText, NEW_PANEL, roomOptions, shownRooms, type Layout, type Options } from "./panel";
import type { Place } from "./places";

export type PanelStep =
  | { at: "home"; busy?: boolean; error?: string }
  | { at: "code"; busy?: boolean; error?: string }
  | { at: "room"; name: string; outdoor: boolean; busy?: boolean; error?: string }
  | { at: "layout"; options: Options; layout: Layout; rooms: string[]; busy?: boolean; error?: string }
  | { at: "place"; busy?: boolean; error?: string }
  | { at: "done"; place: boolean };

type Deps = { api: Pick<Api, "createHousehold" | "rooms" | "panels" | "claimPanel" | "updateDevice" | "setPanel" | "weatherPlace" | "setWeatherPlace"> };

/**
 * Panel einrichten: (Wohnung) → Code → Raum → Layout → Wetterort.
 *
 * Zugeordnet wird gleich nach dem Code, mit dem Platzhalter „Neues Panel“ als Raum. So fällt ein falscher Code
 * sofort auf. Bricht jemand danach ab, zeigt das Panel schon ein Bild, und im Haushalt geht es weiter.
 *
 * Das WLAN per Bluetooth kommt später davor: Panel suchen, WLAN, Passwort, verbunden, dann `toCode()`.
 * Alles dahinter braucht kein Bluetooth und ändert sich nicht.
 */
export class PanelFlow {
  step: PanelStep;
  household: Household | null;
  /** Gehört ab hier zum Haushalt. */
  id: string | null = null;
  private before: Set<string> | null = null;
  private lost = false;
  private run = 0;
  private listeners = new Set<() => void>();

  constructor(private deps: Deps, start: { household: Household | null; resume?: string }) {
    this.household = start.household;
    this.id = start.resume ?? null;
    this.step = !start.household ? { at: "home" } : start.resume ? { at: "room", name: "", outdoor: false } : { at: "code" };
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => { this.listeners.delete(l); };
  };
  current = () => this.step;
  private go(step: PanelStep) {
    this.step = step;
    this.listeners.forEach((l) => l());
  }
  private begin(): () => boolean {
    const me = ++this.run;
    return () => me === this.run;
  }
  stop() { this.run++; }

  toCode() {
    this.begin();
    this.go({ at: "code" });
  }

  async nameHome(name: string) {
    if (this.step.at !== "home" || this.step.busy) return;
    const ok = this.begin();
    this.go({ at: "home", busy: true });
    try {
      const id = await this.deps.api.createHousehold(name);
      this.household = { id, name, role: "owner" };
      if (ok()) this.toCode();
    } catch (e) {
      if (ok()) this.go({ at: "home", error: toApiError(e).message });
    }
  }

  async claim(code: string) {
    if (this.step.at !== "code" || this.step.busy) return;
    const ok = this.begin();
    const { api } = this.deps;
    const home = this.household!.id;
    this.go({ at: "code", busy: true });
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
          if (ok()) this.go({ at: "code", error: claimText(r) });
          return;
        }
      }
      if (ok()) this.go({ at: "room", name: "", outdoor: false });
    } catch (e) {
      if (ok()) this.go({ at: "code", error: toApiError(e).message });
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
