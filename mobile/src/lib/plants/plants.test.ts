import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../errors";
import { createProbe } from "../probe";
import { identify } from "./identify";
import { fromBase64, stripJpeg, toBase64 } from "./jpeg";
import { createPlantMemory, DEFAULT_SETTINGS, fakeNextDay } from "./memory";
import { BIG, identifyImage, IDENTIFY, MAX_BYTES, photoPath, preparePhoto, SMALL, smallPath, type Render } from "./photo";
import { berlinDay, chooseDay, listNames, logBy, nameIdeas, nextStep, nextText, parseCare, parseIdentified, roomIdeas, shelves, uuid, whenText, type Plant, type PlantDetails } from "./plants";
import { ENTRY_GONE, identifyText, NO_PLANT, NO_SPECIES, PHOTO_LIMIT, TOXIC_LABEL, TOXIC_TEXT } from "./texts";
import { createUrls } from "./urls";

const NOW = Date.parse("2027-01-03T09:00:00Z"); // ein Sonntag
const plant = (p: Partial<Plant>): Plant => ({ id: p.name ?? "x", name: "Fred", species: null, speciesLatin: null, room: null, place: null, waterDays: 7, care: null, photo: null, remind: true, createdAt: "2026-12-01T00:00:00Z", lastWateredAt: null, nextDay: "2027-01-03", ...p });
const CARE = { water_days: 7, light: "bright", place: "Hell", temp_min: 18, temp_max: 27, tips: ["Tipp"], toxicity: "toxic" };

describe("Fotos ohne Standort", () => {
  const original = new Uint8Array(readFileSync(join(__dirname, "fixtures/gps.jpg")));
  const text = (b: Uint8Array) => Buffer.from(b).toString("latin1");
  /** Marker bis zu den Bilddaten */
  const markers = (b: Uint8Array) => { const m: number[] = []; for (let i = 2; b[i] === 0xff && b[i + 1] !== 0xda; i += 2 + (b[i + 2] << 8 | b[i + 3])) m.push(b[i + 1]); return m; };
  /** Zeigt der EXIF-Block auf ein GPS-Verzeichnis (Eintrag 0x8825)? */
  const hasGps = (b: Uint8Array) => {
    const at = text(b).indexOf("Exif\0\0");
    if (at < 0) return false;
    const v = new DataView(b.buffer, b.byteOffset + at + 6);
    const le = v.getUint16(0) === 0x4949, dir = v.getUint32(4, le);
    return Array.from({ length: v.getUint16(dir, le) }, (_, i) => v.getUint16(dir + 2 + i * 12, le)).includes(0x8825);
  };
  /** Schlimmster Fall: Die Bibliothek ließe alle Angaben im Bild stehen. */
  const careless: Render = async () => Buffer.from(original).toString("base64");

  it("das Testbild hat wirklich Koordinaten", () => {
    expect(hasGps(original)).toBe(true);
    expect(text(original)).toContain("Testhandy");
  });
  it("nichts, was das Handy verlässt, hat noch welche", async () => {
    const { big, small } = await preparePhoto(careless, "file://x");
    const ident = fromBase64(await identifyImage(careless, "file://x"));
    for (const b of [big, small, ident]) {
      expect(hasGps(b)).toBe(false);
      expect(markers(b)).not.toContain(0xe1);
      expect(text(b)).not.toMatch(/Exif|GPS|Testhandy|Testbild|http:\/\/ns\.adobe/);
      expect([...b.subarray(0, 2), ...b.subarray(-2)]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
    }
  });
  it("auch XMP, Kommentare und Angehängtes fliegen raus, die Bilddaten bleiben", () => {
    const clean = stripJpeg(original);
    const seg = (m: number, t: string) => [0xff, m, 0, t.length + 2, ...Buffer.from(t, "latin1")];
    const dirty = new Uint8Array([...clean.subarray(0, 2), ...seg(0xe1, "http://ns.adobe.com/xap/1.0/\0geo"), ...seg(0xed, "Photoshop"), ...seg(0xfe, "Ort"), ...seg(0xe2, "MPF\0geo"), ...clean.subarray(2), ...Buffer.from("angehängtes Video")]);
    expect(stripJpeg(dirty)).toEqual(clean);
    expect(stripJpeg(clean)).toEqual(clean);
  });
  it("Farbprofil bleibt, Kaputtes wird abgelehnt", () => {
    const clean = stripJpeg(original);
    const icc = [0xff, 0xe2, 0, 15, ...Buffer.from("ICC_PROFILE\0\x01")];
    expect(text(stripJpeg(new Uint8Array([...clean.subarray(0, 2), ...icc, ...clean.subarray(2)])))).toContain("ICC_PROFILE");
    for (const bad of [new Uint8Array(), new Uint8Array([1, 2, 3]), original.subarray(0, 60), clean.subarray(0, clean.length - 2)]) expect(() => stripJpeg(bad)).toThrow();
  });
  it("base64 hin und zurück", () => {
    for (const n of [0, 1, 2, 3, 200]) {
      const b = new Uint8Array(n).map((_, i) => i * 7);
      expect(toBase64(b)).toBe(Buffer.from(b).toString("base64"));
      expect(fromBase64(toBase64(b))).toEqual(b);
    }
  });

  /** So groß wie gewünscht: Füllstoff in den Bilddaten */
  const sized = (bytes: number) => { const c = stripJpeg(original); return Buffer.from([...c.subarray(0, -2), ...new Uint8Array(Math.max(0, bytes - c.length)).fill(1), 0xff, 0xd9]).toString("base64"); };
  it("Kanten und Größe: erst schlechtere Qualität, dann kleiner", async () => {
    const calls: [number, number][] = [];
    const render: Render = async (_u, edge, q) => { calls.push([edge, q]); return sized(edge * q * 500); };
    const { big, small } = await preparePhoto(render, "x");
    expect(big.length).toBeLessThanOrEqual(MAX_BYTES);
    expect(small.length).toBeLessThanOrEqual(60_000);
    expect(calls[0]).toEqual([BIG, 0.8]);
    expect(calls.some(([e]) => e === SMALL)).toBe(true);
    calls.length = 0;
    await identifyImage(render, "x");
    expect(Math.max(...calls.map(([e]) => e))).toBe(IDENTIFY);
    await expect(preparePhoto(async () => sized(MAX_BYTES + 5000), "x")).rejects.toThrow();
  });
  it("Pfade passen zur Regel der Datenbank", () => {
    const sql = readFileSync(join(__dirname, "../../../../supabase/migrations/20261228001300_pflanzen.sql"), "utf8");
    const rule = new RegExp(sql.match(/path ~ '([^']+)'/)![1]);
    const path = photoPath(uuid(), uuid(), { id: uuid(), big: new Uint8Array(), small: new Uint8Array() });
    expect(path).toMatch(rule);
    expect(smallPath(path)).toMatch(rule);
    expect(smallPath(path)).toMatch(/_klein\.jpg$/);
  });
});

describe("Gießtage", () => {
  it("Heute gilt in Deutschland, auch kurz nach Mitternacht", () => {
    expect(berlinDay(Date.parse("2027-01-02T23:30:00Z"))).toBe("2027-01-03");
    expect(berlinDay(Date.parse("2027-07-01T22:30:00Z"))).toBe("2027-07-02");
  });
  it("wann in Worten", () => {
    const w = (d: string) => whenText(d, NOW);
    expect(["2027-01-03", "2027-01-04", "2027-01-06", "2027-01-09", "2027-01-10", "2027-01-02", "2026-12-30", "2026-12-20"].map(w))
      .toEqual(["heute", "morgen", "Mittwoch", "Samstag", "10. Januar", "seit gestern", "seit Mittwoch", "seit dem 20. Dezember"]);
  });
  it("wer als Nächstes dran ist", () => {
    const list = [plant({ name: "Fred", nextDay: "2027-01-10" }), plant({ name: "Olga", nextDay: "2027-01-06" }), plant({ name: "Basti", nextDay: "2027-01-06" })];
    expect(nextText(list, NOW)).toBe("Am Mittwoch sind Olga und Basti dran.");
    expect(nextText(list.slice(0, 2), Date.parse("2027-01-05T09:00:00Z"))).toBe("Morgen ist Olga dran.");
    expect(nextText([], NOW)).toBe("");
    expect(listNames(["A", "B", "C", "D", "E"])).toBe("A, B und 3 weitere");
  });
  it("Demo und Probe rechnen wie die Prüffälle in docs/PFLANZEN.md", () => {
    const next = (from: string, days: number, s = DEFAULT_SETTINGS) => (Date.parse(fakeNextDay(`${from}T10:00:00Z`, "2026-01-01T00:00:00Z", days, s)) - Date.parse(from)) / 86_400_000;
    const so = "2027-01-03", mi = "2027-01-06", d = "2027-01-07";
    expect([[so, 6], [so, 7], [so, 10], [so, 11], [so, 30], [so, 4], [mi, 4], [d, 7]].map(([f, n]) => next(f as string, n as number))).toEqual([7, 7, 7, 14, 28, 3, 4, 10]);
    expect(next(so, 4, { ...DEFAULT_SETTINGS, secondDay: null })).toBe(7);
    expect(fakeNextDay(null, `${mi}T10:00:00Z`, 7, DEFAULT_SETTINGS)).toBe("2027-01-10");
    expect(fakeNextDay(null, `${so}T10:00:00Z`, 7, DEFAULT_SETTINGS)).toBe(so);
  });
  it("gewählte Tage sind nie gleich", () => {
    const s = { mainDay: 7, secondDay: 3, remindHour: 10 };
    expect(chooseDay(s, "main", 3)).toMatchObject({ mainDay: 3, secondDay: 7 });
    expect(chooseDay(s, "second", 7)).toMatchObject({ mainDay: 3, secondDay: 7 });
    expect(chooseDay(s, "main", 5)).toMatchObject({ mainDay: 5, secondDay: 3 });
    expect(chooseDay({ ...s, secondDay: null }, "main", 3)).toMatchObject({ mainDay: 3, secondDay: null });
    for (const second of [null, 1, 3]) for (let d = 1; d <= 7; d++) for (const w of ["main", "second"] as const) { const r = chooseDay({ ...s, secondDay: second }, w, d); expect(r.mainDay).not.toBe(r.secondDay); }
  });
  it("Rhythmus in Stufen, von beiden Seiten erreichbar", () => {
    expect([nextStep(1, -1), nextStep(1, 1), nextStep(14, 1), nextStep(24, 1), nextStep(24, -1), nextStep(60, 1)]).toEqual([undefined, 2, 16, 25, 21, undefined]);
  });
});

describe("Übersicht", () => {
  const list = (spec: string) => spec.split("").map((r, i) => plant({ name: `${r}${i}`, room: r === "-" ? null : r, createdAt: `2026-12-01T00:00:${String(i).padStart(2, "0")}Z` }));
  const shape = (spec: string, n: number) => shelves(list(spec), n).map((row) => row.map((s) => `${s.room}${s.plants.length}${s.more ? "+" : ""}`).join(" "));
  it("Räume teilen sich eine Reihe, nichts geht verloren", () => {
    expect(shape("WWFKKS", 3)).toEqual(["W2 F1", "K2 S1"]);
    expect(shape("WWWWWF", 3)).toEqual(["W3", "W2+ F1"]);
    expect(shape("-WW", 2)).toEqual(["W2", "Ohne Raum1"]);
    for (const n of [2, 3]) expect(shelves(list("WFWKKWWS-F"), n).flat().reduce((a, s) => a + s.plants.length, 0)).toBe(10);
  });
  it("Räume der Sparrows sind nur Vorschläge", () => {
    expect(roomIdeas([], [])).toEqual(["Wohnzimmer", "Küche", "Schlafzimmer", "Flur"]);
    expect(roomIdeas(["Bad", "Küche"], [plant({ room: "Büro" })]).slice(0, 4)).toEqual(["Bad", "Küche", "Büro", "Wohnzimmer"]);
  });
});

describe("Anlegen", () => {
  it("Namen: erst die der Bestimmung, nie vergebene", () => {
    expect(nameIdeas(["Lotte", "Ufi"], ["lotte"], () => 0.5)[0]).toBe("Ufi");
    const ideas = nameIdeas([], ["Fred"]);
    expect(ideas).toHaveLength(5);
    expect(ideas).not.toContain("Fred");
  });
  it("eigene IDs sind gültig", () => { for (let i = 0; i < 50; i++) expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/); });
  it("Steckbrief: Unpassendes wird keiner, Giftigkeit im Zweifel ungeklärt", () => {
    expect(parseCare(CARE)).toEqual(CARE);
    expect(parseCare({ ...CARE, toxicity: "harmless" })?.toxicity).toBe("unknown");
    for (const bad of [null, 5, {}, { ...CARE, light: "neon" }, { ...CARE, temp_min: "18" }]) expect(parseCare(bad)).toBeNull();
  });
  it("Antwort der Bestimmung", () => {
    const c = { name_de: "Efeu", name_botanical: "Hedera helix", confidence: "high", care: CARE };
    expect(parseIdentified({ is_plant: true, candidates: [c, { ...c, care: null }, c, c, c], name_ideas: ["A", 3] })).toMatchObject({ candidates: [{ name_de: "Efeu" }, {}, {}], name_ideas: ["A"] });
    expect(parseIdentified({ candidates: [] })).toBeNull();
  });
  it("scheitert nie laut, sagt immer, dass es von Hand geht", async () => {
    const api = (r: unknown) => ({ identify: async () => { if (r instanceof Error) throw r; return r; } }) as never;
    expect(await identify(api({ is_plant: false, candidates: [], name_ideas: [] }), "h", { image: "" })).toEqual({ text: NO_PLANT });
    expect(await identify(api({ is_plant: true, candidates: [], name_ideas: [] }), "h", { species: "Xy" })).toEqual({ text: NO_SPECIES });
    expect(await identify(api(new ApiError("offline", "Keine Verbindung.")), "h", { image: "" })).toEqual({ text: "Keine Verbindung." });
    for (const code of ["limit_user", "limit_total", "too_large", "refused", "timeout", "not_configured", "irgendwas"]) expect(identifyText(code)).toMatch(/trag die Art selbst ein/i);
    // Wer nur die Art eingetippt hat, liest nichts von Fotos und soll sie nicht noch einmal eintragen
    for (const code of ["limit_user", "limit_total", "too_large", "refused", "timeout", "not_configured", "irgendwas"]) {
      expect(identifyText(code, false)).toMatch(/ohne Steckbrief weiter/);
      expect(identifyText(code, false)).not.toMatch(/Foto|trag die Art/i);
    }
  });
  it("Giftigkeit: ungeprüft gekennzeichnet, nie „ungiftig“, nichts über Katzen und Hunde", () => {
    expect(TOXIC_LABEL).toMatch(/ungeprüft/);
    for (const t of Object.values(TOXIC_TEXT)) expect(t).not.toMatch(/ungiftig|harmlos|unbedenklich|Katze|Hund/i);
  });
  it("wer im Logbuch steht", () => {
    const m = [{ userId: "a", name: "Alex" }, { userId: "b", name: null }];
    expect([logBy("ich", "ich", m), logBy("a", "ich", m), logBy("b", "ich", m), logBy(null, "ich", m)]).toEqual(["von dir", "von Alex", "von einem Mitglied", "von einem ehemaligen Mitglied"]);
  });
});

describe("Adressen der Fotos", () => {
  it("fragt gebündelt, merkt sie sich und holt abgelaufene neu", async () => {
    let clock = 0;
    const load = vi.fn(async (paths: string[]) => Object.fromEntries(paths.filter((p) => p !== "weg").map((p) => [p, `${p}?${clock}`])));
    const url = createUrls(load, () => clock);
    expect(await Promise.all([url("a"), url("b"), url("a"), url("weg")])).toEqual(["a?0", "b?0", "a?0", null]);
    expect(load.mock.calls).toEqual([[["a", "b", "weg"]]]);
    await url("a");
    expect(load).toHaveBeenCalledTimes(1);
    clock = 55 * 60_000;
    expect(await url("a")).toBe(`a?${clock}`);
  });
  it("ohne Netz null, danach klappt es wieder", async () => {
    let ok = false;
    const url = createUrls(async () => { if (!ok) throw new Error(); return { a: "A" }; });
    expect(await url("a")).toBeNull();
    ok = true;
    expect(await url("a")).toBe("A");
  });
});

describe("Demo und Probe", () => {
  const details = (d: Partial<PlantDetails> = {}): PlantDetails => ({ name: "Lotte", species: null, species_latin: null, room: null, place: null, water_days: 7, care: null, remind: true, ...d });
  const pic = () => ({ id: uuid(), big: new Uint8Array([1]), small: new Uint8Array([2]) });
  const now = <T,>(job: () => T) => Promise.resolve().then(job);

  it("anlegen, gießen, zurücknehmen, löschen", async () => {
    const { api } = createPlantMemory(now, () => "ich");
    const id = uuid(), photo = pic();
    await api.addPlant("h", id, details(), photo);
    await api.addPlant("h", id, details({ name: "Doppelt" }), photo); // zweiter Versuch nach einem Netzfehler
    let { plants } = await api.plants("h");
    expect(plants).toHaveLength(1);
    expect(plants[0]).toMatchObject({ name: "Lotte", lastWateredAt: null });
    const path = plants[0].photo!;
    expect(await api.photoUrls([path, smallPath(path), "fremd"])).toEqual({ [path]: "data:image/jpeg;base64,AQ==", [smallPath(path)]: "data:image/jpeg;base64,Ag==" });
    const [log] = await api.logPlants("h", [id], "watered");
    await api.logPlants("h", [id], "treated", { note: "Neemöl" });
    expect((await api.plants("h")).plants[0].lastWateredAt).not.toBeNull();
    await api.undoLog([log]);
    expect((await api.plants("h")).plants[0].lastWateredAt).toBeNull(); // Behandeln zählt nicht als Gießen
    expect(await api.plantLog(id)).toMatchObject([{ kind: "treated", note: "Neemöl", userId: "ich" }]);
    await api.updatePlant("h", id, { room: "Bad" });
    await api.updatePlant("h", id, { remind: false });
    expect((await api.plants("h")).plants[0].remind).toBe(false);
    await api.updatePlant("h", id, {}, null);
    ({ plants } = await api.plants("h"));
    expect(plants[0]).toMatchObject({ name: "Lotte", room: "Bad", photo: null });
    await api.removePlant(id);
    expect((await api.plants("h")).plants).toEqual([]);
    await expect(api.updatePlant("h", id, {})).rejects.toMatchObject({ kind: "forbidden" });
  });
  it("gießen, Notiz und Foto dazu, dann zurücknehmen: Eintrag weg, Pflanze wieder dran", async () => {
    let me = "ich";
    const { api, seed } = createPlantMemory(now, () => me);
    seed("h", "normal", "o");
    const fred = async () => (await api.plants("h")).plants[0];
    const before = await fred(), old = await api.plantLog(before.id);
    const [log] = await api.logPlants("h", [before.id], "watered");
    expect((await fred()).nextDay > before.nextDay).toBe(true);
    await api.updateLog("h", before.id, log, { note: "Neues Blatt" });
    await api.updateLog("h", before.id, log, { photo: pic() }); // die Notiz bleibt
    const entries = await api.plantLog(before.id);
    expect(entries).toHaveLength(old.length + 1);
    expect(entries[0]).toMatchObject({ id: log, kind: "watered", note: "Neues Blatt", photo: expect.stringContaining(before.id) });
    me = "andere";
    await expect(api.updateLog("h", before.id, log, { note: "x" })).rejects.toMatchObject({ kind: "forbidden", message: ENTRY_GONE });
    me = "ich";
    await api.undoLog([log]);
    expect(await api.plantLog(before.id)).toEqual(old);
    expect(await fred()).toEqual(before);
    await expect(api.updateLog("h", before.id, log, { note: "x" })).rejects.toMatchObject({ message: ENTRY_GONE });
  });
  it("Probe: Störungen genau einmal, der eigene Name bleibt", async () => {
    const { api, setFault } = createProbe(async () => {});
    const home = await api.createHousehold("Zuhause");
    setFault("photo_limit");
    const id = uuid();
    await expect(api.addPlant(home, id, details(), pic())).rejects.toMatchObject({ kind: "photo", message: PHOTO_LIMIT });
    expect((await api.plants(home)).plants).toEqual([]);
    await api.addPlant(home, id, details(), pic());
    setFault("identify");
    await expect(api.identify(home, { image: "x" })).rejects.toThrow(/erkennt/);
    expect((await api.identify(home, { image: "x" })).candidates).toHaveLength(3);
    await api.setMyName(home, "Robin");
    expect((await api.members(home))[0].name).toBe("Robin");
    await api.deleteAccount();
    expect((await api.plants(home)).plants).toEqual([]);
  });
});
