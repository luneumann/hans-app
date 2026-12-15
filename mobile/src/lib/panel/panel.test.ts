import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Household } from "../api";
import { ApiError } from "../errors";
import { createProbe, PROBE_LOGIN, PROBE_PANEL, PROBE_TOKEN } from "../probe";
import { NEW_SPARROW, type Room } from "../readings";
import { PanelFlow, type PanelStep } from "./flow";
import { searchPlaces } from "./openMeteo";
import { claimText, cleanCode, codeReady, formatCode, mayEdit, misread, NEW_PANEL, roomOptions, roomsMissing, shownRooms, toggleRoom } from "./panel";
import { FAKE_PLACES, parsePlaces, PlaceSearch, TYPING_MS, type Place } from "./places";

const repo = (path: string) => readFileSync(join(__dirname, "../../../..", path), "utf8");
const room = (id: string, outdoor = false, name = id): Room => ({ id, kind: "sparrow", name, outdoor, pairedAt: null, latest: null });
const step = <K extends PanelStep["at"]>(f: PanelFlow, at: K) => {
  expect(f.step.at).toBe(at);
  return f.step as Extract<PanelStep, { at: K }>;
};

async function home() {
  const probe = createProbe(async () => {});
  const id = await probe.api.createHousehold("Zuhause");
  const household: Household = { id, name: "Zuhause", role: "owner" };
  const sparrow = (n: string, outdoor = false) => probe.api.registerSparrow(id, { id: n, name: n, secretHash: "" }, n, outdoor);
  return { probe, api: probe.api, household, sparrow, flow: new PanelFlow({ api: probe.api }, { household }) };
}

describe("Code vom Panel", () => {
  it("zwei Vierergruppen, groß, Leerzeichen und Striche egal", () => {
    for (const s of ["k7mxp2qd", "K7MX P2QD", " k7mx-p2qd ", "k7 mx p2–qd", "K7MXP2QDXYZ"]) expect(formatCode(s)).toBe("K7MX P2QD");
    expect(cleanCode("ä k7ß")).toBe("K7");
  });
  it("lässt sich Zeichen für Zeichen tippen und wieder löschen", () => {
    expect(["k", "K7mx", "K7MXp"].map(formatCode)).toEqual(["K", "K7MX", "K7MX P"]);
    expect(formatCode("K7MX ")).toBe("K7MX");
  });
  it("erkennt verlesene Zeichen mit demselben Alphabet wie die Datenbank", () => {
    const abc = repo("supabase/migrations/20261214000800_displays.sql").match(/abc constant text := '(\w+)'/)![1];
    for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") expect(misread(c), c).toBe(!abc.includes(c));
    expect(codeReady("K7MX P2QD")).toBe(true);
    expect(codeReady("K7MX P2Q")).toBe(false);
    expect(codeReady("K7MX P2Q0")).toBe(false);
  });
  it("sagt bei der Sperre, wie lange", () => {
    expect(claimText({ status: "limited", minutes: 1 })).toContain("1 Minute ");
    expect(claimText({ status: "limited", minutes: 7 })).toContain("7 Minuten");
  });
});

describe("Räume für Layout 1", () => {
  const A = room("a"), B = room("b"), C = room("c"), D = room("d"), X = room("x", true), Y = room("y", true);
  it("zwei drinnen und einer draußen, sonst drei drinnen", () => {
    expect(roomOptions([A, B, C, X])).toMatchObject({ slots: 2, need: 2 });
    expect(roomOptions([A, B, C, D])).toMatchObject({ slots: 3, need: 3 });
    expect(shownRooms(roomOptions([A, B, C, X]), [])).toEqual(["a", "b", "x"]);
  });
  it("kommt mit keinem und mit einem Sparrow aus", () => {
    for (const [rooms, shown] of [[[], []], [[A], ["a"]], [[X], ["x"]]] as const) {
      const o = roomOptions([...rooms]);
      expect(shownRooms(o, [])).toEqual(shown);
      expect(roomsMissing(o, shownRooms(o, []))).toBe(0);
    }
  });
  it("wählt ab und an, voll ist voll, ohne vollständige Auswahl geht es nicht weiter", () => {
    const o = roomOptions([A, B, C, X, Y]);
    expect(toggleRoom(o, ["a", "b", "x"], "c")).toEqual(["a", "b", "x"]);
    const less = toggleRoom(o, ["a", "b", "x"], "a");
    expect(less).toEqual(["b", "x"]);
    expect(roomsMissing(o, less)).toBe(1);
    expect(toggleRoom(o, less, "c")).toEqual(["b", "c", "x"]);
    expect(toggleRoom(o, less, "y")).toEqual(["b", "y"]);
    expect(toggleRoom(o, less, "x")).toEqual(["b", "x"]);
  });
  it("vergisst entfernte Sparrows und übergeht angefangene", () => {
    expect(shownRooms(roomOptions([A, B, C]), ["weg", "c"])).toEqual(["c", "a", "b"]);
    expect(roomOptions([A, room("neu", false, NEW_SPARROW)]).indoor).toEqual([A]);
  });
  it("zeigt dasselbe wie der Server", () => {
    const src = repo("server/utils/epaper/layout1.ts").match(/export function pickRooms[\s\S]*?\n\}\n/)![0].replace("export ", "");
    const pick = new Function("COLS", `${ts.transpile(src, { target: ts.ScriptTarget.ESNext })}; return pickRooms;`)(3) as (all: Room[], chosen: string[]) => Room[];
    for (const all of [[], [A], [X], [A, X], [A, B, C], [A, B, C, D], [A, B, C, X], [A, B, C, D, X, Y]]) {
      const o = roomOptions(all);
      for (const saved of [[], ["c", "a"], ["b", "y"], ["d", "c", "b"], ["weg"]]) {
        const shown = shownRooms(o, saved);
        const server = (chosen: string[]) => pick(all, chosen).map((r) => r.id);
        expect(server(shown)).toEqual(shown);
        expect([...server(saved)].sort()).toEqual([...shown].sort());
      }
    }
  });
});

describe("Ortssuche", () => {
  const hit = (name: string, admin1: string, more = {}) => ({ name, latitude: 50, longitude: 10, feature_code: "PPL", country: "Deutschland", admin1, ...more });
  it("nennt Region und Land, bei Zwillingen auch den Kreis, und lässt Flughäfen weg", () => {
    const places = parsePlaces({ results: [
      hit("Neustadt", "Hessen"), hit("Neustadt", "Bayern", { admin3: "Kreis A" }), hit("Neustadt", "Bayern", { admin3: "Kreis B" }),
      hit("Berlin", "Berlin"), hit("Flughafen", "Hessen", { feature_code: "AIRP" }), { name: "ohne Lage" },
    ] });
    expect(places.map((p) => `${p.name}: ${p.detail}`)).toEqual([
      "Neustadt: Hessen, Deutschland", "Neustadt: Kreis A, Bayern, Deutschland", "Neustadt: Kreis B, Bayern, Deutschland", "Berlin: Deutschland",
    ]);
    expect(parsePlaces({ generationtime_ms: 1 })).toEqual([]);
  });
  it("schickt nur den Text, ohne Schlüssel", async () => {
    const get = vi.fn(async (_url: string) => new Response("{}"));
    await searchPlaces("Bad Ort&x=1", get as unknown as typeof fetch);
    expect(get.mock.calls[0][0]).toBe("https://geocoding-api.open-meteo.com/v1/search?name=Bad%20Ort%26x%3D1&count=20&language=de&format=json");
  });
  it("unterscheidet offline und gestört", async () => {
    const as = (f: () => Promise<Response>) => f as unknown as typeof fetch;
    await expect(searchPlaces("ab", as(async () => { throw new TypeError("x"); }))).rejects.toMatchObject({ kind: "offline" });
    await expect(searchPlaces("ab", as(async () => new Response("", { status: 503 })))).rejects.toThrow(/Ortssuche/);
    await expect(searchPlaces("ab", as(async () => new Response("<html>")))).rejects.toThrow(/Ortssuche/);
  });

  describe("beim Tippen", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    it("wartet auf die Pause und fragt nur einmal", async () => {
      const ask = vi.fn(async () => FAKE_PLACES);
      const s = new PlaceSearch(ask);
      for (const t of ["M", "Mu", "Mus", "Muster "]) { s.type(t); await vi.advanceTimersByTimeAsync(TYPING_MS - 1); }
      expect(ask).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(ask.mock.calls).toEqual([["Muster"]]);
      s.type("Muster  ");
      await vi.advanceTimersByTimeAsync(TYPING_MS);
      expect(ask).toHaveBeenCalledTimes(1);
      expect(s.state.at).toBe("hits");
    });
    it("verwirft Antworten auf ältere Eingaben", async () => {
      const answers: Record<string, (p: Place[]) => void> = {};
      const s = new PlaceSearch((t) => new Promise((r) => { answers[t] = r; }));
      s.type("Alt"); await vi.advanceTimersByTimeAsync(TYPING_MS);
      s.type("Neu"); await vi.advanceTimersByTimeAsync(TYPING_MS);
      answers.Neu([FAKE_PLACES[2]]); await vi.advanceTimersByTimeAsync(0);
      answers.Alt([FAKE_PLACES[0]]); await vi.advanceTimersByTimeAsync(0);
      expect(s.state).toEqual({ at: "hits", places: [FAKE_PLACES[2]] });
      s.type("");
      expect(s.state.at).toBe("idle");
    });
    it("meldet keine Treffer und Fehler, danach geht es nochmal", async () => {
      const ask = vi.fn<(t: string) => Promise<Place[]>>().mockRejectedValueOnce(new ApiError("offline", "weg")).mockResolvedValue([]);
      const s = new PlaceSearch(ask);
      s.type("Xyz"); await vi.advanceTimersByTimeAsync(TYPING_MS);
      expect(s.state).toEqual({ at: "error", message: "weg" });
      await s.retry();
      expect(s.state).toEqual({ at: "none", text: "Xyz" });
    });
  });
});

describe("Panel einrichten", () => {
  it("vom Code bis zum Wetterort", async () => {
    const { api, household, sparrow, flow } = await home();
    await sparrow("Bad"); await sparrow("Küche"); await sparrow("Balkon", true);
    await flow.claim("k7mx-p2qd");
    expect((await api.panels(household.id))[0].name).toBe(NEW_PANEL);
    await flow.saveRoom("Flur");
    const l = step(flow, "layout");
    expect(l.rooms).toEqual(["Bad", "Küche", "Balkon"]);
    await flow.saveLayout(1, ["Küche", "Bad", "Balkon"]);
    step(flow, "place");
    await flow.savePlace(FAKE_PLACES[0]);
    step(flow, "done");
    expect(await api.panels(household.id)).toMatchObject([{ name: "Flur", layout: 1, rooms: ["Küche", "Bad", "Balkon"] }]);
    expect(await api.weatherPlace(household.id)).toBe("Musterstadt");
  });
  it("legt ohne Haushalt erst einen an und geht ohne Sparrow", async () => {
    const { api } = createProbe(async () => {});
    const flow = new PanelFlow({ api }, { household: null });
    step(flow, "home");
    await flow.nameHome("Zuhause");
    await flow.claim(PROBE_PANEL);
    await flow.saveRoom("Flur");
    expect(step(flow, "layout").rooms).toEqual([]);
    await flow.saveLayout(1, []);
    await flow.savePlace(null);
    expect(step(flow, "done").place).toBe(false);
  });
  it("falscher Code und Sperre bleiben beim Code, mit klarer Meldung", async () => {
    const { flow } = await home();
    for (let i = 0; i < 5; i++) {
      await flow.claim("AAAA AAAA");
      expect(step(flow, "code").error).toMatch(/kennt Hans nicht/);
    }
    await flow.claim(PROBE_PANEL);
    expect(step(flow, "code").error).toMatch(/15 Minuten/);
  });
  it("ging nur die Antwort verloren, ist das Panel trotzdem da", async () => {
    const { api, household } = await home();
    const claimPanel = vi.fn(async (...a: Parameters<typeof api.claimPanel>) => {
      await api.claimPanel(...a);
      throw new ApiError("offline", "weg");
    });
    const flow = new PanelFlow({ api: { ...api, claimPanel } }, { household });
    await flow.claim(PROBE_PANEL);
    expect(step(flow, "code").error).toBe("weg");
    await flow.claim(PROBE_PANEL);
    step(flow, "room");
    expect(claimPanel).toHaveBeenCalledTimes(1);
    expect(await api.panels(household.id)).toHaveLength(1);
  });
  it("beim zweiten Panel steht der Wetterort schon fest", async () => {
    const { api, household, flow } = await home();
    await api.setWeatherPlace(household.id, FAKE_PLACES[0]);
    await flow.claim(PROBE_PANEL);
    await flow.saveRoom("Flur");
    await flow.saveLayout(2, []);
    expect(step(flow, "done").place).toBe(true);
  });
  it("abgebrochen geht es beim Raum weiter", async () => {
    const { api, household, flow } = await home();
    await flow.claim(PROBE_PANEL);
    flow.stop();
    const again = new PanelFlow({ api }, { household, resume: (await api.panels(household.id))[0].id });
    await again.saveRoom("Flur");
    step(again, "layout");
    expect(await api.panels(household.id)).toMatchObject([{ name: "Flur" }]);
  });
  it("nach dem Schließen ändert eine späte Antwort nichts mehr", async () => {
    const { flow } = await home();
    const late = flow.claim(PROBE_PANEL);
    flow.stop();
    await late;
    expect(step(flow, "code").busy).toBe(true);
  });
});

describe("Rechte und Entfernen", () => {
  it("einrichten dürfen nur Besitzer, und wer noch keinen Haushalt hat", () => {
    expect(mayEdit(null)).toBe(true);
    expect(mayEdit({ id: "h", name: "x", role: "owner" })).toBe(true);
    expect(mayEdit({ id: "h", name: "x", role: "member" })).toBe(false);
  });
  it("Gäste sehen das Panel, ändern aber nichts", async () => {
    const { api } = createProbe(async () => {});
    await api.verifyCode("", PROBE_LOGIN);
    await api.redeemInvite(PROBE_TOKEN);
    const [p] = await api.panels("alex");
    expect(p.name).toBe("Flur");
    const no = { kind: "forbidden" };
    await expect(api.claimPanel("alex", PROBE_PANEL, "x")).rejects.toMatchObject(no);
    await expect(api.setPanel(p.id, 2, [])).rejects.toMatchObject(no);
    await expect(api.setWeatherPlace("alex", FAKE_PLACES[0])).rejects.toMatchObject(no);
    await expect(api.removeDevice(p.id)).rejects.toMatchObject(no);
    await expect(api.removeDevice("a1")).rejects.toMatchObject(no);
  });
  it("ein Panel ist nie ein Raum, und Entfernen trifft nur das eine Gerät", async () => {
    const { api, household, sparrow, flow } = await home();
    await sparrow("Bad");
    await flow.claim(PROBE_PANEL);
    expect((await api.rooms(household.id)).map((r) => r.id)).toEqual(["Bad"]);
    await api.removeDevice((await api.panels(household.id))[0].id);
    expect(await api.panels(household.id)).toEqual([]);
    await api.removeDevice("Bad");
    expect(await api.rooms(household.id)).toEqual([]);
    expect(readFileSync(join(__dirname, "../api.supabase.ts"), "utf8")).toMatch(/room_name, is_outdoor, paired_at"\)[^\n]*\.eq\("kind", "sparrow"\)/);
  });
});
