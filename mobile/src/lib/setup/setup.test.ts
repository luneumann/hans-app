import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Household } from "../api";
import { ApiError } from "../errors";
import { createProbe, FAULTS, PROBE_LOGIN, PROBE_TOKEN, type Fault } from "../probe";
import { NEW_SPARROW, splitRooms } from "../readings";
import { JOIN_DEADLINE_MS, SetupFlow, type Start, type Step } from "./flow";
import { parseInfo, parseStatus, RadioError, type Net, type SparrowLink, type SparrowStatus } from "./radio";
import { accepted, applyConfig, setConfig } from "./wifiConfig";

const HOME: Net = { ssid: "Heimnetz", signal: 82, sec: "wpa" };
const ONE = "Sparrow A3F2";
const TWO = "Sparrow 7C1E";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

/** Probe, in der Warten die Uhr weiterstellt. */
function world() {
  const wait = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); };
  const probe = createProbe(wait);
  const open = (start: Start, radio = probe.radio) => new SetupFlow({ api: probe.api, radio, sleep: wait }, start);
  return { probe, open, wait };
}
async function withHome() {
  const w = world();
  const id = await w.probe.api.createHousehold("Zuhause");
  const household: Household = { id, name: "Zuhause", role: "owner" };
  return { ...w, household, flow: w.open({ mode: "add", household }) };
}
const find = async (f: SetupFlow, name = ONE) => {
  await f.search();
  await f.choose(name);
};
const through = async (f: SetupFlow, name = ONE) => {
  await find(f, name);
  await f.join(HOME, "geheim123");
};
/** Sparrow, der auf Nachfrage diese Zustände meldet, den letzten immer wieder. */
function scripted(states: SparrowStatus[], more: Partial<SparrowLink> = {}) {
  const link: SparrowLink = {
    info: async () => ({ id: ONE, name: ONE, secretHash: "0".repeat(64) }),
    scan: async () => [HOME],
    join: async () => true,
    status: async () => (states.length > 1 ? states.shift()! : states[0]),
    end: vi.fn(async () => {}),
    close: vi.fn(),
    ...more,
  };
  return { link, radio: { state: async () => "on" as const, search: async () => [ONE], connect: vi.fn(async () => link) } };
}

describe("Sparrow-Protokoll", () => {
  const info = { v: 1, id: "u", name: ONE, secret_sha256: "ab", firmware: "1.0.0" };
  it("liest hans-info", () => {
    expect(parseInfo(JSON.stringify(info))).toEqual({ id: "u", name: ONE, secretHash: "ab" });
    expect(() => parseInfo(JSON.stringify({ ...info, v: 2 }))).toThrow("update");
    for (const bad of ["", "kaputt", "null", JSON.stringify({ v: 1 })]) expect(() => parseInfo(bad)).toThrow("lost");
  });
  it("liest hans-status, Unbekanntes bleibt unbekannt", () => {
    expect(parseStatus('{"state":"no_internet"}')).toBe("no_internet");
    expect(parseStatus('{"state":"neu"}')).toBe("unknown");
  });
  it("kennt alle Zustände der Firmware", () => {
    const src = readFileSync(join(__dirname, "../../../../firmware/sparrow/lib/core/core.cpp"), "utf8");
    const names = [...src.match(/phaseName\(Phase p\) \{\s*static const char\* const names\[\] = \{([^}]+)\}/)![1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
    expect(names).toHaveLength(9);
    for (const n of names) expect(parseStatus(JSON.stringify({ state: n }))).toBe(n);
  });
  it("verpackt WLAN-Daten wie wifi_config.proto", () => {
    expect([...setConfig("ab", "ü1")]).toEqual([0x08, 2, 0x62, 9, 0x0a, 2, 97, 98, 0x12, 3, 0xc3, 0xbc, 49]);
    expect([...setConfig("ab", "")]).toEqual([0x08, 2, 0x62, 4, 0x0a, 2, 97, 98]);
    expect([...applyConfig()]).toEqual([0x08, 4, 0x72, 0]);
    expect(accepted(Uint8Array.of(8, 3, 0x6a, 0), "set")).toBe(true);
    expect(accepted(Uint8Array.of(8, 5, 0x7a, 0), "apply")).toBe(true);
    expect(accepted(Uint8Array.of(8, 5, 0x7a, 2, 8, 3), "apply")).toBe(false);
    expect(accepted(Uint8Array.of(8, 5, 0x7a, 0), "set")).toBe(false);
    expect(accepted(new Uint8Array(), "set")).toBe(false);
  });
});

describe("Ablauf", () => {
  it("führt vom Namen der Wohnung bis zum ersten Wert", async () => {
    const { probe, open } = world();
    const f = open({ mode: "add", household: null });
    await f.check();
    expect(f.step.at).toBe("home");
    await f.nameHome("Zuhause");
    expect(f.step.at).toBe("guide");
    await f.search();
    // auch bei mehreren entscheidet der Mensch nach dem Namen
    expect(f.step).toEqual({ at: "choose", names: [TWO, ONE] });
    expect(await probe.api.rooms(f.household!.id)).toEqual([]);
    await f.choose(ONE);
    // doppelte Namen nur einmal, stärkstes zuerst
    expect((f.step as { nets: Net[] }).nets.map((n) => n.ssid)).toEqual(["Heimnetz", "Gäste", "Firmennetz", "Nachbarn"]);
    f.pick(HOME);
    expect(f.step.at).toBe("password");
    await f.join(HOME, "geheim123");
    expect(f.step.at).toBe("room");
    await f.saveRoom("Küche", false);
    expect(f.step).toMatchObject({ at: "done", name: "Küche", needsOutdoor: true });
    expect(f.leaving).toBe("free");
    // noch einer, für draußen
    f.another();
    expect(f.step.at).toBe("guide");
    await through(f, TWO);
    await f.saveRoom("Balkon", true);
    expect(f.step).toMatchObject({ at: "done", needsOutdoor: false });
    expect((await probe.api.rooms(f.household!.id)).map((r) => [r.name, r.outdoor])).toEqual([["Küche", false], ["Balkon", true]]);
    // neue Sparrows der Reihe nach: normaler, dann niedriger Akku
    expect((await probe.api.rooms(f.household!.id)).map((r) => r.battery?.pct ?? null)).toEqual([94, 15]);
  });

  it("meldet an, bevor das WLAN drankommt, und beendet erst wenn er online ist", async () => {
    const { probe, household, open } = await withHome();
    const log: string[] = [];
    const real = probe.api.registerSparrow;
    vi.spyOn(probe.api, "registerSparrow").mockImplementation((...a) => { log.push("anmelden"); return real(...a); });
    const { radio } = scripted(["waiting", "connecting", "checking", "online"], {
      join: async () => { log.push("wlan"); return true; },
      end: async (how) => { log.push(how); },
    });
    const f = open({ mode: "add", household }, radio);
    await through(f);
    expect(log).toEqual(["anmelden", "wlan", "done"]);
    expect(f.step.at).toBe("room");
  });

  it.each(["bt_off", "bt_denied", "not_found"] as Fault[])("%s: zeigt, was hilft, und macht weiter", async (fault) => {
    const { probe, flow } = await withHome();
    probe.setFault(fault);
    await flow.search();
    expect(flow.step).toEqual({ at: "problem", kind: fault });
    expect(flow.leaving).toBe("free");
    await flow.again();
    expect(flow.step.at).toBe("choose");
  });

  it("neuerer Sparrow: bittet um ein Update", async () => {
    const { probe, household, flow } = await withHome();
    probe.setFault("update");
    await find(flow);
    expect(flow.step).toEqual({ at: "problem", kind: "update" });
    expect(await probe.api.rooms(household.id)).toEqual([]);
  });

  it("kein WLAN in der Nähe: leere Liste, dann neu suchen", async () => {
    const { probe, flow } = await withHome();
    probe.setFault("no_nets");
    await find(flow);
    expect(flow.step).toEqual({ at: "nets", nets: [] });
    await flow.scan();
    expect((flow.step as { nets: Net[] }).nets).toHaveLength(4);
  });

  it("reißt die Verbindung ab, geht es nach neuer Suche weiter, ohne neu anzumelden", async () => {
    const { probe, flow } = await withHome();
    const register = vi.spyOn(probe.api, "registerSparrow");
    await find(flow);
    probe.setFault("lost");
    await flow.join(HOME, "geheim123");
    expect(flow.step).toEqual({ at: "problem", kind: "lost" });
    expect(flow.leaving).toBe("unfinished");
    await flow.again();
    await flow.choose(ONE);
    expect(flow.step.at).toBe("nets");
    expect(register).toHaveBeenCalledTimes(1);
  });

  it("war er nach dem Abriss schon online, entfällt das WLAN", async () => {
    const { household, open } = await withHome();
    const { radio, link } = scripted(["online"]);
    const f = open({ mode: "add", household }, radio);
    await find(f);
    expect(f.step.at).toBe("room");
    expect(link.end).toHaveBeenCalledWith("done");
  });

  it("wartet geduldig auf einen späten ersten Wert", async () => {
    const { probe, flow } = await withHome();
    await find(flow);
    probe.setFault("slow");
    await flow.join(HOME, "geheim123");
    const seen: boolean[] = [];
    flow.subscribe(() => { if (flow.step.at === "waiting") seen.push(flow.step.slow); });
    await flow.saveRoom("Bad", false);
    expect(seen).toEqual([false, true]);
    expect(flow.step.at).toBe("done");
  });

  it("offener Gastzugang braucht kein Passwort, Firmennetze gehen nicht", async () => {
    const { flow } = await withHome();
    await find(flow);
    flow.pick({ ssid: "Firma", signal: 50, sec: "unsupported" });
    expect(flow.step.at).toBe("nets");
    flow.pick({ ssid: "Gäste", signal: 50, sec: "open" });
    expect(flow.step.at).toBe("joining");
  });
});

describe("Anmelden", () => {
  it.each([["taken", {}], ["full", {}], ["limited", { minutes: 12 }]] as [Fault, object][])("%s: sagt warum und legt nichts an", async (fault, more) => {
    const { probe, household, flow } = await withHome();
    probe.setFault(fault);
    await find(flow);
    expect(flow.step).toMatchObject({ at: "problem", kind: fault, ...more });
    expect(flow.leaving).toBe("free");
    expect(await probe.api.rooms(household.id)).toEqual([]);
    await find(flow);
    expect(flow.step.at).toBe("nets");
  });

  it.each([["forbidden", "Das darf nur, wem der Haushalt gehört."], ["input", "Angaben des Sparrows sind ungültig"], ["offline", "Keine Verbindung."]] as const)("Fehler %s kommt als Satz an, der nächste Versuch nimmt denselben Sparrow", async (kind, text) => {
    const { probe, flow } = await withHome();
    vi.spyOn(probe.api, "registerSparrow").mockRejectedValueOnce(new ApiError(kind, text));
    await find(flow);
    expect(flow.step).toEqual({ at: "problem", kind: "server", text });
    await flow.again();
    expect(flow.step.at).toBe("nets");
  });

  it("geht es noch nicht, sagt die App das vorab und legt keine Wohnung an", async () => {
    const { probe, open } = world();
    const f = open({ mode: "add", household: null });
    probe.setFault("not_ready");
    await f.check();
    expect(f.step).toEqual({ at: "problem", kind: "not_ready" });
    expect(await probe.api.households("probe")).toEqual([]);
    await f.again();
    expect(f.step.at).toBe("home");
  });

  it("fehlt die Funktion erst beim Anmelden, gilt dasselbe", async () => {
    const { probe, household, flow } = await withHome();
    vi.spyOn(probe.api, "registerSparrow").mockRejectedValueOnce({ code: "PGRST202", message: "Could not find the function" });
    await find(flow);
    expect(flow.step).toEqual({ at: "problem", kind: "not_ready" });
    expect(await probe.api.rooms(household.id)).toEqual([]);
    expect(flow.leaving).toBe("free");
  });

  it("ohne Internet bleibt es beim Vorab-Check und klappt danach", async () => {
    const { probe, flow } = await withHome();
    probe.setFault("offline");
    await flow.check();
    expect(flow.step).toMatchObject({ at: "problem", kind: "server", text: expect.stringMatching(/Keine Verbindung/) });
    await flow.again();
    expect(flow.step.at).toBe("guide");
  });
});

describe("Verbinden", () => {
  it.each([["password", "password", /Passwort/], ["wifi_gone", "nets", /nicht zu finden/]] as [Fault, string, RegExp][])("%s: erklärt es und klappt danach", async (fault, at, text) => {
    const { probe, flow } = await withHome();
    await find(flow);
    probe.setFault(fault);
    await flow.join(HOME, "geheim123");
    expect(flow.step).toMatchObject({ at, error: expect.stringMatching(text) });
    await flow.join(HOME, "geheim123");
    expect(flow.step.at).toBe("room");
  });

  it.each(["wifi_failed", "no_internet", "server_unreachable"] as const)("%s: mit einem anderen WLAN geht es nach dem Neustart weiter", async (state) => {
    const { probe, flow } = await withHome();
    const register = vi.spyOn(probe.api, "registerSparrow");
    await find(flow);
    probe.setFault(state);
    const stuck = new Promise<Step>((r) => flow.subscribe(() => { if (flow.step.at === "joining" && flow.step.stuck) r(flow.step); }));
    const joining = flow.join(HOME, "geheim123");
    expect(await stuck).toMatchObject({ stuck: state });
    await flow.otherWifi();
    await joining;
    expect(flow.step.at).toBe("nets");
    await flow.join(HOME, "geheim123");
    expect(flow.step.at).toBe("room");
    expect(register).toHaveBeenCalledTimes(1);
  });

  it.each(["no_internet", "server_unreachable"] as const)("%s: erholt er sich von selbst, geht es weiter", async (state) => {
    const { household, open } = await withHome();
    const { radio } = scripted(["waiting", state, state, "checking", "online"]);
    const f = open({ mode: "add", household }, radio);
    await through(f);
    expect(f.step.at).toBe("room");
  });

  it("antwortet er nie mit einem Ergebnis, bleibt niemand hängen", async () => {
    const { household, open } = await withHome();
    const { radio } = scripted(["waiting"]);
    const f = open({ mode: "add", household }, radio);
    await find(f);
    const stuck = new Promise<void>((r) => f.subscribe(() => { if (f.step.at === "joining" && f.step.stuck === "wifi_failed") r(); }));
    const joining = f.join(HOME, "geheim123");
    await stuck;
    f.stop();
    await joining;
  });

  it("nimmt er keine WLAN-Daten an, bietet die App den Neustart an", async () => {
    const { household, open } = await withHome();
    const { radio } = scripted(["waiting"], { join: async () => false });
    const f = open({ mode: "add", household }, radio);
    await through(f);
    expect(f.step).toMatchObject({ at: "joining", stuck: "wifi_failed" });
  });

  it("anderes WLAN: erst again, dann neu verbinden, WLAN neu übergeben und erst danach hans-status", async () => {
    const { household, open } = await withHome();
    const log: string[] = [];
    // Vor dem WLAN wartet er, im ersten WLAN fehlt Internet, nach dem Neustart wartet er wieder, im zweiten ist er online
    let phase: SparrowStatus = "waiting";
    const { radio, link } = scripted([], {
      join: async () => { log.push("join"); phase = phase === "waiting" && log.includes("end:again") ? "online" : "no_internet"; return true; },
      status: async () => { log.push("status"); return phase; },
      end: vi.fn(async (how: string) => { log.push(`end:${how}`); if (how === "again") phase = "waiting"; }),
      close: vi.fn(() => { log.push("close"); }),
    });
    radio.connect.mockImplementation(async () => { log.push("connect"); return link; });
    const f = open({ mode: "add", household }, radio);
    await find(f);
    const stuck = new Promise<void>((r) => f.subscribe(() => { if (f.step.at === "joining" && f.step.stuck === "no_internet") r(); }));
    const joining = f.join(HOME, "geheim123");
    await stuck;
    log.length = 0;
    await f.otherWifi();
    await joining;
    expect(f.step.at).toBe("nets");
    await f.join(HOME, "geheim123");
    expect(log.slice(0, 3)).toEqual(["end:again", "close", "connect"]);
    expect(log.slice(-4)).toEqual(["join", "status", "end:done", "close"]);
  });

  it("kommt er nach dem Neustart nicht wieder, heißt es abgerissen", async () => {
    const { household, open } = await withHome();
    const { radio, link } = scripted(["waiting"], { join: async () => false });
    const f = open({ mode: "add", household }, radio);
    await through(f);
    radio.connect.mockRejectedValue(new RadioError("lost"));
    await f.otherWifi();
    expect(link.end).toHaveBeenCalledWith("again");
    expect(radio.connect).toHaveBeenCalledTimes(4);
    expect(f.step).toEqual({ at: "problem", kind: "lost" });
  });
});

describe("Frist nach der WLAN-Übergabe", () => {
  /** Sparrow, dessen Antworten auf hans-status so lange dauern und das melden, mit Zählung der Anfragen. */
  async function timed(states: SparrowStatus[], replyMs = 0) {
    const w = await withHome();
    let asked = 0;
    const { radio } = scripted([], {
      status: async () => { asked++; if (replyMs) await w.wait(replyMs); return states.length > 1 ? states.shift()! : states[0]; },
    });
    const f = w.open({ mode: "add", household: w.household }, radio);
    return { ...w, f, radio, asked: () => asked };
  }

  it("ohne Endzustand: nach 75 s nach der Uhr Schluss, danach keine Anfrage mehr", async () => {
    const { f, asked, wait } = await timed(["waiting", "connecting"]);
    await find(f);
    const begun = Date.now();
    await f.join(HOME, "geheim123");
    expect(Date.now() - begun).toBeGreaterThanOrEqual(JOIN_DEADLINE_MS);
    expect(Date.now() - begun).toBeLessThan(JOIN_DEADLINE_MS + 1000);
    expect(f.step).toMatchObject({ at: "joining", stuck: "wifi_failed", gaveUp: true });
    const n = asked();
    await wait(30_000);
    expect(asked()).toBe(n);
  });

  it("Anfragezeit zählt mit", async () => {
    const { f, asked } = await timed(["waiting", "connecting"], 9000);
    await find(f);
    const before = asked(), begun = Date.now();
    await f.join(HOME, "geheim123");
    expect(Date.now() - begun).toBeLessThan(JOIN_DEADLINE_MS + 9000 + 1000);
    expect(asked() - before).toBeLessThanOrEqual(8); // je Runde 1 s warten und 9 s Antwort
    expect(f.step).toMatchObject({ stuck: "wifi_failed", gaveUp: true });
  });

  it("wifi_failed ist ein Endzustand: sofort Schluss mit Fragen", async () => {
    const { f, asked, wait } = await timed(["waiting", "connecting", "wifi_failed"]);
    await find(f);
    await f.join(HOME, "geheim123");
    expect(f.step).toMatchObject({ at: "joining", stuck: "wifi_failed" });
    expect(f.step).not.toHaveProperty("gaveUp");
    const n = asked();
    await wait(30_000);
    expect(asked()).toBe(n);
  });

  it.each(["no_internet", "server_unreachable"] as const)("%s: fragt bis zum Fristende weiter, dann Schluss", async (state) => {
    const { f, asked } = await timed(["waiting", "checking", state]);
    await find(f);
    const before = asked(), begun = Date.now();
    await f.join(HOME, "geheim123");
    expect(Date.now() - begun).toBeGreaterThanOrEqual(JOIN_DEADLINE_MS);
    expect(asked() - before).toBeGreaterThan(60); // im Sekundentakt
    expect(f.step).toMatchObject({ at: "joining", stuck: state, gaveUp: true });
  });

  it("kommt das Internet vor Fristende, geht es weiter", async () => {
    const states: SparrowStatus[] = ["waiting", ...Array<SparrowStatus>(60).fill("no_internet"), "online"];
    const { f } = await timed(states);
    await find(f);
    await f.join(HOME, "geheim123");
    expect(f.step.at).toBe("room");
  });

  it("ohne neue Übergabe gilt dieselbe Frist ab Beginn der Abfrage", async () => {
    const { f } = await timed(["connecting"]); // war schon dabei, sich zu verbinden: kein join
    const begun = Date.now();
    await find(f);
    expect(Date.now() - begun).toBeGreaterThanOrEqual(JOIN_DEADLINE_MS);
    expect(Date.now() - begun).toBeLessThan(JOIN_DEADLINE_MS + 5000);
    expect(f.step).toMatchObject({ at: "joining", ssid: null, stuck: "wifi_failed", gaveUp: true });
  });
});

describe("Abbrechen und weitermachen", () => {
  it("nach dem Anmelden: bleibt als angefangen stehen und lässt sich fortsetzen", async () => {
    const { probe, household, flow, open } = await withHome();
    await find(flow);
    flow.stop();
    const { ready, unfinished } = splitRooms(await probe.api.rooms(household.id));
    expect(ready).toEqual([]);
    expect(unfinished).toMatchObject([{ name: NEW_SPARROW, latest: null }]);
    const again = open({ mode: "resume", household, room: unfinished[0] });
    expect(again.step.at).toBe("resume");
    again.toGuide();
    await through(again);
    await again.saveRoom("Flur", false);
    expect(again.step.at).toBe("done");
    expect(splitRooms(await probe.api.rooms(household.id)).unfinished).toEqual([]);
  });

  it("nach dem WLAN: es fehlt nur noch der Raum, und der Verlauf ist vor dem Löschen sicher", async () => {
    const { probe, household, flow, open } = await withHome();
    await through(flow);
    flow.stop();
    await vi.advanceTimersByTimeAsync(20_000);
    const [room] = splitRooms(await probe.api.rooms(household.id)).unfinished;
    expect(room.latest).not.toBeNull();
    const again = open({ mode: "resume", household, room });
    expect(again.step.at).toBe("room");
    expect(again.discardable).toBe(false);
    await again.discard();
    // auch wenn man ihn stattdessen neu hinzufügt
    const other = open({ mode: "add", household });
    await find(other);
    expect(other.discardable).toBe(false);
    expect(await probe.api.rooms(household.id)).toHaveLength(1);
  });

  it("doch nicht hinzufügen gibt den Sparrow frei", async () => {
    const { probe, household, flow } = await withHome();
    await find(flow);
    expect(flow.discardable).toBe(true);
    await flow.discard();
    expect(await probe.api.rooms(household.id)).toEqual([]);
    expect(flow.leaving).toBe("free");
  });

  it("nach dem Schließen ändert eine späte Antwort nichts mehr", async () => {
    const { flow } = await withHome();
    const p = flow.search();
    flow.stop();
    await p;
    expect(flow.step).toMatchObject({ at: "search" });
  });
});

describe("Schon eingerichteter Sparrow", () => {
  async function ready() {
    const w = await withHome();
    await through(w.flow);
    await w.flow.saveRoom("Balkon", true);
    return { ...w, register: vi.spyOn(w.probe.api, "registerSparrow") };
  }
  it("wird nicht neu angemeldet und behält Raumnamen und draußen", async () => {
    const { probe, household, flow, register } = await ready();
    flow.another();
    await find(flow);
    expect(flow.step).toMatchObject({ at: "known", room: { name: "Balkon" } });
    expect(flow.leaving).toBe("free");
    await flow.changeWifi();
    await flow.join(HOME, "geheim123");
    expect(flow.step).toMatchObject({ at: "done", room: null });
    expect(register).not.toHaveBeenCalled();
    expect(await probe.api.rooms(household.id)).toMatchObject([{ name: "Balkon", outdoor: true }]);
  });

  it("WLAN wechseln meldet nicht neu an", async () => {
    const { probe, household, open, register } = await ready();
    const f = open({ mode: "wifi", household });
    expect(f.step.at).toBe("guide");
    await through(f);
    expect(f.step).toMatchObject({ at: "done", room: null });
    expect(f.leaving).toBe("free");
    expect(register).not.toHaveBeenCalled();
    expect(await probe.api.rooms(household.id)).toMatchObject([{ name: "Balkon", outdoor: true }]);
  });

  it("WLAN wechseln bei einem fremden Sparrow sagt das und meldet ihn nicht an", async () => {
    const { probe, household, open, register } = await ready();
    const f = open({ mode: "wifi", household });
    await find(f, TWO);
    expect(f.step).toEqual({ at: "problem", kind: "foreign" });
    expect(register).not.toHaveBeenCalled();
    expect(await probe.api.rooms(household.id)).toHaveLength(1);
  });
});

describe("Probe", () => {
  it("fängt jedes Mal leer und abgemeldet an", async () => {
    const first = createProbe(async () => {});
    await first.api.verifyCode("x", PROBE_LOGIN);
    await first.api.createHousehold("A");
    const second = createProbe(async () => {});
    expect(await second.api.households("probe")).toEqual([]);
  });

  it("nimmt nur die Probe-Einladung an", async () => {
    const { api } = createProbe(async () => {});
    expect(await api.redeemInvite("f".repeat(40))).toEqual({ status: "unknown" });
    expect(await api.redeemInvite(PROBE_TOKEN)).toMatchObject({ status: "ok" });
    const [home] = await api.households("probe");
    expect(home.role).toBe("member");
    expect((await api.rooms(home.id)).every((r) => r.latest)).toBe(true);
  });

  it("Konto löschen geht ohne Haushalt und meldet nur aus der Probe ab", async () => {
    const { api } = createProbe(async () => {});
    const seen: unknown[] = [];
    api.onUser((u) => seen.push(u));
    await api.sendCode("x");
    await api.verifyCode("x", PROBE_LOGIN);
    expect(seen.at(-1)).toBeTruthy();
    expect(await api.households("probe")).toEqual([]);
    await api.deleteAccount();
    expect(seen.at(-1)).toBeNull();
  });

  it("jeder Fehler hat einen Namen und passiert nur einmal", async () => {
    const { api, setFault, fault } = createProbe(async () => {});
    expect(Object.values(FAULTS).every(Boolean)).toBe(true);
    setFault("signup");
    await expect(api.sendCode("x")).rejects.toThrow(/neue Konten/);
    expect(fault()).toBeNull();
    await api.sendCode("x");
  });

  it("kommt an keinen Server, keine Sitzung und keinen Speicher heran", async () => {
    // Alles, was die Probe lädt (nur Typen zählen nicht), muss frei von Netz und Speicher sein
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/\bfetch\(|supabase\.|AsyncStorage\.|SecureStore\./);
      for (const m of src.matchAll(/^import (?!type )[^;]*? from "([^"]+)"/gm)) {
        expect(m[1], `${file} lädt ${m[1]}`).toMatch(/^\./);
        const base = join(dirname(file), m[1]);
        walk([".ts", ".tsx"].map((e) => base + e).find(existsSync)!);
      }
    };
    walk(join(__dirname, "../probe.ts"));
    walk(join(__dirname, "flow.ts"));
    expect(seen.size).toBeGreaterThan(4);
  });
});
