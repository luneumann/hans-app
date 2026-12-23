import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Household } from "../api";
import { ApiError } from "../errors";
import { createProbe, PROBE_LOGIN, PROBE_PANEL, PROBE_TOKEN, type Fault } from "../probe";
import { segments, series } from "../history";
import { LOCKED_TEXT, removal, UNSURE_TEXT } from "../remove";
import { groupRooms, indoorSummary, NEW_SPARROW, freshness, mergeLatest, PANEL_STALE_MS, silentText, SILENT_MS, STALE_MS, type Latest, type Room } from "../readings";
import { JOIN_DEADLINE_MS } from "../setup/connect";
import { parseInfo, parsePanelInfo, type LinkStatus, type Net, type PanelInfo, type PanelRadio } from "../setup/radio";
import { PanelFlow, type PanelStep } from "./flow";
import { searchPlaces } from "./openMeteo";
import { asRoom, claimText, cleanCode, codeReady, formatCode, mayEdit, measuringPanels, misread, NEW_PANEL, roomOptions, roomsMissing, shownRooms, toggleRoom, type Panel } from "./panel";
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

describe("Panel per Bluetooth", () => {
  const NET: Net = { ssid: "Heimnetz", signal: 82, sec: "wpa" };
  const NAME = "Panel A3F2";
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const sleep = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); };
  const open = async (fault?: Fault) => {
    const probe = createProbe(sleep);
    const id = await probe.api.createHousehold("Zuhause");
    const household: Household = { id, name: "Zuhause", role: "owner" };
    const start = () => new PanelFlow({ api: probe.api, radio: probe.panelRadio, sleep }, { household });
    if (fault) probe.setFault(fault);
    return { probe, household, start, flow: start() };
  };
  const toNets = async (f: PanelFlow) => { await f.search(); await f.choose(NAME); };
  const online = async (f: PanelFlow) => { await toNets(f); await f.join(NET, "geheim123"); };
  /** Panel, das diese Zustände meldet, den letzten immer wieder. */
  function scripted(states: LinkStatus[], info: PanelInfo = { name: NAME, paired: false }) {
    const link = {
      info: async () => info, scan: async () => [NET], join: vi.fn(async () => true),
      status: async () => (states.length > 1 ? states.shift()! : states[0]),
      end: vi.fn(async (_how: "done" | "again") => {}), close: vi.fn(),
    };
    const radio: PanelRadio = { state: async () => "on", search: async () => [NAME], connect: vi.fn(async () => link) };
    const flow = new PanelFlow({ api: createProbe(sleep).api, radio, sleep }, { household: { id: "h", name: "x", role: "owner" } });
    return { link, radio, flow };
  }

  it("liest hans-info vom Panel, ein Sparrow ist keins und umgekehrt", () => {
    const info = { v: 1, kind: "panel", name: NAME, firmware: "2.0.0", hw: "E1002", paired: false };
    const read = (more: object) => parsePanelInfo(JSON.stringify({ ...info, ...more }));
    expect(read({})).toEqual({ name: NAME, paired: false });
    expect(read({ paired: true }).paired).toBe(true);
    expect(() => read({ v: 2 })).toThrow("update");
    for (const bad of [{ kind: undefined }, { kind: "sparrow" }, { paired: undefined }, { name: 1 }]) expect(() => read(bad)).toThrow("lost");
    expect(() => parseInfo(JSON.stringify(info))).toThrow("lost");
  });

  it("Erfolg: suchen, WLAN, dann Code, Raum und Layout", async () => {
    const { probe, household, flow } = await open();
    step(flow, "guide");
    await flow.search();
    const { names } = step(flow, "choose");
    expect(names).toContain(NAME);
    expect(names.every((n) => n.startsWith("Panel "))).toBe(true);
    await flow.choose(NAME);
    expect(step(flow, "nets").nets!.map((n) => n.ssid)).toContain("Heimnetz");
    flow.pick(NET);
    step(flow, "password");
    await flow.join(NET, "geheim123");
    // vorher gehört es niemandem, der Hinweis aufs Warten bleibt auch nach einem falschen Code
    expect(step(flow, "code").fresh).toBe(true);
    expect(await probe.api.panels(household.id)).toEqual([]);
    await flow.claim("AAAA AAAA");
    expect(step(flow, "code")).toMatchObject({ fresh: true, error: expect.stringMatching(/kennt Hans nicht/) });
    await flow.claim(PROBE_PANEL);
    await flow.saveRoom("Flur");
    await flow.saveLayout(2, []);
    step(flow, "place");
    expect(await probe.api.panels(household.id)).toMatchObject([{ name: "Flur", layout: 2 }]);
    expect(await probe.api.rooms(household.id)).toEqual([]);
  });

  it("beendet mit done, erst wenn es online ist, und legt dann auf", async () => {
    const { flow, link } = scripted(["waiting", "connecting", "checking", "online"]);
    await toNets(flow);
    expect(link.end).not.toHaveBeenCalled();
    await flow.join(NET, "geheim123");
    expect(link.end.mock.calls).toEqual([["done"]]);
    expect(link.close).toHaveBeenCalled();
  });

  it("falsches Passwort: noch einmal eingeben, ohne Neustart", async () => {
    const { flow } = await open("password");
    await online(flow);
    expect(step(flow, "password").error).toMatch(/Prüf das Passwort/);
    await flow.join(NET, "geheim123");
    step(flow, "code");
  });

  it("kein Internet: fragt weiter und macht von selbst weiter", async () => {
    const { flow } = scripted(["waiting", "no_internet", "no_internet", "checking", "online"]);
    const seen: string[] = [];
    flow.subscribe(() => { const s = flow.step; if (s.at === "joining" && s.stuck) seen.push(s.stuck); });
    await online(flow);
    expect(seen).toContain("no_internet");
    step(flow, "code");
  });

  it("bleibt es ohne Internet, hört die App nach der Frist auf und startet es mit again neu", async () => {
    const { flow, link, radio } = scripted(["waiting", "no_internet"]);
    const from = Date.now();
    await online(flow);
    expect(step(flow, "joining")).toMatchObject({ stuck: "no_internet", gaveUp: true });
    expect(Date.now() - from).toBeGreaterThanOrEqual(JOIN_DEADLINE_MS);
    link.status = async () => "waiting";
    await flow.otherWifi();
    expect(link.end.mock.calls).toEqual([["again"]]);
    expect(radio.connect).toHaveBeenCalledTimes(2);
    step(flow, "nets");
  });

  it("Fenster abgelaufen: Verbindung weg, nicht mehr zu finden, nach dem Tastendruck geht es", async () => {
    const { flow } = await open("expired");
    await online(flow);
    expect(step(flow, "problem").kind).toBe("lost");
    await flow.again();
    expect(step(flow, "problem").kind).toBe("not_found");
    await flow.again();
    await flow.choose(NAME);
    await flow.join(NET, "geheim123");
    step(flow, "code");
  });

  it("Abbruch mitten im Verbinden: legt auf, und nichts Spätes ändert mehr etwas", async () => {
    const { flow, link } = scripted(["waiting", "connecting", "online"]);
    await toNets(flow);
    const late = flow.join(NET, "geheim123");
    flow.stop();
    await late;
    expect(link.close).toHaveBeenCalled();
    expect(link.end).not.toHaveBeenCalled();
    step(flow, "joining");
  });

  it("WLAN wechseln: gehört es schon dazu, endet es ohne Code, Raum und Layout bleiben", async () => {
    const { probe, household, flow, start } = await open();
    await online(flow);
    await flow.claim(PROBE_PANEL);
    await flow.saveRoom("Flur");
    const before = await probe.api.panels(household.id);
    const again = start();
    await online(again);
    step(again, "online");
    expect(await probe.api.panels(household.id)).toMatchObject([{ id: before[0].id, name: "Flur" }]);
  });

  it("wurde es inzwischen entfernt, führt ein Weg zum Code", async () => {
    const { probe, household, flow, start } = await open();
    await online(flow);
    await flow.claim(PROBE_PANEL);
    await probe.api.removeDevice(flow.id!);
    const again = start();
    await online(again);
    step(again, "online");
    again.toCode();
    expect(step(again, "code").fresh).toBe(false);
    await again.claim(PROBE_PANEL);
    step(again, "room");
    expect(await probe.api.panels(household.id)).toHaveLength(1);
  });

  it("zeigt es schon einen Code, geht es ohne Bluetooth", async () => {
    const { flow } = await open();
    flow.toCode();
    await flow.claim(PROBE_PANEL);
    step(flow, "room");
  });

  it.each(["bt_off", "bt_denied", "not_found"] as const)("%s: sagt es und macht danach weiter", async (fault) => {
    const { flow } = await open(fault);
    await flow.search();
    expect(step(flow, "problem").kind).toBe(fault);
    await flow.again();
    step(flow, "choose");
  });

  it("jede Meldung, die vorkommen kann, spricht vom Panel und nie vom Sparrow", () => {
    const words = readFileSync(join(__dirname, "../../components/setup/panelWords.ts"), "utf8");
    expect(words).not.toMatch(/Sparrow|RESET|BOOT/);
    for (const k of ["bt_off", "bt_denied", "not_found", "lost", "update", "server"]) expect(words).toContain(`${k}:`);
    expect(words).toMatch(/wifi_failed:[^\n]*Prüf das Passwort/);
  });

  it("die Sparrow-Einrichtung spricht vom Akku, nie von RESET oder BOOT", () => {
    const steps = readFileSync(join(__dirname, "../../components/setup/steps.tsx"), "utf8");
    expect(steps).not.toMatch(/RESET|BOOT/);
    expect(steps).toMatch(/Akku ab, zähl bis fünf/);
    expect(steps).not.toMatch(/Karte in der Box/);
    expect(steps).toMatch(/Der Name steht auf dem Gehäuse\./);
    expect(steps).toMatch(/Vergleich den Namen auf dem Gehäuse\./);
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
    expect(readFileSync(join(__dirname, "../api.supabase.ts"), "utf8")).toMatch(/room_name, is_outdoor, paired_at, last_seen_at, battery_pct, battery_v"\)[^\n]*\.eq\("kind", "sparrow"\)/);
  });
});

describe("Panels, die selbst messen", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  const value = (age = 0): Latest => ({ at: new Date(now - age).toISOString(), temperature: 21, humidity: 48, pressure: null });
  const panel = (id: string, latest: Latest | null, name = id): Panel => ({ id, name, pairedAt: null, imageAt: null, battery: null, layout: 1, rooms: [], latest });

  it("in die Übersicht kommt nur, was gemessen hat und einen Raum hat", () => {
    const list = measuringPanels([panel("Flur", value()), panel("Bad", null), panel("neu", value(), NEW_PANEL)]);
    expect(list).toEqual([{ id: "Flur", kind: "display", name: "Flur", outdoor: false, pairedAt: null, latest: value() }]);
  });
  it("veraltet und still gilt wie bei einem Raum, heißt aber Panel", () => {
    const old = asRoom(panel("Flur", value(PANEL_STALE_MS + 1))), silent = asRoom(panel("Küche", value(SILENT_MS + 1)));
    const bath: Room = { ...room("Bad"), latest: value(SILENT_MS + 1) };
    const g = groupRooms([old, silent, bath], now);
    expect(g.indoor).toEqual([old]);
    expect(silentText(g.silent)).toBe("1 Raum und 1 Panel still");
    expect(silentText([silent])).toBe("1 Panel still");
    expect(silentText([bath, bath])).toBe("2 Räume still");
    expect(indoorSummary([asRoom(panel("Flur", value()))], now).text).toMatch(/^Drinnen ist es/);
  });
  it("veraltet erst nach 75 Minuten, ein Sparrow weiter nach 20", () => {
    const min = 60_000;
    const state = (kind: Room["kind"], age: number) => freshness({ ...asRoom(panel("Flur", value(age * min))), kind }, now);
    expect([20, 74, 75].map((m) => state("display", m))).toEqual(["fresh", "fresh", "stale"]);
    expect([19, 20].map((m) => state("sparrow", m))).toEqual(["fresh", "stale"]);
    // Zusammengefasst wird weiter nur über 20 Minuten
    const row = (age: number, temperature: number | null, humidity: number | null) => ({ measured_at: new Date(now - age * min).toISOString(), temperature, humidity, pressure: null });
    expect(mergeLatest([row(0, 21, null), row(20, null, 48)])?.humidity).toBe(48);
    expect(mergeLatest([row(0, 21, null), row(21, null, 48)])?.humidity).toBeNull();
  });
  it("stündliche Werte in der Nacht reißen den Verlauf nicht auseinander", () => {
    const rows = [0, 1, 2].map((h) => ({ measured_at: new Date(now + h * 3600_000).toISOString(), temperature: 20, humidity: 50, pressure: null }));
    const lines = (kind: Room["kind"]) => { const s = series(rows, "temperature", "24h", kind); return segments(s.points, s.maxGap).length; };
    expect(lines("display")).toBe(1);
    expect(lines("sparrow")).toBe(3);
  });
  it("Probe: Werte und Verlauf vom Panel, ohne Luftdruck, aber nie als Raum", async () => {
    const { api, household, flow } = await home();
    await flow.claim(PROBE_PANEL);
    await flow.saveRoom("Flur");
    const layout = step(flow, "layout");
    expect(layout.rooms).toEqual([]);
    const [p] = await api.panels(household.id);
    expect(p.latest).toMatchObject({ temperature: expect.any(Number), humidity: expect.any(Number), pressure: null });
    const rows = await api.history(p.id, new Date(Date.now() - 3600_000).toISOString());
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.pressure === null)).toBe(true);
    expect(await api.rooms(household.id)).toEqual([]);
    await api.removeDevice(p.id);
    expect(await api.history(p.id, new Date(0).toISOString())).toEqual([]);
  });
  it("Demo: das Panel misst, ein frisch zugeordnetes noch nicht", async () => {
    vi.useFakeTimers();
    const { demoApi } = await import("../api.demo");
    const get = async <T,>(job: Promise<T>) => { await vi.advanceTimersByTimeAsync(400); return job; };
    await get(demoApi.claimPanel("h1", PROBE_PANEL, "Küche"));
    const panels = await get(demoApi.panels("h1"));
    expect(measuringPanels(panels).map((p) => p.name)).toEqual(["Flur"]);
    expect((await get(demoApi.history("p1", new Date(Date.now() - 3600_000).toISOString()))).length).toBeGreaterThan(0);
    expect((await get(demoApi.rooms("h1"))).some((r) => r.id === "p1")).toBe(false);
    vi.useRealTimers();
  });
});

describe("Entfernen sperren", () => {
  it("gesperrt nur bei einem klaren Nein, bei Unklarheit mit Warnung", () => {
    expect(removal(true, "sparrow")).toEqual({ locked: false, note: null });
    expect(removal(null, "display")).toEqual({ locked: false, note: UNSURE_TEXT });
    expect(removal(false, "sparrow")).toEqual({ locked: true, note: LOCKED_TEXT.sparrow });
    expect(removal(false, "display").note).toMatch(/^Dieses Panel/);
  });
  it("Demo: das alte Panel bleibt, auch wenn jemand es am Knopf vorbei versucht", async () => {
    vi.useFakeTimers();
    const { demoApi } = await import("../api.demo");
    const get = async <T,>(job: Promise<T>) => { job.catch(() => {}); await vi.advanceTimersByTimeAsync(400); return job; };
    expect(await Promise.all(["p1", "r3", "r1"].map((id) => get(demoApi.canRemove(id))))).toEqual([false, null, true]);
    await expect(get(demoApi.removeDevice("p1"))).rejects.toMatchObject({ kind: "input", message: LOCKED_TEXT.display });
    expect((await get(demoApi.panels("h1"))).some((p) => p.id === "p1")).toBe(true);
    vi.useRealTimers();
  });
  it("die App liest nie den Schlüssel, nur Ja oder Nein", () => {
    const src = readFileSync(join(__dirname, "../api.supabase.ts"), "utf8");
    expect(src).not.toMatch(/secret_hash/);
    expect(src).toMatch(/\.select\("removable"\)/);
  });
});
