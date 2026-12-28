import { afterEach, expect, it, vi } from "vitest";
import { ENTRY_GONE, PHOTO_LIMIT } from "./texts";

// Was die echte Umsetzung verschickt, ohne Server
vi.mock("react-native-url-polyfill/auto", () => ({}));
vi.mock("expo-notifications", () => ({}));
vi.mock("expo-constants", () => ({ default: {} }));
vi.mock("react-native", () => ({ AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) }, Platform: { OS: "ios" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => "1", setItem: async () => {}, removeItem: async () => {} } }));
vi.mock("expo-secure-store", () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} }));
afterEach(() => { vi.unstubAllGlobals(); });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
async function open(answer: (url: string) => Response) {
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://x.test");
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_KEY", "sb_publishable_x");
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
    calls.push({ url: String(url), body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    return answer(String(url));
  }));
  return { api: (await import("../api.supabase")).supabaseApi, calls };
}
const photo = { id: "foto", big: new Uint8Array([1]), small: new Uint8Array([2]) };

it("Notiz dazu: update_log bekommt nur genannte Felder", async () => {
  const { api, calls } = await open((url) => (url.includes("/storage/") ? json({ Key: "x", Id: "x" }) : json(null)));
  await api.updateLog("h", "p", "e", { note: "Neues Blatt" });
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ url: expect.stringContaining("/rpc/update_log"), body: { entry: "e", details: { note: "Neues Blatt" } } });
  expect(Object.keys((calls[0].body as { details: object }).details)).toEqual(["note"]);
  await api.updateLog("h", "p", "e", { photo });
  expect(calls.slice(1).map((c) => c.url.includes("/storage/"))).toEqual([true, true, false]); // erst die Dateien
  expect(calls[3].body).toEqual({ entry: "e", details: { photo: expect.stringMatching(/^h\/p\//) } });
});
it("fremder oder gelöschter Eintrag und volle Fotogrenze", async () => {
  const gone = await open(() => json({ code: "42501", message: "Kein Zugriff" }, 403));
  await expect(gone.api.updateLog("h", "p", "e", { note: "x" })).rejects.toMatchObject({ kind: "forbidden", message: ENTRY_GONE });
  const full = await open(() => json({ statusCode: "403", error: "Unauthorized", message: "hans_photo_limit: Höchstens 300 Fotos je Haushalt" }, 403));
  await expect(full.api.updateLog("h", "p", "e", { photo })).rejects.toMatchObject({ kind: "photo", message: PHOTO_LIMIT });
  expect(full.calls.some((c) => c.url.includes("/rpc/"))).toBe(false);
});
