import type { Household } from "../api";
import { isUnfinished, type Latest, type Room } from "../readings";

export type Layout = 1 | 2;
/** Ein E-Ink-Panel des Haushalts. */
export type Panel = {
  id: string;
  /** Raum, in dem es steht */
  name: string;
  pairedAt: string | null;
  /** letzter Bildabruf */
  imageAt: string | null;
  battery: number | null;
  layout: Layout;
  /** Sparrows für Layout 1 in der Reihenfolge der Spalten. Leer: Der Server wählt. */
  rooms: string[];
  /** Was es selbst misst. null: hat nie gemessen. Beim Entfernen geht es samt Verlauf verloren. */
  latest: Latest | null;
};
/** Antwort auf einen Code. sparrow: Der Code gehörte zu keinem Panel, sondern zu einem Sparrow. */
export type Claimed = { status: "ok"; id: string } | { status: "unknown" | "taken" | "limited" | "sparrow"; minutes?: number };

/** Raum eines Panels, das zugeordnet, aber noch nicht fertig eingerichtet ist. */
export const NEW_PANEL = "Neues Panel";

/** Nur Besitzer richten ein. Ohne Haushalt legt die Einrichtung einen an, der gehört einem dann selbst. */
export const mayEdit = (household: Household | null) => !household || household.role === "owner";

// Code ------------------------------------------------------------------------------------------
/** Wie hans.display_code: ohne I, O, 0 und 1. */
const ALPHABET = /^[A-HJ-NP-Z2-9]*$/;
export const CODE_LENGTH = 8;

/** Nur Buchstaben und Ziffern, groß, wie hans.clean_code. */
export const cleanCode = (raw: string) => raw.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, CODE_LENGTH);

/** „K7MX P2QD“. Nach vier Zeichen noch kein Leerzeichen, sonst käme man mit Löschen nicht darüber hinweg. */
export function formatCode(raw: string): string {
  const c = cleanCode(raw);
  return c.length > 4 ? `${c.slice(0, 4)} ${c.slice(4)}` : c;
}

/** Zeichen, die in keinem Code vorkommen: Da hat sich jemand verlesen. */
export const misread = (code: string) => !ALPHABET.test(cleanCode(code));
export const codeReady = (code: string) => cleanCode(code).length === CODE_LENGTH && !misread(code);

export function claimText(r: Exclude<Claimed, { status: "ok" }>): string {
  switch (r.status) {
    case "unknown": return "Diesen Code kennt Hans nicht. Vergleich ihn mit dem auf dem Panel.";
    case "taken": return "Dieses Panel gehört schon zu einem anderen Haushalt. Dort muss es erst entfernt werden.";
    case "limited": return `Zu viele falsche Codes. Probier es in ${r.minutes === 1 ? "1 Minute" : `${r.minutes ?? 15} Minuten`} wieder.`;
    case "sparrow": return "Das war der Code eines Sparrows. Du findest ihn jetzt in der Übersicht.";
  }
}

// Räume für Layout 1 ------------------------------------------------------------------------------
/** Drei Spalten. Mit einem Draußen-Sparrow gehört die letzte ihm, so füllt sie auch der Server (pickRooms). */
export type Options = { indoor: Room[]; outdoor: Room[]; slots: 2 | 3; need: number };

export function roomOptions(rooms: Room[]): Options {
  const ready = rooms.filter((r) => !isUnfinished(r)).sort((a, b) => a.name.localeCompare(b.name, "de"));
  const indoor = ready.filter((r) => !r.outdoor), outdoor = ready.filter((r) => r.outdoor);
  const slots = outdoor.length ? 2 : 3;
  return { indoor, outdoor, slots, need: Math.min(slots, indoor.length) };
}

/** Was das Panel mit dieser Auswahl zeigt: Entfernte Sparrows fallen heraus, freie Spalten füllen sich. */
export function shownRooms(o: Options, saved: string[]): string[] {
  const ids = o.indoor.map((r) => r.id);
  const picked = [...new Set(saved)].filter((id) => ids.includes(id));
  const outside = o.outdoor.find((r) => saved.includes(r.id)) ?? o.outdoor[0];
  return [...[...picked, ...ids.filter((id) => !picked.includes(id))].slice(0, o.slots), ...(outside ? [outside.id] : [])];
}

/** Antippen. Drinnen an oder ab, solange Platz ist. Draußen wechselt, einer ist immer dabei. */
export function toggleRoom(o: Options, chosen: string[], id: string): string[] {
  const outside = o.outdoor.map((r) => r.id);
  const inside = chosen.filter((c) => !outside.includes(c));
  const out = chosen.filter((c) => outside.includes(c));
  if (outside.includes(id)) return [...inside, id];
  if (inside.includes(id)) return [...inside.filter((c) => c !== id), ...out];
  return inside.length < o.slots ? [...inside, id, ...out] : chosen;
}

/** Freie Spalten würde der Server selbst füllen. Deshalb erst weiter, wenn alle vergeben sind. */
export const roomsMissing = (o: Options, chosen: string[]) => o.need - chosen.filter((c) => o.indoor.some((r) => r.id === c)).length;

/** Ein Panel, das misst, in der Form eines Raums: für Anzeige und Übersicht, nie für die Raumwahl. */
export const asRoom = (p: Panel): Room => ({ id: p.id, kind: "display", name: p.name, outdoor: false, pairedAt: p.pairedAt, latest: p.latest });
/** Panels für die Übersicht: nur mit eigenen Messwerten und fertig eingerichtet. */
export const measuringPanels = (panels: Panel[]): Room[] => panels.filter((p) => p.latest && p.name !== NEW_PANEL).map(asRoom);
