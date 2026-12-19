import { createElement, type ReactNode } from "react";
// @ts-expect-error Typen für react-dom fehlen, eine weitere Bibliothek nur dafür lohnt nicht
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Household } from "../api";
import { ApiError } from "../errors";
import { createProbe } from "../probe";
import { emptyText, indoorSummary, isConnectedOnly, NEW_SPARROW, seenSince, splitRooms, type Room } from "../readings";
import { JOIN_DEADLINE_MS, LATER_MS } from "./connect";
import type { Problem, SetupFlow as Flow, Start, Step, Stuck } from "./flow";
import { RadioError, type LinkStatus, type Net, type SparrowLink } from "./radio";
import { DISCARD, LATER } from "./texts";

/**
 * Die Regel: Ist ein Sparrow angemeldet, führt von jeder Seite ein Knopf weiter und einer zurück in die Übersicht.
 * Entfernt wird er nur nach Rückfrage. Die Listen unten sind vollständig getippt: Ein neuer Schritt, Fehler oder
 * Zustand fällt schon beim Typecheck auf, solange er hier fehlt.
 */
type Btn = { label: string; press: () => unknown; off: boolean };
type AlertBtn = { text: string; onPress?: () => unknown };
const ui = vi.hoisted(() => ({
  flow: null as unknown, buttons: [] as { label: string; press: () => unknown; off: boolean }[],
  alerts: [] as { title: string; text: string; buttons: { text: string; onPress?: () => unknown }[] }[],
  left: 0,
}));

const textOf = (n: ReactNode): string => {
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(textOf).join("");
  return n && typeof n === "object" && "props" in n ? textOf((n.props as { children?: ReactNode }).children) : "";
};
vi.mock("react-native", () => {
  const box = ({ children }: { children?: ReactNode }) => createElement("div", null, children);
  return {
    View: box, Text: box, ScrollView: box, KeyboardAvoidingView: box, Image: () => null, ActivityIndicator: () => createElement("i", null, "lädt"),
    TextInput: () => createElement("input"), StatusBar: {},
    Pressable: (p: { children?: ReactNode; accessibilityLabel?: string; onPress?: () => unknown; disabled?: boolean }) => {
      if (p.onPress) ui.buttons.push({ label: p.accessibilityLabel ?? textOf(p.children), press: p.onPress, off: !!p.disabled });
      return createElement("button", null, p.children);
    },
    Platform: { OS: "ios", Version: "18", select: (o: Record<string, unknown>) => o.ios }, StyleSheet: { create: (o: unknown) => o, absoluteFill: {}, hairlineWidth: 1 },
    useWindowDimensions: () => ({ fontScale: 1, width: 400, height: 800 }), Linking: {}, AppState: {}, BackHandler: {},
    Alert: { alert: (title: string, text: string, buttons: AlertBtn[]) => { ui.alerts.push({ title, text, buttons }); } },
  };
});
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children?: ReactNode }) => createElement("main", null, children) }));
vi.mock("react-native-svg", () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock("expo-haptics", () => ({}));
vi.mock("expo-router", () => ({
  Redirect: () => null, useLocalSearchParams: () => ({}),
  useRouter: () => ({ canDismiss: () => true, dismissTo: () => { ui.left++; } }),
}));
vi.mock("@/components/hans", () => ({ Hans: () => null }));
vi.mock("@/lib/backend", () => ({ useBackend: () => ({ api: {}, radio: {}, probe: false }) }));
vi.mock("@/lib/store", () => ({ useStore: () => ({ household: null, households: [], rooms: [], refresh() {}, select() {} }) }));
vi.mock("@/lib/setup/flow", () => ({ SetupFlow: function () { return ui.flow; } }));

/** Die Seite bekommt den vorbereiteten Ablauf, hier im Test ist es der echte. */
const { SetupFlow } = await vi.importActual<typeof import("./flow")>("./flow");

const NET: Net = { ssid: "Heimnetz", signal: 82, sec: "wpa" };
const ONE = "Sparrow A3F2";
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const wait = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); };
/** Probe mit einer Wohnung, in der Warten die Uhr weiterstellt. */
async function home() {
  const probe = createProbe(wait);
  const household: Household = { id: await probe.api.createHousehold("Zuhause"), name: "Zuhause", role: "owner" };
  const open = (start: Partial<Start> = {}, radio = probe.radio) => new SetupFlow({ api: probe.api, radio, sleep: wait }, { mode: "add", household, ...start } as Start);
  const removed = vi.spyOn(probe.api, "removeDevice");
  const rooms = () => probe.api.rooms(household.id);
  return { probe, household, open, removed, rooms };
}
function scripted(status: () => Promise<LinkStatus>, more: Partial<SparrowLink> = {}) {
  const link: SparrowLink = {
    info: async () => ({ id: ONE, name: ONE, secretHash: "0".repeat(64) }), scan: async () => [NET], join: async () => true,
    status, end: vi.fn(async () => {}), close: vi.fn(), ...more,
  };
  return { link, radio: { state: async () => "on" as const, search: async () => [ONE], connect: async () => link } };
}
const admit = async (f: Flow) => { await f.search(); await f.choose(ONE); };
const join = async (f: Flow) => { await admit(f); await f.join(NET, "geheim123"); };

/** Zeichnet die echte Seite zum aktuellen Schritt. */
async function page(flow: Flow) {
  const { default: Setup } = await import("../../app/setup");
  ui.flow = flow;
  ui.buttons = [];
  ui.alerts = [];
  ui.left = 0;
  const html = renderToStaticMarkup(createElement(Setup));
  const buttons = [...ui.buttons] as Btn[];
  return { html, buttons, on: (label: string) => buttons.find((b) => b.label === label && !b.off), alerts: ui.alerts, left: () => ui.left };
}

/** Auf diesen Seiten läuft etwas, das von selbst endet. Das Kreuz gibt es trotzdem. */
const busy = (s: Step) => s.at === "check" || s.at === "search" || (s.at === "nets" && !s.nets) || (s.at === "joining" && !s.stuck) || ("busy" in s && !!s.busy);
const OUT = ["Schließen", LATER, "Zur Übersicht", "Fertig"];

async function checkExits(flow: Flow, removed: { mock: { calls: unknown[] } }) {
  const name = JSON.stringify(flow.step);
  const p = await page(flow);
  if (!busy(flow.step)) expect(p.buttons.filter((b) => !b.off && !["Schließen", "Zurück"].includes(b.label)).length, `${name}: kein Knopf weiter`).toBeGreaterThan(0);
  // Vom Passwort führt der Pfeil zur Netzliste, erst dort steht das Kreuz
  if (flow.step.at === "password") return expect(p.on("Zurück"), name).toBeDefined();
  expect(p.on("Schließen"), `${name}: kein Kreuz`).toBeDefined();
  if (flow.step.at === "problem" || (flow.step.at === "joining" && flow.step.stuck)) expect(p.on(LATER), `${name}: kein „${LATER}“`).toBeDefined();
  for (const b of p.buttons.filter((b) => OUT.includes(b.label) && !b.off)) {
    const before = p.left();
    p.alerts.length = 0;
    const done = b.press();
    // Das Kreuz darf fragen, muss dann aber „Später weitermachen“ anbieten
    if (p.alerts.length) await p.alerts[0].buttons.find((x) => x.text === LATER)!.onPress!();
    await done;
    expect(p.left(), `${name}: „${b.label}“ führt nicht in die Übersicht`).toBe(before + 1);
  }
  expect(removed.mock.calls, name).toEqual([]);
}

const ROOM: Room = { id: ONE, kind: "sparrow", name: NEW_SPARROW, outdoor: false, pairedAt: new Date().toISOString(), latest: null } as Room;
const PROBLEMS: Record<Problem, true> = { bt_off: true, bt_denied: true, not_found: true, lost: true, update: true, foreign: true, taken: true, full: true, limited: true, not_ready: true, server: true };
const STUCK: Record<Stuck, true> = { wifi_failed: true, no_internet: true, server_unreachable: true, unknown: true };
const STATUS: Record<LinkStatus, true> = { waiting: true, connecting: true, wrong_password: true, network_not_found: true, wifi_failed: true, checking: true, online: true, no_internet: true, server_unreachable: true, unknown: true };
const keys = <K extends string>(o: Record<K, true>) => Object.keys(o) as K[];
const STEPS: Record<Step["at"], Step[]> = {
  check: [{ at: "check" }],
  home: [], // davor ist noch nichts angemeldet
  resume: [{ at: "resume" }, { at: "resume", busy: true }],
  guide: [{ at: "guide" }],
  search: (["search", "connect", "restart"] as const).map((what) => ({ at: "search", what })),
  choose: [{ at: "choose", names: [ONE] }],
  known: [{ at: "known", room: ROOM }],
  problem: keys(PROBLEMS).map((kind) => ({ at: "problem", kind })),
  nets: [{ at: "nets", nets: null }, { at: "nets", nets: [] }, { at: "nets", nets: [NET], error: "x" }],
  password: [{ at: "password", net: NET, saved: "geheim123" }, { at: "password", net: { ...NET, sec: "open" }, saved: "x" }],
  joining: [{ at: "joining", ssid: null, phase: "connecting" }, ...keys(STUCK).flatMap((stuck): Step[] => [{ at: "joining", ssid: null, phase: "checking", stuck }, { at: "joining", ssid: null, phase: "checking", stuck, gaveUp: true }])],
  room: [{ at: "room", name: "Küche", outdoor: false }, { at: "room", name: "Küche", outdoor: false, error: "x" }, { at: "room", name: "Küche", outdoor: false, busy: true }],
  waiting: [{ at: "waiting", name: "Küche", slow: false }, { at: "waiting", name: "Küche", slow: true }],
  connected: [{ at: "connected", name: "Küche" }],
  done: [{ at: "done", name: "Küche", room: null, needsOutdoor: false }],
};

describe("Niemand sitzt fest", () => {
  it.each(Object.values(STEPS).flat().map((s) => [JSON.stringify(s), s] as const))("%s", async (_, step) => {
    const w = await home();
    const flow = w.open();
    await admit(flow);
    expect(flow.unfinished).toBe(ONE);
    flow.step = step;
    await checkExits(flow, w.removed);
    expect(splitRooms(await w.rooms()).unfinished).toHaveLength(1);
  });

  it.each(keys(STATUS))("meldet er immer nur %s, endet das Warten auf einer Seite mit Auswegen", async (status) => {
    const w = await home();
    const { radio } = scripted(async () => status);
    const flow = w.open({}, radio);
    await admit(flow);
    const begun = Date.now();
    if (flow.step.at === "nets") await flow.join(NET, "geheim123");
    expect(Date.now() - begun).toBeLessThan(JOIN_DEADLINE_MS + 2000);
    expect(busy(flow.step)).toBe(false);
    await checkExits(flow, w.removed);
  });

  it("jeder Abriss beim Verbinden führt auf eine Seite mit Auswegen", async () => {
    for (const at of ["scan", "join", "status"] as const) {
      const w = await home();
      let asked = 0; // beim Verbinden fragt die App einmal, erst danach reißt es ab
      const { radio } = scripted(async () => { if (at === "status" && asked++) throw new RadioError("lost"); return "waiting"; },
        at === "status" ? {} : { [at]: async () => { throw new RadioError("lost"); } });
      const flow = w.open({}, radio);
      await admit(flow);
      if (at !== "scan") await flow.join(NET, "geheim123");
      expect(flow.step).toMatchObject({ at: "problem", kind: "lost" });
      await checkExits(flow, w.removed);
      expect(splitRooms(await w.rooms()).unfinished).toHaveLength(1);
    }
  });
});

describe("Unbekannter Zustand", () => {
  it.each(["unknown", "checking"] as const)("%s bis zum Ende: kein Wort gegen das WLAN, keine Netzliste, kein done", async (status) => {
    const w = await home();
    const { radio, link } = scripted(async () => status);
    const flow = w.open({}, radio);
    await admit(flow); // meldet es schon beim Verbinden: nicht wieder nach dem WLAN fragen
    expect(flow.step).toMatchObject({ at: "joining", stuck: "unknown", gaveUp: true });
    const p = await page(flow);
    expect(p.html).toContain("Das dauert länger als gedacht");
    expect(p.html).not.toMatch(/WLAN antwortet nicht/);
    await p.on(LATER)!.press();
    expect(link.end).not.toHaveBeenCalled();
    expect(p.left()).toBe(1);
  });
  it("danach online: geht normal weiter", async () => {
    const w = await home();
    const states: LinkStatus[] = ["waiting", "unknown", "unknown", "online"];
    const flow = w.open({}, scripted(async () => states.shift() ?? "online").radio);
    await join(flow);
    expect(flow.step.at).toBe("room");
  });
});

describe("Später weitermachen", () => {
  const stuckAt = async (status: LinkStatus, more: Partial<SparrowLink> = {}) => {
    const w = await home();
    const { radio, link } = scripted(async () => status, more);
    const flow = w.open({}, radio);
    await join(flow);
    return { ...w, flow, link };
  };
  it.each(["no_internet", "server_unreachable"] as const)("%s: auf der Seite und hinter dem Kreuz schickt es done", async (status) => {
    for (const way of [LATER, "Schließen"]) {
      const { flow, link, removed } = await stuckAt(status);
      const p = await page(flow);
      await p.on(way)!.press();
      if (way === "Schließen") await p.alerts[0].buttons.find((b) => b.text === LATER)!.onPress!();
      expect(link.end).toHaveBeenCalledExactlyOnceWith("done");
      expect(p.left()).toBe(1);
      expect(removed).not.toHaveBeenCalled();
    }
  });
  it("auch schon vor Fristende", async () => {
    const w = await home();
    const { radio, link } = scripted(async () => "server_unreachable");
    const flow = w.open({}, radio);
    let quit: Promise<void> | undefined;
    flow.subscribe(() => { if (flow.step.at === "joining" && flow.step.stuck && !quit) quit = flow.later(); });
    await join(flow);
    await quit;
    expect(flow.step).not.toHaveProperty("gaveUp");
    expect(link.end).toHaveBeenCalledExactlyOnceWith("done");
  });
  it("scheitert done oder antwortet er nie, schließt es trotzdem", async () => {
    for (const end of [async () => { throw new RadioError("lost"); }, () => new Promise<void>(() => {})]) {
      const { flow, link } = await stuckAt("server_unreachable", { end });
      const begun = Date.now();
      await flow.later();
      expect(Date.now() - begun).toBeLessThanOrEqual(LATER_MS);
      expect(link.close).toHaveBeenCalled();
    }
  });
  it("sonst ohne done", async () => {
    const { flow, link } = await stuckAt("wifi_failed");
    await flow.later();
    expect(link.end).not.toHaveBeenCalled();
    expect(link.close).toHaveBeenCalled();
  });
});

describe("Doch nicht hinzufügen", () => {
  it("fragt erst nach, schickt kein done und entfernt nur auf Ja", async () => {
    const w = await home();
    const { radio, link } = scripted(async () => "server_unreachable");
    const flow = w.open({}, radio);
    await join(flow);
    const p = await page(flow);
    const ask = () => { p.on("Schließen")!.press(); p.alerts.pop()!.buttons.find((b) => b.text === DISCARD)!.onPress!(); return p.alerts.pop()!; };
    const no = ask();
    expect(no.title).toBe(`${DISCARD}?`);
    no.buttons.find((b) => b.text === "Abbrechen")!.onPress!();
    expect(w.removed).not.toHaveBeenCalled();
    ask().buttons.find((b) => b.text === "Entfernen")!.onPress!();
    await wait(1000);
    expect(w.removed).toHaveBeenCalledExactlyOnceWith(ONE);
    expect(link.end).not.toHaveBeenCalled();
    expect(await w.rooms()).toEqual([]);
    expect(p.left()).toBe(1);
  });
  it("fragt auch auf der Seite zum Fortsetzen", async () => {
    const w = await home();
    await admit(w.open());
    const [room] = await w.rooms();
    const p = await page(w.open({ mode: "resume", room }));
    p.on(DISCARD)!.press();
    expect(p.alerts).toHaveLength(1);
    expect(w.removed).not.toHaveBeenCalled();
  });
  it("schlägt das Entfernen fehl, sagt die App es, und er bleibt als angefangen stehen", async () => {
    const w = await home();
    const flow = w.open();
    await admit(flow);
    w.probe.setFault("offline");
    const p = await page(flow);
    p.on("Schließen")!.press();
    p.alerts.pop()!.buttons.find((b) => b.text === DISCARD)!.onPress!();
    p.alerts.pop()!.buttons.find((b) => b.text === "Entfernen")!.onPress!();
    await wait(1000);
    expect(p.alerts[0].title).toBe("Das hat nicht geklappt");
    p.alerts[0].buttons[0].onPress!();
    expect(p.left()).toBe(1);
    expect(splitRooms(await w.rooms()).unfinished).toHaveLength(1);
  });
});

describe("Unterbrochen", () => {
  it("Antwort aufs Anmelden verloren: Ausweg ist da, er steht in der Übersicht, der nächste Versuch meldet nicht doppelt an", async () => {
    const w = await home();
    const real = w.probe.api.registerSparrow;
    const reg = vi.spyOn(w.probe.api, "registerSparrow").mockImplementationOnce(async (...a) => { await real(...a); throw new ApiError("offline", "Keine Verbindung."); });
    const flow = w.open();
    await admit(flow);
    expect(flow.step).toMatchObject({ at: "problem", kind: "server" });
    await checkExits(flow, w.removed);
    expect(splitRooms(await w.rooms()).unfinished).toHaveLength(1);
    await flow.again();
    expect(flow.step.at).toBe("nets");
    expect(reg).toHaveBeenCalledTimes(1);
  });
  it("klare Absage beim Anmelden: kein „Später weitermachen“", async () => {
    const w = await home();
    vi.spyOn(w.probe.api, "registerSparrow").mockRejectedValueOnce(new ApiError("forbidden", "Nein"));
    const flow = w.open();
    await admit(flow);
    expect((await page(flow)).on(LATER)).toBeUndefined();
  });
  it("App beim Verbinden beendet: Der Sparrow steht als angefangen da, und es geht weiter", async () => {
    const w = await home();
    const flow = w.open();
    await admit(flow); // ab hier läuft nichts mehr, auch kein stop()
    const [room] = splitRooms(await w.rooms()).unfinished;
    const again = w.open({ mode: "resume", room });
    expect(again.step.at).toBe("resume");
    await again.resume();
    expect(again.step.at).toBe("guide");
    await join(again);
    expect(again.step.at).toBe("room");
  });
});

describe("Fortsetzen, wenn er sich schon gemeldet hat", () => {
  it("gemeldet, kein Messwert, kein Raum: direkt zum Raum, danach „verbunden“ statt endlosem Warten", async () => {
    const w = await home();
    w.probe.setFault("server_unreachable");
    const flow = w.open();
    await join(flow);
    expect(flow.step).toMatchObject({ stuck: "server_unreachable" });
    await flow.later();
    await wait(20_000);
    const [room] = splitRooms(await w.rooms()).unfinished;
    expect(room.latest).toBeNull();
    expect(room.seenAt).toBeTruthy();
    const again = w.open({ mode: "resume", room });
    expect(again.step.at).toBe("room");
    expect(again.discardable).toBe(true);
    await again.saveRoom("Küche", false);
    expect(again.step).toEqual({ at: "connected", name: "Küche" });
    await checkExits(again, w.removed);
  });
  it("auch direkt nach dem Einrichten: kurze Geduld, dann „verbunden“, auch wenn die letzte Meldung schon her ist", async () => {
    for (const age of [0, 3600_000]) {
      const w = await home();
      const flow = w.open({}, scripted(async () => "online").radio);
      await join(flow);
      const [room] = await w.rooms();
      const asked = vi.spyOn(w.probe.api, "rooms").mockResolvedValue([{ ...room, latest: null, seenAt: new Date(Date.now() - age).toISOString() }]);
      const begun = Date.now();
      await flow.saveRoom("Küche", false);
      expect(flow.step).toEqual({ at: "connected", name: "Küche" });
      expect(asked).toHaveBeenCalledTimes(3);
      expect(Date.now() - begun).toBeLessThan(15_000);
    }
  });
  it("kommt der Wert kurz nach der ersten Meldung, zählt der Wert", async () => {
    const w = await home();
    const flow = w.open({}, scripted(async () => "online").radio);
    await join(flow);
    const [room] = await w.rooms();
    const seen = { ...room, latest: null, seenAt: new Date().toISOString() };
    const latest = { at: new Date().toISOString(), temperature: 21, humidity: 48, pressure: 1013 } as Room["latest"];
    vi.spyOn(w.probe.api, "rooms").mockResolvedValueOnce([seen]).mockResolvedValue([{ ...seen, latest }]);
    await flow.saveRoom("Küche", false);
    expect(flow.step.at).toBe("done");
  });
  it("meldet er sich erst, während die Übersicht offen ist, merkt es „Weiter einrichten“", async () => {
    const w = await home();
    w.probe.setFault("no_values");
    const flow = w.open();
    await join(flow);
    const [old] = splitRooms(await w.rooms()).unfinished;
    const again = w.open({ mode: "resume", room: { ...old, seenAt: null, latest: null } });
    await wait(20_000);
    await again.resume();
    expect(again.step.at).toBe("room");
  });
  it("eine Meldung von vor der Anmeldung zählt nicht", () => {
    expect(seenSince("2026-12-01T10:00:00+00:00", "2026-12-16T10:00:00+00:00")).toBeNull();
    expect(seenSince("2026-12-16T10:00:01.5+00:00", "2026-12-16T11:00:01+01:00")).toBeTruthy();
    expect(seenSince(null, "2026-12-16T10:00:00+00:00")).toBeNull();
    expect(seenSince("2026-12-16T10:00:00+00:00", null)).toBeNull();
  });
  it("„verbunden“ heißt nur, wer sich gerade noch meldet und nie gemessen hat", () => {
    const now = Date.now();
    const at = (min: number) => ({ ...ROOM, seenAt: new Date(now - min * 60_000).toISOString() });
    expect(isConnectedOnly(at(2), now)).toBe(true);
    expect(isConnectedOnly(at(24 * 60), now)).toBe(false);
    expect(isConnectedOnly(ROOM, now)).toBe(false);
  });
  it("die Übersicht erklärt einen benannten Raum ohne Wert", () => {
    const now = Date.now();
    const room = (min: number | null): Room => ({ ...ROOM, name: "Küche", pairedAt: new Date(now - 48 * 3600_000).toISOString(), seenAt: min === null ? null : new Date(now - min * 60_000).toISOString() });
    expect(emptyText(room(2), now)).toBe("verbunden, misst noch nichts");
    expect(emptyText(room(180), now)).toMatch(/^noch keine Werte, zuletzt gemeldet /);
    expect(emptyText(room(null), now)).toBe("noch keine Werte");
    expect(indoorSummary([room(2)], now).text).toBe("Verbunden, aber noch ohne Werte.");
  });
});
