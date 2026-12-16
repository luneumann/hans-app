import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Household } from "./api";
import type { KV } from "./chunkedStore";
import { PanelFlow } from "./panel/flow";
import { createProbe, type Fault } from "./probe";
import { SetupFlow } from "./setup/flow";
import type { LinkStatus, Net } from "./setup/radio";
import { createWifiMemory, memoryKV, passwordField, WIFI, type WifiMemory } from "./wifiMemory";

const HOME: Net = { ssid: "Heimnetz", signal: 82, sec: "wpa" };
const PW = "geheim123";

function chain() {
  const map = new Map<string, string>();
  const real = memoryKV(map);
  const broken = { get: false, set: false, del: false };
  const guard = <A extends unknown[], R>(what: keyof typeof broken, f: (...a: A) => Promise<R>) => async (...a: A) => {
    if (broken[what]) throw new Error(`Schlüsselbund: ${a.join(" ")}`);
    return f(...a);
  };
  const kv: KV = { get: guard("get", real.get), set: vi.fn(guard("set", real.set)), del: guard("del", real.del) };
  return { map, broken, kv };
}

describe("Speicher", () => {
  it("jeder WLAN-Name geht, der Schlüsselname bleibt erlaubt", async () => {
    const { kv, map } = chain();
    const w = createWifiMemory(kv);
    w.as("anna");
    const names = ["Café Müller 5G", "🏡 Zuhause", "a/b:c\"d\\", "__proto__", " Heimnetz"];
    for (const [i, n] of names.entries()) await w.keep(n, `passwort${i}`);
    for (const [i, n] of names.entries()) expect(await w.find(n)).toBe(`passwort${i}`);
    expect(await w.find("Heimnetz")).toBeNull();
    expect([...map.keys()]).toEqual([WIFI]);
    expect(WIFI).toMatch(/^[\w.-]+$/); // isValidKey in expo-secure-store
  });
  it("bleibt unter der Grenze des Schlüsselbunds, das älteste Netz fällt heraus", async () => {
    const { kv, map } = chain();
    const w = createWifiMemory(kv);
    w.as("anna");
    for (let i = 0; i < 60; i++) await w.keep(`Netz 🏡 ${i}`, "ä".repeat(30) + i);
    expect(Buffer.byteLength(map.get(WIFI)!)).toBeLessThanOrEqual(2048);
    expect(await w.find("Netz 🏡 59")).toBe("ä".repeat(30) + 59);
    expect(await w.find("Netz 🏡 0")).toBeNull();
  });
  it("gehört einem Konto, ohne Anmeldung passiert nichts", async () => {
    const { kv, map } = chain();
    const w = createWifiMemory(kv);
    await w.keep("Heimnetz", PW);
    expect(map.size).toBe(0);
    w.as("anna");
    await w.keep("Heimnetz", PW);
    await w.as("ben");
    expect(map.size).toBe(0);
    w.as("anna");
    expect(await w.find("Heimnetz")).toBeNull();
  });
  it("ein Schreiben, das beim Abmelden noch lief, bleibt nicht liegen", async () => {
    const { kv, map } = chain();
    const w = createWifiMemory(kv);
    w.as("anna");
    const late = w.keep("Heimnetz", PW);
    await w.as(null);
    await late;
    expect(map.size).toBe(0);
  });
  it("scheitert das Löschen beim Abmelden, wird es vor dem nächsten Zugriff nachgeholt", async () => {
    const { kv, map, broken } = chain();
    const w = createWifiMemory(kv);
    w.as("anna");
    await w.keep("Heimnetz", PW);
    broken.del = true;
    await w.as(null);
    w.as("anna");
    expect(await w.find("Heimnetz")).toBeNull();
    broken.del = false;
    expect(await w.find("Heimnetz")).toBeNull();
    expect(map.size).toBe(0);
  });
  it("wirft nie und schreibt nichts ins Log", async () => {
    const logs = (["log", "warn", "error", "info", "debug"] as const).map((m) => vi.spyOn(console, m));
    const { kv, broken } = chain();
    const w = createWifiMemory(kv);
    broken.get = broken.set = broken.del = true;
    await w.as("anna");
    await w.keep("Heimnetz", PW);
    expect(await w.find("Heimnetz")).toBeNull();
    await w.drop("Heimnetz");
    await w.as(null);
    for (const l of logs) expect(l).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
  it("kaputter Eintrag zählt als leer", async () => {
    const { kv, map } = chain();
    const w = createWifiMemory(kv);
    w.as("anna");
    map.set(WIFI, "{kaputt");
    expect(await w.find("Heimnetz")).toBeNull();
    await w.keep("Heimnetz", PW);
    expect(await w.find("Heimnetz")).toBe(PW);
  });
});

describe("Passwortfeld", () => {
  it("gemerkt: ein Tipp genügt, zeigen geht nicht", () => {
    expect(passwordField("", PW)).toEqual({ remembered: true, password: PW, canJoin: true, canShow: false });
  });
  it("getippt: gilt nur das Getippte, und das darf man zeigen", () => {
    expect(passwordField("neu", PW)).toEqual({ remembered: false, password: "neu", canJoin: false, canShow: true });
    expect(passwordField("neues-passwort", PW)).toEqual({ remembered: false, password: "neues-passwort", canJoin: true, canShow: true });
  });
  it("ohne Vorschlag wie bisher: 8 bis 63 Zeichen", () => {
    expect(["", "1234567", "12345678", "x".repeat(63), "x".repeat(64)].map((t) => passwordField(t).canJoin)).toEqual([false, false, true, true, false]);
    expect(passwordField("").canShow).toBe(true);
  });
});

describe("Beim Einrichten", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const sleep = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); };
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const start = async (fault?: Fault, kv = chain()) => {
    const probe = createProbe(sleep);
    const id = await probe.api.createHousehold("Zuhause");
    const household: Household = { id, name: "Zuhause", role: "owner" };
    const wifi = createWifiMemory(kv.kv);
    wifi.as("anna");
    const sparrow = () => new SetupFlow({ api: probe.api, radio: probe.radio, wifi, sleep }, { mode: "add", household });
    const panel = () => new PanelFlow({ api: probe.api, radio: probe.panelRadio, wifi, sleep }, { household });
    const set = () => { if (fault) probe.setFault(fault); };
    return { probe, kv, wifi, sparrow, panel, set };
  };
  const toNets = async (f: SetupFlow | PanelFlow, name: string) => { await f.search(); await f.choose(name); expect(f.step.at).toBe("nets"); };
  const pick = async (f: SetupFlow | PanelFlow, net = HOME) => { f.pick(net); await settle(); return f.step; };

  it("vom Sparrow gemerkt, beim Panel vorgeschlagen, und umgekehrt", async () => {
    const { wifi, sparrow, panel } = await start();
    const s = sparrow();
    await toNets(s, "Sparrow A3F2");
    expect(await pick(s)).toEqual({ at: "password", net: HOME });
    await s.join(HOME, PW);
    expect(s.step.at).toBe("room");
    const p = panel();
    await toNets(p, "Panel A3F2");
    expect(await pick(p)).toEqual({ at: "password", net: HOME, saved: PW });
    await p.join(HOME, "neues-passwort"); // geändert
    expect(p.step.at).toBe("code");
    const again = sparrow();
    await toNets(again, "Sparrow 7C1E");
    expect(await pick(again)).toEqual({ at: "password", net: HOME, saved: "neues-passwort" });
    expect(await wifi.find("Nachbarn")).toBeNull();
  });

  it.each(["password", "wifi_gone", "wifi_failed", "lost"] as Fault[])("%s: ein Fehlversuch wird nicht gemerkt", async (fault) => {
    const { kv, sparrow, set } = await start(fault);
    const f = sparrow();
    await toNets(f, "Sparrow A3F2");
    set();
    const joining = f.join(HOME, PW);
    await vi.advanceTimersByTimeAsync(100_000);
    f.stop();
    await joining;
    expect(kv.map.size).toBe(0);
    expect(kv.kv.set).not.toHaveBeenCalled();
  });

  it.each(["sparrow", "panel"] as const)("%s meldet falsches Passwort: das gemerkte ist weg und das Feld leer", async (kind) => {
    const w = await start("password");
    await w.wifi.keep("Heimnetz", PW);
    await w.wifi.keep("Büro", "anderes123");
    const f = w[kind]();
    await toNets(f, kind === "panel" ? "Panel A3F2" : "Sparrow A3F2");
    await pick(f);
    w.set();
    await f.join(HOME, PW);
    expect(f.step).toMatchObject({ at: "password", error: expect.stringMatching(/Passwort/) });
    expect(f.step).not.toHaveProperty("saved");
    expect(await w.wifi.find("Heimnetz")).toBeNull();
    expect(await w.wifi.find("Büro")).toBe("anderes123");
  });

  it("kam „falsches Passwort“ erst nach einem Abriss an, gilt dasselbe, aber nur für dasselbe Gerät", async () => {
    const { probe, wifi } = await start();
    await wifi.keep("Heimnetz", PW);
    let status: LinkStatus | "cut" = "waiting";
    const link = {
      info: async () => ({ name: "Panel A3F2", paired: false }), scan: async () => [HOME], join: async () => { status = "cut"; return true; },
      status: async () => { if (status === "cut") throw new Error("weg"); return status; }, end: async () => {}, close: () => {},
    };
    const f = new PanelFlow({ api: probe.api, wifi, sleep, radio: { state: async () => "on", search: async () => [], connect: async () => link } }, { household: { id: "h", name: "x", role: "owner" } });
    await f.choose("Panel A3F2");
    await f.join(HOME, PW);
    expect(f.step.at).toBe("problem");
    status = "wrong_password";
    await f.choose("Panel 9999");
    expect(await wifi.find("Heimnetz")).toBe(PW);
    await f.choose("Panel A3F2");
    expect(await wifi.find("Heimnetz")).toBeNull();
  });

  it("offene Netze werden nicht gemerkt", async () => {
    const { kv, sparrow } = await start();
    const f = sparrow();
    await toNets(f, "Sparrow A3F2");
    await f.join({ ssid: "Gäste", signal: 50, sec: "open" }, "");
    expect(f.step.at).toBe("room");
    await settle();
    expect(kv.map.size).toBe(0);
  });

  it("Schlüsselbund kaputt: Einrichten klappt wie bisher, ohne Vorschlag", async () => {
    const kv = chain();
    kv.broken.get = kv.broken.set = kv.broken.del = true;
    const { sparrow } = await start(undefined, kv);
    const f = sparrow();
    await toNets(f, "Sparrow A3F2");
    expect(await pick(f)).toEqual({ at: "password", net: HOME });
    await f.join(HOME, PW);
    expect(f.step.at).toBe("room");
  });

  it("Schlüsselbund antwortet nie: hält niemanden auf", async () => {
    const { probe } = await start();
    const never = () => new Promise<never>(() => {});
    const wifi: WifiMemory = { as: never, find: never, keep: never, drop: never };
    const f = new PanelFlow({ api: probe.api, radio: probe.panelRadio, wifi, sleep }, { household: { id: "h", name: "x", role: "owner" } });
    await toNets(f, "Panel A3F2");
    expect((await pick(f)).at).toBe("password");
    await f.join(HOME, PW);
    expect(f.step.at).toBe("code");
  });

  it("kommt der Vorschlag zu spät, reißt er niemanden aus einem anderen Schritt", async () => {
    const { wifi, sparrow } = await start();
    await wifi.keep("Heimnetz", PW);
    const f = sparrow();
    await toNets(f, "Sparrow A3F2");
    f.pick(HOME);
    f.toNets();
    await settle();
    expect(f.step.at).toBe("nets");
  });

  it("die Probe merkt sich alles nur bei sich, und nach dem Abmelden nichts mehr", async () => {
    const one = createProbe(sleep), two = createProbe(sleep);
    for (const p of [one, two]) await p.api.verifyCode("a@example.com", "123456");
    await one.wifi.keep("Heimnetz", PW);
    expect(await one.wifi.find("Heimnetz")).toBe(PW);
    expect(await two.wifi.find("Heimnetz")).toBeNull();
    await one.api.signOut();
    await one.api.verifyCode("a@example.com", "123456");
    expect(await one.wifi.find("Heimnetz")).toBeNull();
  });
});
