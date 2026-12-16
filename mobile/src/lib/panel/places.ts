import { toApiError } from "../errors";

/** Ein Treffer der Ortssuche. lat und lon gehen nur an die Datenbank und werden nie gezeigt. */
export type Place = { name: string; detail: string; lat: number; lon: number };

type Hit = { name?: string; latitude?: number; longitude?: number; feature_code?: string; country?: string; admin1?: string; admin2?: string; admin3?: string; admin4?: string };

/** Liest die Antwort von Open-Meteo. Nur Orte, keine Flughäfen oder Berge. Gleichnamige bekommen den Kreis dazu. */
export function parsePlaces(json: unknown): Place[] {
  const hits = ((json as { results?: Hit[] } | null)?.results ?? [])
    .filter((h) => h.name && Number.isFinite(h.latitude) && Number.isFinite(h.longitude) && (h.feature_code ?? "PPL").startsWith("PPL"));
  const short = (h: Hit) => [...new Set([h.admin1, h.country])].filter((x) => x && x !== h.name).join(", ");
  const key = (h: Hit) => `${h.name}|${short(h)}`;
  const seen = new Set<string>();
  return hits.flatMap((h) => {
    const twin = hits.some((o) => o !== h && key(o) === key(h));
    const more = [h.admin4, h.admin3, h.admin2].filter((x) => x && x !== h.name && x !== h.admin1);
    const detail = [...(twin ? new Set(more) : []), short(h)].filter(Boolean).join(", ");
    if (seen.has(`${h.name}|${detail}`)) return []; // nicht zu unterscheiden
    seen.add(`${h.name}|${detail}`);
    return [{ name: h.name!.slice(0, 80), detail, lat: h.latitude!, lon: h.longitude! }];
  });
}

/** Erfundene Orte für Probe und Demo. */
export const FAKE_PLACES: Place[] = [
  { name: "Musterstadt", detail: "Nordland, Deutschland", lat: 50, lon: 10 },
  { name: "Musterstadt", detail: "Südland, Deutschland", lat: 49, lon: 11 },
  { name: "Beispielhausen", detail: "Nordland, Deutschland", lat: 51, lon: 9 },
];
export const fakeSearch = (text: string) => FAKE_PLACES.filter((p) => p.name.toLowerCase().startsWith(text.toLowerCase()));

export const TYPING_MS = 500;
export type SearchState =
  | { at: "idle" }
  | { at: "searching" }
  | { at: "hits"; places: Place[] }
  | { at: "none"; text: string }
  | { at: "error"; message: string };

/** Sucht erst nach einer Tipppause. Antworten auf ältere Eingaben verfallen. */
export class PlaceSearch {
  state: SearchState = { at: "idle" };
  private text = "";
  private run = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<() => void>();
  constructor(private search: (text: string) => Promise<Place[]>) {}

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => { this.listeners.delete(l); };
  };
  current = () => this.state;
  private go(state: SearchState) {
    this.state = state;
    this.listeners.forEach((l) => l());
  }

  type(raw: string) {
    const text = raw.trim().replace(/\s+/g, " ");
    if (text === this.text) return;
    this.text = text;
    this.stop();
    if (text.length < 2) return this.go({ at: "idle" }); // darunter findet Open-Meteo nichts
    this.go({ at: "searching" });
    this.timer = setTimeout(() => this.ask(), TYPING_MS);
  }

  retry() {
    this.stop();
    if (this.text.length < 2) return;
    this.go({ at: "searching" });
    return this.ask();
  }

  private async ask() {
    const me = this.run, text = this.text;
    try {
      const places = await this.search(text);
      if (me === this.run) this.go(places.length ? { at: "hits", places } : { at: "none", text });
    } catch (e) {
      if (me === this.run) this.go({ at: "error", message: toApiError(e).message });
    }
  }

  /** Laufendes verfällt. */
  stop() {
    this.run++;
    clearTimeout(this.timer);
  }
}
