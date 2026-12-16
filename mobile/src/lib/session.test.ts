import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Api, User } from "./api";
import type { WifiMemory } from "./wifiMemory";

// Mit dem echten supabase-js: Es geht gerade darum, was es bei einem Lesefehler (nicht) meldet.
const phone = vi.hoisted(() => ({
  chain: new Map<string, string>(), files: new Map<string, string>(), locked: false, opts: [] as unknown[],
  state: "active", listeners: new Set<(s: string) => void>(),
}));
vi.mock("react-native-url-polyfill/auto", () => ({}));
vi.mock("react-native", () => ({
  AppState: {
    get currentState() { return phone.state; },
    addEventListener: (_: string, l: (s: string) => void) => { phone.listeners.add(l); return { remove: () => phone.listeners.delete(l) }; },
  },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async (k: string) => phone.files.get(k) ?? null, setItem: async (k: string, v: string) => { phone.files.set(k, v); } },
}));
vi.mock("expo-secure-store", () => {
  const open = () => { if (phone.locked) throw new Error("getValueWithKeyAsync has been rejected: User interaction is not allowed."); };
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    getItemAsync: async (k: string) => { open(); return phone.chain.get(k) ?? null; },
    setItemAsync: async (k: string, v: string, o: unknown) => { open(); phone.opts.push(o); phone.chain.set(k, v); },
    deleteItemAsync: async (k: string) => { open(); phone.chain.delete(k); },
  };
});

const ANNA = { id: "00000000-0000-4000-8000-000000000001", email: "anna@example.com" };
const token = () => ["{}", JSON.stringify({ sub: ANNA.id, exp: Math.floor(Date.now() / 1000) + 3600 }), "x"].map((x) => btoa(x).replace(/=/g, "")).join(".");
const session = () => ({ access_token: token(), refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: ANNA });
function signedIn() {
  phone.chain.set("hans.session.meta", "a1");
  phone.chain.set("hans.session.a0", encodeURIComponent(JSON.stringify(session())));
}
const go = (s: string) => { phone.state = s; phone.listeners.forEach((l) => l(s)); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let stop = () => {};
async function open(): Promise<{ api: Api; wifi: WifiMemory; seen: (User | null)[] }> {
  vi.resetModules();
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://x.test");
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_KEY", "sb_publishable_x");
  const { supabaseApi: api, wifiMemory: wifi } = await import("./api.supabase");
  const seen: (User | null)[] = [];
  stop = api.onUser((u) => seen.push(u));
  return { api, wifi, seen };
}
const last = (seen: (User | null)[], u: User | null) => vi.waitFor(() => expect(seen.at(-1)).toEqual(u), { timeout: 3000 });

// supabase-js lässt den Lesefehler beim Anmelden eines Zuhörers unbehandelt. In der App ist das nur eine
// Warnung, Vitest bräche ab. Nur dieser eine Fehler wird hier übergangen, alle anderen gehen weiter.
const before = process.listeners("unhandledRejection");
const filter = (e: unknown, p: Promise<unknown>) => {
  if (!String(e).includes("getValueWithKeyAsync has been rejected")) before.forEach((l) => l(e, p));
};
beforeAll(() => { process.removeAllListeners("unhandledRejection"); process.on("unhandledRejection", filter); });
afterAll(() => { process.off("unhandledRejection", filter); before.forEach((l) => process.on("unhandledRejection", l)); });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Network request failed"); }));
  phone.chain.clear();
  phone.files.clear();
  phone.files.set("hans.installed", "1");
  phone.listeners.clear();
  phone.locked = false;
  phone.state = "active";
});
afterEach(() => { stop(); go("background"); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Sitzung beim Start", () => {
  it("wie immer: angemeldet oder nicht", async () => {
    await last((await open()).seen, null);
    stop();
    signedIn();
    const { seen } = await open();
    await last(seen, ANNA);
    expect(seen).not.toContain(null);
  });
  it("Schlüsselbund gesperrt: Anmeldung statt Startbild, die Sitzung bleibt liegen und gilt später wieder", async () => {
    signedIn();
    const before = new Map(phone.chain);
    phone.locked = true;
    const { seen } = await open();
    await last(seen, null);
    expect(phone.chain).toEqual(before);
    go("background");
    go("active"); // noch gesperrt: kein neuer Stand
    await sleep(1500);
    expect(seen).toEqual([null]);
    phone.locked = false;
    go("background");
    go("active");
    await last(seen, ANNA);
    expect(phone.chain).toEqual(before);
  });
  it("kurzer Aussetzer: gleich noch einmal, ohne die Anmeldung zu zeigen", async () => {
    signedIn();
    phone.locked = true;
    const { seen } = await open();
    await sleep(100);
    phone.locked = false;
    await last(seen, ANNA);
    expect(seen).not.toContain(null);
  });
  it("im Hintergrund vor dem ersten Entsperren gestartet: wartet, bis die App sichtbar ist", async () => {
    signedIn();
    phone.locked = true;
    phone.state = "background";
    const { seen } = await open();
    await sleep(1500);
    expect(seen).toEqual([]);
    phone.locked = false;
    go("active");
    await last(seen, ANNA);
    expect(seen).not.toContain(null);
  });
  it("wer sich inzwischen neu anmeldet, bleibt es", async () => {
    phone.locked = true;
    const { api, seen } = await open();
    await last(seen, null);
    phone.locked = false;
    const ben = { id: "00000000-0000-4000-8000-000000000002", email: "ben@example.com" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ...session(), user: ben }), { status: 200, headers: { "content-type": "application/json" } })));
    await api.verifyCode(ben.email, "123456");
    await last(seen, ben);
    go("background");
    go("active");
    await sleep(300);
    expect(seen.at(-1)).toEqual(ben);
  });
  it("nach einer Neuinstallation verschwindet die alte Sitzung, auch wenn es erst im zweiten Anlauf geht", async () => {
    signedIn();
    phone.files.clear();
    phone.locked = true;
    const { seen } = await open();
    await sleep(100);
    expect(phone.files.has("hans.installed")).toBe(false);
    phone.locked = false;
    await last(seen, null);
    expect(phone.files.get("hans.installed")).toBe("1");
    expect([...phone.chain.keys()]).toEqual([]);
  });
});

describe("Gemerkte WLAN-Passwörter", () => {
  const BEN = { id: "00000000-0000-4000-8000-000000000002", email: "ben@example.com" };
  const answer = (body: unknown, status = 200) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } })));
  const gone = () => vi.waitFor(() => expect(phone.chain.has("hans.wifi")).toBe(false));
  async function anna() {
    signedIn();
    const w = await open();
    await last(w.seen, ANNA);
    await w.wifi.keep("Heimnetz", "geheim123");
    expect(await w.wifi.find("Heimnetz")).toBe("geheim123");
    return w;
  }

  it("liegen nur im Schlüsselbund, gleich geschützt wie die Sitzung, und überstehen einen Neustart", async () => {
    phone.opts = [];
    await anna();
    expect(phone.opts).toEqual([{ keychainAccessible: 1 }]);
    expect(JSON.stringify([...phone.files])).not.toContain("geheim123");
    stop();
    const { seen, wifi } = await open();
    await last(seen, ANNA);
    expect(await wifi.find("Heimnetz")).toBe("geheim123");
  });
  it("beim Abmelden weg, auch ohne Netz", async () => {
    const { api, seen } = await anna();
    await api.signOut();
    await last(seen, null);
    await gone();
  });
  it("beim Löschen des Kontos weg", async () => {
    const { api, seen } = await anna();
    answer(null, 204);
    await api.deleteAccount();
    await last(seen, null);
    await gone();
  });
  it("weg, wenn das Konto von außen beendet wurde", async () => {
    const { api, seen, wifi } = await anna();
    const old = { ...session(), expires_at: 1 };
    phone.chain.set("hans.session.meta", "a1");
    phone.chain.set("hans.session.a0", encodeURIComponent(JSON.stringify(old)));
    answer({ code: "refresh_token_not_found", message: "Invalid Refresh Token" }, 400);
    await api.households(ANNA.id).catch(() => {}); // frischt die Sitzung auf, der Server lehnt ab
    await last(seen, null);
    await gone();
    expect(await wifi.find("Heimnetz")).toBeNull();
  });
  it("ein anderes Konto sieht sie nie, auch ohne Abmelden dazwischen", async () => {
    const { api, seen, wifi } = await anna();
    answer({ ...session(), user: BEN });
    await api.verifyCode(BEN.email, "123456");
    await last(seen, BEN);
    expect(await wifi.find("Heimnetz")).toBeNull();
    await gone();
  });
  it("nach einer Neuinstallation weg", async () => {
    await anna();
    stop();
    phone.files.clear();
    vi.resetModules();
    await import("./api.supabase"); // schon beim Start, bevor jemand nach der Anmeldung fragt
    await vi.waitFor(() => expect(phone.files.get("hans.installed")).toBe("1"));
    expect(phone.chain.has("hans.wifi")).toBe(false);
  });
  it("Schlüsselbund beim Start gesperrt: nichts geht verloren", async () => {
    await anna();
    stop();
    phone.locked = true;
    const { seen, wifi } = await open();
    await last(seen, null);
    expect(await wifi.find("Heimnetz")).toBeNull();
    phone.locked = false;
    go("background");
    go("active");
    await last(seen, ANNA);
    expect(await wifi.find("Heimnetz")).toBe("geheim123");
  });
});
