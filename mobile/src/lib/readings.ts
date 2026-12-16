import { comfortScore, comfortText, mean, moodFor, type Mood } from "./comfort";

export type Metric = "temperature" | "humidity" | "pressure";
export type Measurement = { measured_at: string; temperature: number | null; humidity: number | null; pressure: number | null };
export type Latest = { at: string; temperature: number | null; humidity: number | null; pressure: number | null };
export type Room = {
  id: string;
  kind: "sparrow" | "display";
  name: string;
  outdoor: boolean;
  pairedAt: string | null;
  latest: Latest | null;
};

/** Raumname eines Sparrows, der gekoppelt, aber noch nicht fertig eingerichtet ist. */
export const NEW_SPARROW = "Neuer Sparrow";
export const isUnfinished = (room: Pick<Room, "name">) => room.name === NEW_SPARROW;

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Ab hier gilt der Wert eines Sparrows als veraltet (vier ausgefallene Messungen). */
export const STALE_MS = 20 * MIN;
/** Ein Panel misst nur beim Aufwachen: alle 15 Minuten, von 0 bis 6 Uhr etwa stündlich. */
export const PANEL_STALE_MS = 75 * MIN;
/** Ab hier gilt ein Raum als still und rutscht in den eingeklappten Bereich. */
export const SILENT_MS = DAY;

const METRICS: Metric[] = ["temperature", "humidity", "pressure"];

/**
 * Aktueller Stand aus den neuesten Zeilen (neueste zuerst). Die alten Sparrows liefern ihre Werte
 * einzeln nacheinander, die allerneueste Zeile kann also noch Lücken haben. Gefüllt wird nur aus
 * Zeilen, die höchstens STALE_MS älter sind.
 */
export function mergeLatest(rows: Measurement[]): Latest | null {
  const useful = rows.filter((r) => METRICS.some((m) => r[m] !== null));
  if (!useful.length) return null;
  const at = useful[0].measured_at;
  const limit = Date.parse(at) - STALE_MS;
  const near = useful.filter((r) => Date.parse(r.measured_at) >= limit);
  const pick = (m: Metric) => near.find((r) => r[m] !== null)?.[m] ?? null;
  return { at, temperature: pick("temperature"), humidity: pick("humidity"), pressure: pick("pressure") };
}

export type Freshness = "fresh" | "stale" | "silent" | "waiting";

/** waiting = frisch gekoppelt und noch ohne Werte. */
export function freshness(room: Room, now: number): Freshness {
  if (!room.latest) {
    return room.pairedAt && now - Date.parse(room.pairedAt) < SILENT_MS ? "waiting" : "silent";
  }
  const age = now - Date.parse(room.latest.at);
  return age < (room.kind === "display" ? PANEL_STALE_MS : STALE_MS) ? "fresh" : age < SILENT_MS ? "stale" : "silent";
}

/** Trennt fertige Räume von angefangenen. */
export function splitRooms(rooms: Room[]): { ready: Room[]; unfinished: Room[] } {
  return { ready: rooms.filter((r) => !isUnfinished(r)), unfinished: rooms.filter(isUnfinished) };
}

export type Grouped = { indoor: Room[]; outdoor: Room[]; silent: Room[] };

/** Räume für die Übersicht. Stille werden ausgelagert, außer es bliebe sonst gar nichts übrig. */
export function groupRooms(rooms: Room[], now: number): Grouped {
  const sorted = [...rooms].sort((a, b) => a.name.localeCompare(b.name, "de"));
  const active = sorted.filter((r) => freshness(r, now) !== "silent");
  const shown = active.length ? active : sorted;
  return {
    indoor: shown.filter((r) => !r.outdoor),
    outdoor: shown.filter((r) => r.outdoor),
    silent: active.length ? sorted.filter((r) => freshness(r, now) === "silent") : [],
  };
}

/** Zeile über den eingeklappten. Ein Panel ist kein Raum und heißt auch nicht so. */
export function silentText(silent: Room[]): string {
  const panels = silent.filter((r) => r.kind === "display").length, rooms = silent.length - panels;
  const parts = [rooms && (rooms === 1 ? "1 Raum" : `${rooms} Räume`), panels && (panels === 1 ? "1 Panel" : `${panels} Panels`)];
  return `${parts.filter(Boolean).join(" und ")} still`;
}

/** Hans' Gesicht und Satz: nur aus aktuellen Werten drinnen. */
export function indoorSummary(rooms: Room[], now: number): { mood: Mood; text: string } {
  const fresh = rooms.filter((r) => !r.outdoor && freshness(r, now) === "fresh");
  const t = mean(fresh.map((r) => r.latest!.temperature));
  const rh = mean(fresh.map((r) => r.latest!.humidity));
  const verdict = comfortText(t, rh);
  if (!verdict) {
    // Erst ein Sparrow auf dem Balkon: da kommt durchaus etwas an
    if (rooms.every((r) => r.outdoor) && rooms.some((r) => freshness(r, now) === "fresh")) return { mood: "good", text: "Drinnen fehlt noch ein Sparrow." };
    const waiting = rooms.some((r) => freshness(r, now) === "waiting");
    return { mood: "tired", text: waiting ? "Gleich geht es los." : "Gerade kommt nichts an." };
  }
  // Fehlt die Feuchte, bewertet Hans nur die Temperatur
  const score = comfortScore(t, rh ?? 45);
  return { mood: moodFor(score), text: `Drinnen ist es ${verdict}.` };
}

export function agoText(iso: string, now: number): string {
  const ms = Math.max(0, now - Date.parse(iso));
  if (ms < 2 * MIN) return "gerade eben";
  if (ms < HOUR) return `vor ${Math.floor(ms / MIN)} Min.`;
  if (ms < DAY) return `vor ${Math.floor(ms / HOUR)} Std.`;
  const d = Math.floor(ms / DAY);
  if (d < 60) return d === 1 ? "vor 1 Tag" : `vor ${d} Tagen`;
  return `vor ${Math.floor(d / 30)} Monaten`;
}
