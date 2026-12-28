import type { PlantApi } from "../api";
import { ApiError } from "../errors";
import type { Photo } from "./photo";
import { dataUri, photoPath, smallPath } from "./photo";
import { berlinDay, uuid, type Candidate, type Care, type Identified, type LogEntry, type LogKind, type Plant, type PlantDetails, type PlantSettings } from "./plants";
import { ENTRY_GONE, identifyText, PHOTO_LIMIT, PLANT_GONE } from "./texts";

/**
 * Pflanzen nur im Arbeitsspeicher, für Demo und Probe. Fotos verlassen das Handy nicht, die Bestimmung ist erfunden.
 * Diese Datei darf nie Server oder Speicher des Handys anfassen.
 */
type Stored = Omit<Plant, "lastWateredAt" | "nextDay"> & { home: string };
type Entry = LogEntry & { plant: string };
type Net = <T>(job: () => T, changes?: boolean) => Promise<T>;
export type PlantFault = "identify" | "limit_user" | "photo_limit" | null;

const DAY = 86_400_000;
export const DEFAULT_SETTINGS: PlantSettings = { mainDay: 7, secondDay: 3, remindHour: 10 };

/** Spielt hans.plant_next_day nach, damit Demo und Probe ohne Server rechnen. Die echte App nimmt immer das Ergebnis der Datenbank. */
export function fakeNextDay(wateredAt: string | null, createdAt: string, waterDays: number, s: PlantSettings): string {
  const start = Date.parse(`${berlinDay(Date.parse(wateredAt ?? createdAt))}T00:00:00Z`);
  let best = -1, gap = Infinity;
  for (let i = wateredAt ? 1 : 0; i <= waterDays + 7; i++) {
    const day = (new Date(start + i * DAY).getUTCDay() + 6) % 7 + 1;
    if (day !== s.mainDay && !(s.secondDay !== null && waterDays <= 4 && day === s.secondDay)) continue;
    const g = wateredAt ? Math.abs(i - waterDays) : i;
    if (g < gap || (wateredAt && g === gap)) { best = i; gap = g; }
  }
  return new Date(start + best * DAY).toISOString().slice(0, 10);
}

const care = (water_days: number, light: Care["light"], temp_min: number, temp_max: number, toxicity: Care["toxicity"], place: string, ...tips: string[]): Care => ({ water_days, light, place, temp_min, temp_max, tips, toxicity });
const pick = (name_de: string, name_botanical: string, confidence: Candidate["confidence"], c: Care): Candidate => ({ name_de, name_botanical, confidence, care: c });
const PILEA = care(7, "bright", 18, 26, "unknown", "Hell, ohne pralle Sonne.", "Dreh den Topf ab und zu, sie wächst zum Licht.");
const FOUND: Identified = {
  is_plant: true,
  candidates: [
    pick("Ufopflanze", "Pilea peperomioides", "high", PILEA),
    pick("Zwergpfeffer", "Peperomia polybotrya", "medium", care(10, "bright", 18, 27, "unknown", "Hell am Ostfenster.", "Lieber etwas zu trocken als zu nass.")),
    pick("Kapuzinerkresse", "Tropaeolum majus", "low", care(2, "full_sun", 12, 25, "irritant", "Sonnig, gern draußen.", "Im Sommer täglich prüfen.")),
  ],
  name_ideas: ["Lotte", "Ufi", "Paul", "Pilli", "Greta"],
};

/** [Name, Art, botanisch, Raum, Platz, Steckbrief, fällig in Tagen] */
const SEEDS: [string, string, string, string, string, Care, number][] = [
  ["Fred", "Monstera", "Monstera deliciosa", "Wohnzimmer", "Am Fenster", care(7, "bright", 18, 27, "toxic", "Hell, ohne pralle Sonne.", "Erst gießen, wenn die Erde oben trocken ist."), 0],
  ["Kalle", "Kaktus", "Cereus repandus", "Wohnzimmer", "Fensterbank", care(21, "full_sun", 10, 30, "irritant", "Sonnig am Südfenster.", "Im Winter fast gar nicht gießen."), 14],
  ["Berta", "Bogenhanf", "Dracaena trifasciata", "Flur", "Boden", care(14, "partial", 15, 28, "toxic", "Kommt fast überall zurecht.", "Zu viel Wasser schadet mehr als zu wenig."), 7],
  ["Efi", "Efeu", "Hedera helix", "Küche", "Regal", care(6, "partial", 12, 22, "toxic", "Halbschattig und eher kühl.", "Die Erde leicht feucht halten."), 0],
  ["Basti", "Basilikum", "Ocimum basilicum", "Küche", "Fensterbank", care(2, "full_sun", 18, 28, "unknown", "Sonnig am Küchenfenster.", "Von unten gießen."), 3],
  ["Olga", "Einblatt", "Spathiphyllum wallisii", "Schlafzimmer", "Kommode", care(4, "partial", 18, 26, "toxic", "Halbschattig.", "Lässt sie die Blätter hängen, hat sie Durst."), 0],
];

export type Seed = "normal" | "watered" | "empty";
export function createPlantMemory(net: Net, me: () => string, take: (...f: Exclude<PlantFault, null>[]) => PlantFault = () => null) {
  let plants: Stored[] = [];
  let log: Entry[] = [];
  let settings: Record<string, PlantSettings> = {};
  const photos = new Map<string, string>();
  const last = (id: string) => log.filter((l) => l.plant === id && l.kind === "watered").map((l) => l.at).sort().at(-1) ?? null;
  const of = (home: string) => settings[home] ?? DEFAULT_SETTINGS;
  const find = (id: string) => plants.find((p) => p.id === id) ?? gone();
  const gone = (): never => { throw new ApiError("forbidden", PLANT_GONE); };
  const apply = (d: Partial<PlantDetails>) => ({
    ...("name" in d && { name: d.name! }), ...("species" in d && { species: d.species! }), ...("species_latin" in d && { speciesLatin: d.species_latin! }),
    ...("room" in d && { room: d.room! }), ...("place" in d && { place: d.place! }), ...("water_days" in d && { waterDays: d.water_days! }), ...("care" in d && { care: d.care! }), ...("remind" in d && { remind: d.remind! }),
  });
  function keep(home: string, plant: string, photo?: Photo | null): string | undefined {
    if (!photo) return undefined;
    if (take("photo_limit")) throw new ApiError("photo", PHOTO_LIMIT);
    const path = photoPath(home, plant, photo);
    photos.set(path, dataUri(photo.big));
    photos.set(smallPath(path), dataUri(photo.small));
    return path;
  }

  const api: PlantApi = {
    plants: (home) => net(() => ({
      settings: { ...of(home) },
      plants: plants.filter((p) => p.home === home).map(({ home: _, ...p }): Plant => {
        const at = last(p.id);
        return { ...p, lastWateredAt: at, nextDay: fakeNextDay(at, p.createdAt, p.waterDays, of(home)) };
      }),
    }), false),
    plantLog: (id) => net(() => log.filter((l) => l.plant === id).sort((a, b) => b.at.localeCompare(a.at)).map(({ plant: _, ...l }) => l), false),
    photoUrls: async (paths) => Object.fromEntries(paths.flatMap((p) => (photos.has(p) ? [[p, photos.get(p)!]] : []))),
    identify: (_home, input) => net(() => {
      const hit = take("identify", "limit_user");
      if (hit) throw new ApiError("other", identifyText(hit === "identify" ? "refused" : hit, "image" in input));
      if ("image" in input) return FOUND;
      return { is_plant: true, candidates: [{ ...pick(input.species, "Beispiel ohne Gewähr", "medium", PILEA) }], name_ideas: [] };
    }),
    addPlant: (home, id, d, photo) => net(() => {
      if (plants.some((p) => p.id === id)) return;
      const path = keep(home, id, photo) ?? null;
      plants.push({ home, id, name: d.name, species: d.species, speciesLatin: d.species_latin, room: d.room, place: d.place, waterDays: d.water_days, care: d.care, remind: d.remind, photo: path, createdAt: new Date().toISOString() });
    }),
    updatePlant: (home, id, d, photo) => net(() => {
      find(id);
      const path = photo === null ? null : keep(home, id, photo);
      plants = plants.map((p) => (p.id === id ? { ...p, ...apply(d), ...(path !== undefined && { photo: path }) } : p));
    }),
    removePlant: (id) => net(() => { find(id); plants = plants.filter((p) => p.id !== id); log = log.filter((l) => l.plant !== id); }),
    logPlants: (home, ids, kind: LogKind, extra) => net(() => {
      ids.forEach(find);
      const path = keep(home, ids[0], extra?.photo) ?? null;
      return ids.map((plant) => {
        const id = uuid();
        log.push({ id, plant, kind, at: new Date().toISOString(), userId: me(), note: extra?.note ?? null, photo: path });
        return id;
      });
    }),
    updateLog: (home, plant, id, { note, photo }) => net(() => {
      if (!log.some((l) => l.id === id && l.userId === me())) throw new ApiError("forbidden", ENTRY_GONE);
      const path = keep(home, plant, photo);
      log = log.map((l) => (l.id === id ? { ...l, ...(note !== undefined && { note }), ...(path && { photo: path }) } : l));
    }),
    undoLog: (ids) => net(() => { log = log.filter((l) => !ids.includes(l.id)); }),
    setPlantSettings: (home, s) => net(() => { settings = { ...settings, [home]: s }; }),
  };

  return {
    api,
    reset() { plants = []; log = []; settings = {}; photos.clear(); },
    /** Räumt alles eines Haushalts weg */
    drop(home: string) { const ids = plants.filter((p) => p.home === home).map((p) => p.id); plants = plants.filter((p) => p.home !== home); log = log.filter((l) => !ids.includes(l.plant)); },
    /** Erfundener Bestand. Haupttag ist heute, damit immer etwas zu gießen ist, außer bei „watered“. */
    seed(home: string, kind: Seed, other: string | null) {
      const now = Date.now();
      const today = (new Date(`${berlinDay(now)}T00:00:00Z`).getUTCDay() + 6) % 7 + 1;
      const plus = (n: number) => (today - 1 + n) % 7 + 1;
      settings = { ...settings, [home]: kind === "watered" ? { ...DEFAULT_SETTINGS, mainDay: plus(6), secondDay: plus(2) } : { ...DEFAULT_SETTINGS, mainDay: today, secondDay: plus(3) } };
      if (kind === "empty") return;
      SEEDS.forEach(([name, species, speciesLatin, room, place, c, due], i) => {
        const id = uuid();
        plants.push({ home, id, name, species, speciesLatin, room, place, waterDays: c.water_days, care: c, remind: true, photo: null, createdAt: new Date(now - 90 * DAY + i).toISOString() });
        const ago = kind === "watered" ? 1 : due === 0 ? (c.water_days <= 4 ? 4 : 7) : due === 3 ? 0.1 : 7;
        const add = (l: Omit<Entry, "id" | "plant" | "photo">) => log.push({ id: uuid(), plant: id, photo: null, ...l });
        add({ kind: "watered", at: new Date(now - ago * DAY).toISOString(), userId: other ?? me(), note: null });
        add({ kind: "treated", at: new Date(now - (ago + 4.4) * DAY).toISOString(), userId: me(), note: "Neemöl gegen Milben" });
        add({ kind: "watered", at: new Date(now - (ago + 7.2) * DAY).toISOString(), userId: null, note: "Neues Blatt" });
      });
    },
  };
}
