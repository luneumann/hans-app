import { execSync } from "node:child_process";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Api } from "./api";
import { authErrorText } from "./errors";
import { createProbe } from "./probe";
import { isReviewer } from "./review";

const REVIEW = "pruefer@example.com";
const auth = {
  signInWithOtp: vi.fn(async () => ({ error: null })),
  signInWithPassword: vi.fn(async (): Promise<{ error: unknown }> => ({ error: null })),
  onAuthStateChange: vi.fn(), startAutoRefresh: vi.fn(async () => {}), stopAutoRefresh: vi.fn(async () => {}),
};
let filters: string[] = [];

vi.mock("react-native-url-polyfill/auto", () => ({}));
vi.mock("expo-notifications", () => ({}));
vi.mock("expo-constants", () => ({ default: {} }));
vi.mock("react-native", () => ({ AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) }, Platform: { OS: "ios" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => "1", setItem: async () => {}, removeItem: async () => {} } }));
vi.mock("expo-secure-store", () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => {
    const query = () => {
      const q: Record<string, unknown> = { then: (ok: (r: unknown) => void) => ok({ data: [], error: null }) };
      for (const f of ["select", "eq", "lte", "gte", "gt", "order", "limit"]) q[f] = (...a: unknown[]) => { filters.push(`${f}:${a[0]}`); return q; };
      return q;
    };
    return { auth, from: query };
  },
}));

async function load(review?: string): Promise<Api> {
  vi.resetModules();
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://x.test");
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_KEY", "sb_publishable_x");
  vi.stubEnv("EXPO_PUBLIC_REVIEW_EMAIL", review ?? "");
  return (await import("./api.supabase")).supabaseApi;
}
/** Meldet jemanden an, so wie Supabase es der App mitteilt. */
function enter(api: Api, email: string) {
  auth.onAuthStateChange.mockImplementation((cb) => { cb("SIGNED_IN", { user: { id: "u", email } }); return { data: { subscription: { unsubscribe() {} } } }; });
  const seen = vi.fn();
  api.onUser(seen);
  expect(seen).toHaveBeenCalledWith({ id: "u", email });
}
beforeEach(() => { vi.clearAllMocks(); filters = []; });

describe("Prüfer-Konto", () => {
  it("nur genau diese Adresse, Groß- und Kleinschreibung egal, leer nie", () => {
    for (const e of [REVIEW, " Pruefer@Example.com "]) expect(isReviewer(e, REVIEW)).toBe(true);
    for (const e of ["", null, undefined, "x" + REVIEW, REVIEW + "x", "pruefer@example.org"]) expect(isReviewer(e, REVIEW)).toBe(false);
    for (const a of ["", "  "]) for (const e of ["", " ", null, REVIEW]) expect(isReviewer(e, a)).toBe(false);
  });
  it("bekommt keinen Code, sondern das Passwortfeld", async () => {
    const api = await load(REVIEW);
    expect(await api.sendCode("PRUEFER@example.com")).toBe("password");
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
    await api.signIn(REVIEW, " geheim ");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: REVIEW, password: " geheim " });
  });
  it("alle anderen bekommen einen Code, ohne die Variable auch diese Adresse", async () => {
    expect(await (await load(REVIEW)).sendCode("anna@example.com")).toBe("code");
    expect(await (await load()).sendCode(REVIEW)).toBe("code");
    expect(auth.signInWithOtp).toHaveBeenCalledTimes(2);
    expect(await createProbe(async () => {}).api.sendCode(REVIEW)).toBe("code");
  });
  it("sagt verständlich, was nicht stimmt", async () => {
    const api = await load(REVIEW);
    auth.signInWithPassword.mockResolvedValueOnce({ error: { code: "invalid_credentials", status: 400, message: "Invalid login credentials" } });
    await expect(api.signIn(REVIEW, "x")).rejects.toThrow("Das Passwort stimmt nicht.");
    expect(authErrorText({ status: 429 }, "password")).toContain("zu viele");
    expect(authErrorText({ message: "Network request failed" }, "password")).toContain("Verbindung");
    expect(authErrorText({ status: 500 }, "password")).not.toContain("Code");
  });
  it("nur das Prüfer-Konto sieht keine Werte aus der Zukunft, alle anderen Abfragen bleiben gleich", async () => {
    const api = await load(REVIEW);
    enter(api, REVIEW);
    await api.history("d", "2026-01-01");
    expect(filters).toContain("lte:measured_at");
    filters = [];
    enter(api, "anna@example.com");
    await api.history("d", "2026-01-01");
    expect(filters).toEqual(["select:measured_at, temperature, humidity, pressure", "eq:device_id", "gte:measured_at", "order:measured_at", "limit:1000"]);
  });
  it("in der Vorlage steht keine Adresse", () => {
    const out = execSync("git grep -h EXPO_PUBLIC_REVIEW_EMAIL= -- .env.example", { cwd: join(__dirname, "../..") }).toString();
    expect(out.trim()).toBe("EXPO_PUBLIC_REVIEW_EMAIL=");
  });
});
