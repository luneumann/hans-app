/** Pflanzen: Typen und Regeln für die Anzeige. Wann gegossen wird, rechnet nur die Datenbank (hans.plant_next_day). */
export const LIGHT = ["full_sun", "bright", "partial", "low"] as const;
export const TOXICITY = ["toxic", "irritant", "unknown"] as const;
export type Light = (typeof LIGHT)[number];
export type Toxicity = (typeof TOXICITY)[number];
export type Care = { water_days: number; light: Light; place: string; temp_min: number; temp_max: number; tips: string[]; toxicity: Toxicity };

export type Plant = {
  id: string;
  name: string;
  species: string | null;
  speciesLatin: string | null;
  room: string | null;
  place: string | null;
  waterDays: number;
  care: Care | null;
  /** Pfad im Speicher */
  photo: string | null;
  /** Erinnert ans Gießen, für alle im Haushalt */
  remind: boolean;
  createdAt: string;
  lastWateredAt: string | null;
  /** „2026-01-10“. Liegt er in der Vergangenheit, wurde der Tag verpasst. */
  nextDay: string;
};
/** Wochentage nach ISO: 1 = Montag bis 7 = Sonntag. secondDay null: nur der Haupttag. */
export type PlantSettings = { mainDay: number; secondDay: number | null; remindHour: number };
export type PlantsData = { plants: Plant[]; settings: PlantSettings };
export type LogKind = "watered" | "treated" | "note";
export type LogEntry = { id: string; kind: LogKind; at: string; userId: string | null; note: string | null; photo: string | null };
/** Nur genannte Felder ändern sich, null leert. */
export type PlantDetails = { name: string; species: string | null; species_latin: string | null; room: string | null; place: string | null; water_days: number; care: Care | null; remind: boolean };

export type Candidate = { name_de: string; name_botanical: string; confidence: "high" | "medium" | "low"; care: Care };
export type Identified = { is_plant: boolean; candidates: Candidate[]; name_ideas: string[] };
export type IdentifyInput = { image: string } | { species: string };

export const WATER_MIN = 1, WATER_MAX = 60;
/** Bis zu diesem Rhythmus nutzt die Datenbank auch den zweiten Gießtag. Hier nur für die Erklärung auf der Seite „Gießtage“. */
export const THIRSTY_DAYS = 4;
export const thirsty = (p: { waterDays: number }) => p.waterDays <= THIRSTY_DAYS;

const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Der Steckbrief liegt als freies JSON in der Datenbank. Passt etwas nicht, gibt es lieber keinen. */
export function parseCare(raw: unknown): Care | null {
  const c = raw as Partial<Care> | null;
  if (!c || typeof c !== "object" || !isNum(c.water_days) || !isNum(c.temp_min) || !isNum(c.temp_max)) return null;
  if (!LIGHT.includes(c.light as Light)) return null;
  return {
    water_days: c.water_days, light: c.light as Light, place: isText(c.place) ? c.place : "", temp_min: c.temp_min, temp_max: c.temp_max,
    tips: Array.isArray(c.tips) ? c.tips.filter(isText) : [],
    toxicity: TOXICITY.includes(c.toxicity as Toxicity) ? (c.toxicity as Toxicity) : "unknown", // im Zweifel ungeklärt, nie harmlos
  };
}

/** Antwort von plants-identify, noch einmal geprüft. null: unbrauchbar. */
export function parseIdentified(raw: unknown): Identified | null {
  const r = raw as Partial<Identified> | null;
  if (!r || typeof r !== "object" || typeof r.is_plant !== "boolean" || !Array.isArray(r.candidates)) return null;
  const candidates = r.candidates.flatMap((c): Candidate[] => {
    const care = parseCare(c?.care);
    if (!care || !isText(c.name_de) || !isText(c.name_botanical)) return [];
    return [{ name_de: c.name_de, name_botanical: c.name_botanical, confidence: c.confidence === "high" || c.confidence === "medium" ? c.confidence : "low", care }];
  });
  return { is_plant: r.is_plant, candidates: candidates.slice(0, 3), name_ideas: Array.isArray(r.name_ideas) ? r.name_ideas.filter(isText).slice(0, 5) : [] };
}

// Tage --------------------------------------------------------------------------------------------
export const WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
export const weekday = (iso: number) => WEEKDAYS[iso - 1];
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** Heutiger Tag in Deutschland, wie in der Datenbank. */
export function berlinDay(now: number): string {
  // en-CA schreibt JJJJ-MM-TT
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
}
const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
export const daysUntil = (day: string, now: number) => dayNumber(day) - dayNumber(berlinDay(now));
const dateOf = (day: string) => { const [, m, d] = day.split("-").map(Number); return `${d}. ${MONTHS[m - 1]}`; };
const weekdayOf = (day: string) => WEEKDAYS[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7];

/** „heute“, „morgen“, „Mittwoch“, „10. Januar“, nach einem verpassten Tag „seit Sonntag“. */
export function whenText(day: string, now: number): string {
  const n = daysUntil(day, now);
  if (n === 0) return "heute";
  if (n === 1) return "morgen";
  if (n === -1) return "seit gestern";
  const name = Math.abs(n) < 7 ? weekdayOf(day) : dateOf(day);
  return n < 0 ? `seit ${Math.abs(n) < 7 ? name : `dem ${name}`}` : name;
}

/** „27. Dezember, 10:12“ in der Zeitzone des Handys */
export function logTime(iso: string): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getDate()}. ${MONTHS[d.getMonth()]}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export const isDue = (p: { nextDay: string }, now: number) => daysUntil(p.nextDay, now) <= 0;

/** „Fred“, „Fred und Olga“, „Fred, Olga und 3 weitere“ */
export function listNames(names: string[], max = 3): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length > max) return `${names.slice(0, max - 1).join(", ")} und ${names.length - max + 1} weitere`;
  return `${names.slice(0, -1).join(", ")} und ${names[names.length - 1]}`;
}

/** Satz unter „Alle versorgt“: Wer kommt als Nächstes dran? */
export function nextText(plants: Plant[], now: number): string {
  const later = plants.filter((p) => !isDue(p, now)).sort((a, b) => a.nextDay.localeCompare(b.nextDay));
  if (!later.length) return "";
  const names = later.filter((p) => p.nextDay === later[0].nextDay).map((p) => p.name);
  const when = whenText(later[0].nextDay, now);
  return `${when === "morgen" ? "Morgen" : `Am ${when}`} ${names.length === 1 ? "ist" : "sind"} ${listNames(names)} dran.`;
}

// Übersicht -----------------------------------------------------------------------------------------
export const NO_ROOM = "Ohne Raum";
export type Shelf = { room: string; plants: Plant[]; /** Fortsetzung desselben Raums */ more: boolean };

/** Räume in der Reihenfolge, in der sie entstanden sind. Ohne Raum steht hinten. */
export function byRoom(plants: Plant[]): { room: string; plants: Plant[] }[] {
  const rooms = new Map<string, Plant[]>();
  for (const p of [...plants].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const room = p.room ?? "";
    rooms.set(room, [...(rooms.get(room) ?? []), p]);
  }
  return [...rooms].sort(([a], [b]) => Number(a === "") - Number(b === "")).map(([room, list]) => ({ room: room || NO_ROOM, plants: list }));
}

/** Verteilt die Räume auf Reihen mit so vielen Plätzen, wie nebeneinander passen. */
export function shelves(plants: Plant[], columns: number): Shelf[][] {
  const rows: Shelf[][] = [];
  let free = 0;
  for (const { room, plants: all } of byRoom(plants)) {
    for (let i = 0; i < all.length;) {
      // Ein Raum fängt nur dann in einer angebrochenen Reihe an, wenn er ganz hineinpasst
      if (free === 0 || all.length - i > free) { rows.push([]); free = columns; }
      const part = all.slice(i, i + free);
      rows[rows.length - 1].push({ room, plants: part, more: i > 0 });
      i += part.length;
      free -= part.length;
    }
  }
  return rows;
}

// Anlegen --------------------------------------------------------------------------------------------
export const ROOM_MAX = 40, PLACE_MAX = 80, SPECIES_MAX = 80, NOTE_MAX = 500;
const uniq = (list: (string | null)[]) => [...new Set(list.filter((x): x is string => !!x))];
/** Räume der Sparrows und Pflanzen zuerst, dann gängige. */
export const roomIdeas = (sparrows: string[], plants: Plant[]) => uniq([...sparrows, ...plants.map((p) => p.room), "Wohnzimmer", "Küche", "Schlafzimmer", "Flur"]).slice(0, 8);
export const placeIdeas = (plants: Plant[]) => uniq(["Fensterbank", "Regal", "Boden", ...plants.map((p) => p.place)]).slice(0, 6);

const NAMES = ["Lotte", "Ufi", "Paul", "Pilli", "Greta", "Momo", "Fred", "Olga", "Efi", "Basti", "Berta", "Kalle", "Knut", "Frieda", "Emil", "Wilma", "Otto", "Ida", "Bruno", "Trudi", "Karlo", "Mila", "Hugo", "Rosi"];
/** Fünf kurze Namen, die im Haushalt noch frei sind. `ideas` von der Bestimmung kommen zuerst. */
export function nameIdeas(ideas: string[], taken: string[], random: () => number = Math.random): string[] {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  const own = [...NAMES].map((n) => [random(), n] as const).sort((a, b) => a[0] - b[0]).map(([, n]) => n);
  return uniq([...ideas, ...own]).filter((n) => !used.has(n.toLowerCase()) && [...n].length <= 40).slice(0, 5);
}

/** Leer wird null, wie hans.clean_text */
export const cleanText = (s: string) => s.trim() || null;

/** UUID Version 4. Die ID der Pflanze entsteht am Handy, damit sich das Anlegen nach einem Netzfehler wiederholen lässt. */
export function uuid(random: () => number = Math.random): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => ((c === "x" ? 0 : 8) + Math.floor(random() * (c === "x" ? 16 : 4))).toString(16));
}

/** Stufen für − und +: erst einzeln, dann gröber. Ein Wert dazwischen springt zur nächsten Stufe. */
const STEPS = [...Array.from({ length: 14 }, (_, i) => i + 1), 16, 18, 21, 25, 28, 30, 35, 42, 50, WATER_MAX];
export const nextStep = (days: number, dir: 1 | -1): number | undefined => (dir > 0 ? STEPS.find((s) => s > days) : STEPS.findLast((s) => s < days));
export const rhythmText = (days: number) => (days === 1 ? "jeden Tag" : `etwa alle ${days} Tage`);

/** „von dir“, „von Alex“. Ausgetretene haben keine Person mehr am Eintrag. */
export function logBy(userId: string | null, me: string | undefined, members: { userId: string; name: string | null }[]): string {
  if (!userId) return "von einem ehemaligen Mitglied";
  if (userId === me) return "von dir";
  const name = members.find((m) => m.userId === userId)?.name;
  return name ? `von ${name}` : "von einem Mitglied";
}

/** Gießtag wählen. Trifft er den anderen Tag, tauschen die beiden. Ohne zweiten Tag gibt es nichts zu tauschen. */
export function chooseDay(s: PlantSettings, which: "main" | "second", day: number): PlantSettings {
  if (which === "main") return { ...s, mainDay: day, secondDay: s.secondDay === day ? s.mainDay : s.secondDay };
  if (day === s.mainDay) return s.secondDay === null ? s : { ...s, mainDay: s.secondDay, secondDay: day };
  return { ...s, secondDay: day };
}
