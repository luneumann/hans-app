import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OFFLINE_TEXT } from "../errors";
import { createPush, NOT_READY, pretendPush, type Phone } from "./push";
import { tapTarget } from "./tap";

const KEY = "hans.push";
let kv: Map<string, string>, log: string[], can: "granted" | "open" | "denied", answer: boolean, token: string;
let fail: Partial<Record<"token" | "register" | "unregister" | "release", unknown>>;
const step = async (name: keyof typeof fail, line: string) => { log.push(line); if (name in fail) throw fail[name]; };
const phone: Phone = {
  platform: "ios",
  permission: async () => can,
  ask: async () => { log.push("ask"); can = answer ? "granted" : "denied"; return answer; },
  token: async () => { await step("token", "token"); return token; },
  release: () => step("release", "release"),
};
const open = () => createPush(phone, {
  register: (t, p) => step("register", `register ${t} ${p}`),
  unregister: (t) => step("unregister", `unregister ${t}`),
}, {
  getItem: async (k) => kv.get(k) ?? null, setItem: async (k, v) => { kv.set(k, v); }, removeItem: async (k) => { kv.delete(k); },
} as Parameters<typeof createPush>[2]);
const saved = () => JSON.parse(kv.get(KEY) ?? "null");
/** Angemeldet, eingeschaltet, Protokoll leer */
async function on() {
  const p = open();
  p.as("anna");
  expect(await p.turnOn()).toBe("on");
  log = [];
  return p;
}
beforeEach(() => { kv = new Map(); log = []; can = "granted"; answer = true; token = "T1"; fail = {}; });
afterEach(() => { vi.useRealTimers(); });

describe("Auf diesem Handy", () => {
  it("fragt erst beim Einschalten um Erlaubnis", async () => {
    can = "open";
    const p = open();
    p.as("anna");
    expect(await p.state()).toBe("off");
    expect(log).toEqual([]);
    expect(await p.turnOn()).toBe("on");
    expect(log).toEqual(["ask", "token", "register T1 ios"]);
    expect(await p.state()).toBe("on");
  });
  it("abgelehnt: kein Empfänger, und kein zweites Fragen", async () => {
    can = "open"; answer = false;
    const p = open();
    p.as("anna");
    expect(await p.turnOn()).toBe("blocked");
    expect(await p.turnOn()).toBe("blocked");
    expect(await p.state()).toBe("blocked"); // die App sieht nach der Systemfrage gleich noch einmal nach
    expect(log).toEqual(["ask"]);
    fail.register = new TypeError("Network request failed");
    can = "granted";
    expect(await p.state()).toBe("off");
    fail = {};
    expect(await p.state()).toBe("on"); // in den Einstellungen erlaubt
    expect(log.at(-1)).toBe("register T1 ios");
  });
  it("Build ohne Zugangsdaten: verständlicher Satz, der Schalter bleibt aus", async () => {
    fail.token = Object.assign(new Error("no valid aps-environment entitlement"), { code: "ERR_X" });
    const p = open();
    p.as("anna");
    await expect(p.turnOn()).rejects.toMatchObject({ message: NOT_READY });
    expect(await p.state()).toBe("off");
  });
  it("die Kennung kommt nie: hängt nicht ewig", async () => {
    vi.useFakeTimers();
    const p = createPush({ ...phone, token: () => new Promise(() => {}) }, { register: async () => {}, unregister: async () => {} }, { getItem: async () => null } as never);
    p.as("anna");
    const r = expect(p.turnOn()).rejects.toMatchObject({ message: NOT_READY });
    await vi.advanceTimersByTimeAsync(21_000);
    await r;
  });
  it("kein Netz: Satz dazu, nichts gemerkt", async () => {
    const p = open();
    p.as("anna");
    fail.token = Object.assign(new Error("x"), { code: "ERR_NOTIFICATIONS_NETWORK_ERROR" });
    await expect(p.turnOn()).rejects.toMatchObject({ message: OFFLINE_TEXT });
    fail = { register: new TypeError("Network request failed") };
    await expect(p.turnOn()).rejects.toMatchObject({ message: OFFLINE_TEXT });
    expect(saved()).toBeNull();
  });
  it("ausschalten: beim Server und auf dem Handy. Eins davon genügt", async () => {
    let p = await on();
    await p.turnOff();
    expect(log).toEqual(["unregister T1", "release"]);
    expect(await p.state()).toBe("off");
    p = await on();
    fail.unregister = new TypeError("Network request failed");
    await p.turnOff();
    expect(await p.state()).toBe("off");
    p = open();
    fail = {};
    p.as("anna");
    await p.turnOn();
    fail = { unregister: new Error("x"), release: new Error("x") };
    await expect(p.turnOff()).rejects.toMatchObject({ message: OFFLINE_TEXT });
    expect(await p.state()).toBe("on");
  });
  it("in den Einstellungen verboten und wieder erlaubt", async () => {
    const p = await on();
    can = "denied";
    expect(await p.state()).toBe("blocked");
    can = "granted";
    expect(await p.state()).toBe("on");
  });
});

describe("Neustart und Kontowechsel", () => {
  it("meldet beim Start neu an und die alte Kennung ab", async () => {
    await on();
    token = "T2";
    const p = open();
    p.as("anna");
    p.as("anna");
    expect(await p.state()).toBe("on");
    expect(log).toEqual(["token", "register T2 ios", "unregister T1"]);
    expect(saved()).toEqual({ user: "anna", token: "T2" });
  });
  it("Start ohne Netz: bleibt an", async () => {
    await on();
    fail.register = new TypeError("Network request failed");
    const p = open();
    p.as("anna");
    expect(await p.state()).toBe("on");
    expect(saved()).toEqual({ user: "anna", token: "T1" });
  });
  it("Erlaubnis entzogen: beim Server weg, nach dem Erlauben wieder da", async () => {
    await on();
    can = "denied";
    const p = open();
    p.as("anna");
    expect(await p.state()).toBe("blocked");
    expect(log).toEqual(["unregister T1"]);
    can = "granted";
    expect(await p.state()).toBe("on");
    expect(log.at(-1)).toBe("register T1 ios");
  });
  it("ausgeschaltet: der Start spricht niemanden an", async () => {
    const p = open();
    p.as("anna");
    await p.state();
    expect(log).toEqual([]);
  });
  it("anderes Konto oder von außen abgemeldet, auch schon beim Start: Das Handy bekommt nichts mehr", async () => {
    for (const next of ["ben", null]) {
      const p = await on();
      p.as(next);
      expect(await p.state()).toBe("off");
      expect(log).toEqual(["release"]);
      expect(saved()).toBeNull();
      await on();
      const later = open();
      later.as(next);
      await later.state();
      expect(log).toEqual(["release"]);
    }
  });
  it("Freigeben scheitert: der nächste Start versucht es noch einmal", async () => {
    const p = await on();
    fail.release = new Error("x");
    p.as(null);
    await p.state();
    expect(saved()).not.toBeNull();
    fail = {};
    const later = open();
    later.as(null);
    await later.state();
    expect(saved()).toBeNull();
  });
  it("Abmelden wartet höchstens ein paar Sekunden und wirft nie", async () => {
    vi.useFakeTimers();
    kv.set(KEY, JSON.stringify({ user: "anna", token: "T1" }));
    const p = createPush({ ...phone, release: () => new Promise(() => {}) }, { register: async () => {}, unregister: () => new Promise(() => {}) }, { getItem: async () => kv.get(KEY) } as never);
    let done = false;
    p.leave().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(9_100);
    expect(done).toBe(true);
  });
  it("währenddessen abgemeldet: nichts bleibt angemeldet", async () => {
    let go = (_: string) => {};
    const p = createPush({ ...phone, token: () => new Promise((r) => { go = r; }) }, { register: async () => { log.push("register"); }, unregister: async () => {} }, { getItem: async () => null } as never);
    p.as("anna");
    const r = p.turnOn();
    await new Promise((x) => setTimeout(x, 5));
    p.as(null);
    go("T1");
    expect(await r).toBe("off");
    expect(log).toEqual([]);
  });
});

it("Demo und Probe: nur ein Schalter", async () => {
  const p = pretendPush(async () => {});
  expect(await p.state()).toBe("off");
  expect(await p.turnOn()).toBe("on");
  expect(await p.state()).toBe("on");
  await p.turnOff();
  expect(await p.state()).toBe("off");
});

describe("Tippen auf die Mitteilung", () => {
  const data = { open: "plants", household: "b" };
  const now = { probe: false, user: { id: "anna" }, path: "/", households: [{ id: "a" }, { id: "b" }], selected: "b" as string | null, available: true };
  it("öffnet Pflanzen, wenn alles da ist", () => {
    expect(tapTarget(data, now)).toEqual({ do: "open" });
    expect(tapTarget(data, { ...now, user: undefined })).toEqual({ do: "wait" });
    expect(tapTarget(data, { ...now, households: null })).toEqual({ do: "wait" });
    expect(tapTarget(data, { ...now, available: false })).toEqual({ do: "wait" });
  });
  it("wechselt zum richtigen Haushalt, aber nie in einen fremden", () => {
    expect(tapTarget(data, { ...now, selected: "a" })).toEqual({ do: "select", household: "b" });
    expect(tapTarget({ ...data, household: "x" }, now)).toEqual({ do: "open" });
    expect(tapTarget({ ...data, household: 5 }, now)).toEqual({ do: "open" });
  });
  it("lässt alles andere in Ruhe", () => {
    for (const d of [null, undefined, {}, { open: "https://example.com" }]) expect(tapTarget(d, now)).toEqual({ do: "ignore" });
    expect(tapTarget(data, { ...now, user: null })).toEqual({ do: "ignore" });
    expect(tapTarget(data, { ...now, probe: true })).toEqual({ do: "ignore" });
    expect(tapTarget(data, { ...now, households: [] })).toEqual({ do: "ignore" });
    for (const path of ["/setup", "/panel-setup", "/plant-new", "/plant-edit", "/plant-entry"]) expect(tapTarget(data, { ...now, path })).toEqual({ do: "ignore" });
  });
});
