import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { AppState } from "react-native";
import type { Api, Household, User } from "./api";
import { chunkedStore, type KV } from "./chunkedStore";
import { ApiError, authErrorText, isSecretKey, OFFLINE_TEXT, toApiError } from "./errors";
import { loadAll } from "./history";
import { searchPlaces } from "./panel/openMeteo";
import { NEW_PANEL, type Layout } from "./panel/panel";
import { DEFAULT_SETTINGS } from "./plants/memory";
import { photoPath, smallPath, type Photo } from "./plants/photo";
import { parseCare, parseIdentified, type LogEntry, type Plant } from "./plants/plants";
import { ENTRY_GONE, identifyText, PHOTO_FAILED, PHOTO_LIMIT, PLANT_GONE } from "./plants/texts";
import { phone } from "./push/phone";
import { createPush } from "./push/push";
import { isReviewer } from "./review";
import { createWifiMemory, WIFI } from "./wifiMemory";
import { batteryOf, mergeLatest, seenSince, type Latest, type Measurement, type Room } from "./readings";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? "";
/** Zeigt die Anmeldeseite statt eines Absturzes. */
const problem = isSecretKey(key)
  ? "In mobile/.env steht ein geheimer Schlüssel. Hier gehört nur der öffentliche hin."
  : !url || !key ? "In mobile/.env fehlen EXPO_PUBLIC_SUPABASE_URL und EXPO_PUBLIC_SUPABASE_KEY." : null;

// Sitzung im Schlüsselbund --------------------------------------------------------------------
const SESSION = "hans.session";
const INSTALLED = "hans.installed";
/** Pausen vor dem zweiten und dritten Versuch, den Schlüsselbund zu lesen. */
const RETRY_MS = [300, 1000];
const opts = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const keychain: KV = {
  get: (k) => SecureStore.getItemAsync(k, opts),
  set: (k, v) => SecureStore.setItemAsync(k, v, opts),
  del: (k) => SecureStore.deleteItemAsync(k, opts),
};
const store = chunkedStore(keychain);
// Der Schlüsselbund überlebt das Löschen der App. Nach einer Neuinstallation fängt Hans ohne Sitzung und ohne WLAN-Passwörter an.
// Scheitert das, beim nächsten Zugriff noch einmal: Sonst löschte erst der nächste Start, und dann eine neue Anmeldung.
let cleaned: Promise<void> | null = null;
const ready = () => (cleaned ??= (async () => {
  if (await AsyncStorage.getItem(INSTALLED)) return;
  await store.removeItem(SESSION);
  await keychain.del(WIFI);
  await AsyncStorage.setItem(INSTALLED, "1");
})().catch(() => { cleaned = null; }));

// Vor dem ersten Entsperren des Handys lässt sich der Schlüsselbund nicht lesen. supabase-js meldet
// dann gar nichts, auch kein INITIAL_SESSION. Wer auf die Anmeldung wartet, erfährt es deshalb hier.
const unreadable = new Set<() => void>();
const storage = {
  getItem: async (k: string) => {
    await ready();
    try {
      return await store.getItem(k);
    } catch (e) {
      unreadable.forEach((l) => l());
      throw e;
    }
  },
  setItem: async (k: string, v: string) => { await ready(); return store.setItem(k, v); },
  removeItem: async (k: string) => { await ready(); return store.removeItem(k); },
};

/** Gemerkte WLAN-Passwörter, gleich geschützt wie die Sitzung. Wem sie gehören, sagt onUser(). */
export const wifiMemory = createWifiMemory({
  get: async (k) => { await ready(); return keychain.get(k); },
  set: async (k, v) => { await ready(); return keychain.set(k, v); },
  del: async (k) => { await ready(); return keychain.del(k); },
});

/** Ohne Grenze hinge eine Anfrage im schlechten Netz ewig. Fotos und die Bestimmung (bis 45 s) dürfen länger brauchen. */
const timedFetch: typeof fetch = (input, init) => {
  const ctl = new AbortController();
  const slow = /\/(functions|storage)\/v1\//.test(typeof input === "string" ? input : "url" in input ? input.url : input.href);
  const timer = setTimeout(() => ctl.abort(), slow ? 60_000 : 15_000);
  init?.signal?.addEventListener("abort", () => ctl.abort());
  return fetch(input, { ...init, signal: ctl.signal }).finally(() => clearTimeout(timer));
};

const supabase = createClient(problem ? "https://invalid.local" : url, problem ? "fehlt" : key, {
  db: { schema: "hans" },
  auth: { storage, storageKey: SESSION, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
  global: { fetch: timedFetch },
});

// Sitzung nur im Vordergrund auffrischen
AppState.addEventListener("change", (s) => {
  const done = s === "active" ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh();
  done.catch(() => {}); // Schlüsselbund gesperrt, beim nächsten Mal wieder
});

/** Wirft, wenn sich der Schlüsselbund nicht lesen lässt. Das heißt nicht, dass niemand angemeldet ist. */
async function storedUser(): Promise<User | null> {
  const text = await storage.getItem(SESSION);
  try {
    const u = JSON.parse(text ?? "null")?.user;
    return u?.id ? { id: u.id, email: u.email ?? "" } : null;
  } catch {
    return null;
  }
}

// Die Werte der Testwohnung liegen schon Wochen im Voraus bereit (supabase/testwohnung.sql). Nur für
// das Prüfer-Konto endet deshalb jede Abfrage bei jetzt.
let reviewer = false;
const now = () => new Date().toISOString();

const listeners = new Set<(u: User | null) => void>();

// Daten ---------------------------------------------------------------------------------------
type Result<T> = { data: T | null; error: unknown };
async function must<T>(q: PromiseLike<Result<T>>): Promise<T> {
  let r: Result<T>;
  try {
    r = await q;
  } catch (e) {
    throw toApiError(e);
  }
  if (r.error) throw toApiError(r.error);
  return r.data as T;
}

const COLS = "measured_at, temperature, humidity, pressure";

async function latest(deviceId: string): Promise<Latest | null> {
  const all = supabase.from("measurements").select(COLS).eq("device_id", deviceId);
  const rows = await must<Measurement[]>(
    (reviewer ? all.lte("measured_at", now()) : all).order("measured_at", { ascending: false }).limit(12),
  );
  const current = mergeLatest(rows);
  if (current) return current;
  // Schon verdichtet: dann steht der letzte Wert bei den Stundenwerten
  const old = await must<{ hour: string; temperature_avg: number | null; humidity_avg: number | null; pressure_avg: number | null }[]>(
    supabase.from("measurements_hourly").select("hour, temperature_avg, humidity_avg, pressure_avg")
      .eq("device_id", deviceId).order("hour", { ascending: false }).limit(1),
  );
  return old.length
    ? mergeLatest([{ measured_at: old[0].hour, temperature: old[0].temperature_avg, humidity: old[0].humidity_avg, pressure: old[0].pressure_avg }])
    : null;
}

/** Mitteilungen auf diesem Handy. Wer angemeldet ist, sagt onUser(). */
export const push = createPush(phone, {
  async register(token, platform) { await must(supabase.rpc("register_push", { token, platform })); },
  async unregister(token) { await must(supabase.rpc("unregister_push", { token })); },
}, AsyncStorage);

// Pflanzen --------------------------------------------------------------------------------------
const PHOTOS = "hans-pflanzen";
const URL_SECONDS = 3600;

/** Bei Pflanzen darf jedes Mitglied alles. „Kein Zugriff“ heißt hier: Pflanze oder Mitgliedschaft ist weg. */
async function plantCall<T>(q: PromiseLike<Result<T>>, gone = PLANT_GONE): Promise<T> {
  try {
    return await must(q);
  } catch (e) {
    throw toApiError(e).kind === "forbidden" ? new ApiError("forbidden", gone) : e;
  }
}

async function upload(path: string, bytes: Uint8Array) {
  const { error } = await supabase.storage.from(PHOTOS).upload(path, bytes.buffer as ArrayBuffer, { contentType: "image/jpeg", upsert: false });
  if (!error) return;
  const { message, statusCode } = error as { message: string; statusCode?: string };
  if (/hans_photo_limit/.test(message)) throw new ApiError("photo", PHOTO_LIMIT);
  // Beim zweiten Versuch liegt das Bild vielleicht schon da. Der Name ist einmalig, also ist es dasselbe
  if (String(statusCode) === "409" || /already exists|duplicate/i.test(message)) return;
  if (toApiError(error).kind === "offline") throw toApiError(error);
  throw new ApiError("photo", PHOTO_FAILED);
}
/** Erst die Dateien, dann die Zeile: So zeigt nie eine Pflanze auf ein Bild, das fehlt. */
async function savePhoto(household: string, plant: string, photo: Photo): Promise<string> {
  const path = photoPath(household, plant, photo);
  await upload(path, photo.big);
  await upload(smallPath(path), photo.small);
  return path;
}

export const supabaseApi: Api = {
  onUser(tell) {
    let state: "unknown" | "reading" | "known" = "unknown";
    let busy = false, shown = false, alive = true;
    const listener = (u: User | null) => { state = "known"; reviewer = isReviewer(u?.email); wifiMemory.as(u?.id ?? null); push.as(u?.id ?? null); tell(u); };
    listeners.add(listener);

    // Liest die Sitzung selbst nach. Klappt es nicht, erscheint die Anmeldung, damit die App nicht beim
    // Startbild hängt. Die Sitzung bleibt liegen, und bei jeder Rückkehr in die App geht es von vorn los.
    const read = async () => {
      // Im Hintergrund sieht niemand zu, dort ist das Handy vielleicht noch gesperrt
      if (busy || AppState.currentState === "background") return;
      busy = true;
      for (const pause of [0, ...RETRY_MS]) {
        if (pause) await new Promise((r) => setTimeout(r, pause));
        const u = await storedUser().catch(() => undefined);
        if (!alive || state !== "reading") break; // inzwischen neu angemeldet
        if (u !== undefined) listener(u);
      }
      busy = false;
      if (alive && state === "reading" && !shown) {
        shown = true;
        tell(null);
      }
    };
    const start = () => {
      if (state !== "unknown") return;
      state = "reading";
      read();
    };
    unreadable.add(start);
    const active = AppState.addEventListener("change", (s) => { if (s === "active" && state === "reading") read(); });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) listener({ id: session.user.id, email: session.user.email ?? "" });
      // Ohne Netz lässt sich eine abgelaufene Sitzung nicht auffrischen. Sie gilt trotzdem weiter,
      // solange sie im Schlüsselbund liegt: abgemeldet wird nur ausdrücklich.
      else if (event === "INITIAL_SESSION") start();
      else if (event === "SIGNED_OUT") listener(null);
    });
    return () => {
      alive = false;
      listeners.delete(listener);
      unreadable.delete(start);
      active.remove();
      data.subscription.unsubscribe();
    };
  },
  async sendCode(email) {
    if (problem) throw new Error(problem);
    if (isReviewer(email)) return "password";
    // Neue und bestehende Konten gehen denselben Weg
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) throw new Error(authErrorText(error, "send"));
    return "code";
  },
  async signIn(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(authErrorText(error, "password"));
  },
  async verifyCode(email, code) {
    // „email“ prüft beide Sorten: den Code für neue Konten (Confirm signup) und den für bestehende (Magic Link)
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
    if (error) throw new Error(authErrorText(error, "verify"));
  },
  async signOut() {
    await push.leave(); // vorher, danach gilt die Sitzung nicht mehr
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      // Server nicht erreichbar: auf diesem Gerät trotzdem abmelden
      await storage.removeItem(SESSION);
      listeners.forEach((l) => l(null));
    }
  },

  async households(userId) {
    const rows = await must<unknown[]>(
      supabase.from("household_members").select("role, household:households(id, name)").eq("user_id", userId).order("created_at"),
    );
    return (rows as { role: Household["role"]; household: { id: string; name: string } | null }[])
      .flatMap((r) => (r.household ? [{ ...r.household, role: r.role }] : []));
  },
  async rooms(householdId) {
    const rows = await must<{ id: string; kind: Room["kind"]; label: string; room_name: string | null; is_outdoor: boolean | null; paired_at: string | null; last_seen_at: string | null; battery_pct: number | null; battery_v: number | null }[]>(
      supabase.from("household_devices").select("id, kind, label, room_name, is_outdoor, paired_at, last_seen_at, battery_pct, battery_v").eq("household_id", householdId).eq("kind", "sparrow"),
    );
    return Promise.all(rows.map(async (d): Promise<Room> => ({
      id: d.id, kind: d.kind, name: d.room_name ?? d.label, outdoor: d.is_outdoor ?? false, pairedAt: d.paired_at,
      seenAt: seenSince(d.last_seen_at, d.paired_at), battery: batteryOf(d.battery_pct, d.battery_v), latest: await latest(d.id),
    })));
  },
  history(deviceId, since) {
    return loadAll<Measurement>((after, inclusive) => {
      const all = supabase.from("measurements").select(COLS).eq("device_id", deviceId);
      const q = reviewer ? all.lte("measured_at", now()) : all;
      return must<Measurement[]>((inclusive ? q.gte("measured_at", after) : q.gt("measured_at", after)).order("measured_at").limit(1000));
    }, since);
  },
  async panels(householdId) {
    const rows = await must<{ id: string; room_name: string | null; paired_at: string | null; image_at: string | null; battery_pct: number | null }[]>(
      supabase.from("household_devices").select("id, room_name, paired_at, image_at, battery_pct").eq("household_id", householdId).eq("kind", "display").order("paired_at"),
    );
    if (!rows.length) return [];
    const settings = await must<{ device_id: string; layout: Layout; rooms: string[] }[]>(
      supabase.from("display_settings").select("device_id, layout, rooms").in("device_id", rows.map((r) => r.id)),
    );
    return Promise.all(rows.map(async (d) => {
      const st = settings.find((x) => x.device_id === d.id);
      return {
        id: d.id, name: d.room_name ?? NEW_PANEL, pairedAt: d.paired_at, imageAt: d.image_at, battery: d.battery_pct,
        layout: st?.layout ?? 1, rooms: st?.rooms ?? [], latest: await latest(d.id),
      };
    }));
  },
  async weatherPlace(householdId) {
    const rows = await must<{ weather_place: string | null; weather_lat: number | null }[]>(
      supabase.from("household_settings").select("weather_place, weather_lat").eq("household_id", householdId),
    );
    return rows[0]?.weather_lat == null ? null : rows[0].weather_place ?? "Ort ohne Namen";
  },
  searchPlaces: (text) => searchPlaces(text),
  async members(householdId) {
    const rows = await must<{ user_id: string; role: Household["role"]; name: string | null }[]>(
      supabase.from("household_members").select("user_id, role, name").eq("household_id", householdId).order("created_at"),
    );
    return rows.map((r) => ({ userId: r.user_id, role: r.role, name: r.name }));
  },
  async invites(householdId) {
    const rows = await must<{ id: string; name: string; expires_at: string }[]>(
      supabase.from("invites").select("id, name, expires_at").eq("household_id", householdId)
        .is("used_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at"),
    );
    return rows.map((r) => ({ id: r.id, name: r.name, expiresAt: r.expires_at }));
  },

  createHousehold: (name) => must(supabase.rpc("create_household", { name })),
  async renameHousehold(household, name) { await must(supabase.rpc("rename_household", { household, name })); },
  // „draußen“ immer mitschicken: ohne Angabe setzt die Datenbank es auf drinnen
  async renameRoom(room, name) { await must(supabase.rpc("update_device", { device: room.id, room: name, outdoor: room.outdoor })); },
  async canRegister() {
    // Fragt mit einer Wohnung, die es nicht gibt: Die Datenbank lehnt ab und ändert nichts
    const none = "00000000-0000-0000-0000-000000000000";
    const { error } = await supabase.rpc("register_sparrow", { household: none, device: none, secret_sha256: "", name: "", room: "" });
    if (!error) return true;
    const e = toApiError(error);
    if (e.kind === "forbidden" || e.kind === "input") return true;
    if (e.kind === "setup") return false;
    throw e;
  },
  registerSparrow: (household, sparrow, room, outdoor) =>
    must(supabase.rpc("register_sparrow", { household, device: sparrow.id, secret_sha256: sparrow.secretHash, name: sparrow.name, room, outdoor })),
  async claimPanel(household, code, room) {
    const r = await must<{ status: "ok" | "unknown" | "taken" | "limited"; device_id?: string; kind?: string; minutes?: number }>(
      supabase.rpc("claim_device", { code, household, room }),
    );
    if (r.status !== "ok") return { status: r.status, minutes: r.minutes };
    return r.kind === "display" ? { status: "ok", id: r.device_id! } : { status: "sparrow" };
  },
  async setPanel(device, layout, rooms) { await must(supabase.rpc("set_display", { device, layout, rooms })); },
  async setWeatherPlace(household, { name, lat, lon }) { await must(supabase.rpc("set_weather_place", { household, place: name, lat, lon })); },
  async updateDevice(device, room, outdoor) { await must(supabase.rpc("update_device", { device, room, outdoor })); },
  async canRemove(device) {
    try {
      const rows = await must<{ removable: boolean }[]>(supabase.from("household_devices").select("removable").eq("id", device));
      return rows[0]?.removable ?? null;
    } catch {
      return null; // ohne Migration 11 fehlt die Spalte
    }
  },
  async removeDevice(device) { await must(supabase.rpc("remove_device", { device })); },
  createInvite: (household, invitee) => must(supabase.rpc("create_invite", { household, invitee })),
  revokeInvite: (invite) => must(supabase.rpc("revoke_invite", { invite })),
  redeemInvite: (token) => must(supabase.rpc("redeem_invite", { token })),
  async setMyName(household, name) { await must(supabase.rpc("set_my_name", { household, name })); },

  async plants(household) {
    type Row = { id: string; name: string; species: string | null; species_latin: string | null; room: string | null; place: string | null; water_days: number; care: unknown; photo: string | null; remind: boolean; created_at: string; last_watered_at: string | null; next_day: string };
    const [rows, settings] = await Promise.all([
      must<Row[]>(supabase.from("plant_overview").select("id, name, species, species_latin, room, place, water_days, care, photo, remind, created_at, last_watered_at, next_day").eq("household_id", household).order("created_at")),
      must<{ main_day: number; second_day: number | null; remind_hour: number }[]>(supabase.from("plant_settings").select("main_day, second_day, remind_hour").eq("household_id", household)),
    ]);
    const s = settings[0];
    return {
      settings: s ? { mainDay: s.main_day, secondDay: s.second_day, remindHour: s.remind_hour } : DEFAULT_SETTINGS,
      plants: rows.map((r): Plant => ({
        id: r.id, name: r.name, species: r.species, speciesLatin: r.species_latin, room: r.room, place: r.place, waterDays: r.water_days, care: parseCare(r.care),
        photo: r.photo, remind: r.remind, createdAt: r.created_at, lastWateredAt: r.last_watered_at, nextDay: r.next_day,
      })),
    };
  },
  async plantLog(plant) {
    const rows = await must<{ id: string; kind: LogEntry["kind"]; logged_at: string; user_id: string | null; note: string | null; photo: string | null }[]>(
      supabase.from("plant_log").select("id, kind, logged_at, user_id, note, photo").eq("plant_id", plant).order("logged_at", { ascending: false }).limit(200),
    );
    return rows.map((r) => ({ id: r.id, kind: r.kind, at: r.logged_at, userId: r.user_id, note: r.note, photo: r.photo }));
  },
  async photoUrls(paths) {
    const rows = await must<{ path: string | null; signedUrl: string | null }[]>(supabase.storage.from(PHOTOS).createSignedUrls(paths, URL_SECONDS));
    return Object.fromEntries(rows.flatMap((r) => (r.path && r.signedUrl ? [[r.path, r.signedUrl]] : [])));
  },
  async identify(household, input) {
    const { data, error } = await supabase.functions.invoke("plants-identify", { body: { household, ...input } });
    if (error) {
      if (error.name === "FunctionsFetchError") throw new ApiError("offline", OFFLINE_TEXT);
      const body = await (error.context as Response | undefined)?.json?.().catch(() => null);
      throw new ApiError("other", identifyText(String(body?.error ?? ""), "image" in input));
    }
    const found = parseIdentified(data);
    if (!found) throw new ApiError("other", identifyText("invalid_result", "image" in input));
    return found;
  },
  async addPlant(household, plant, details, photo) {
    const path = photo ? await savePhoto(household, plant, photo) : null;
    await plantCall(supabase.rpc("add_plant", { household, plant, details: { ...details, photo: path } }));
  },
  async updatePlant(household, plant, details, photo) {
    const path = photo ? await savePhoto(household, plant, photo) : photo;
    await plantCall(supabase.rpc("update_plant", { plant, details: path === undefined ? details : { ...details, photo: path } }));
  },
  async removePlant(plant) { await plantCall(supabase.rpc("remove_plant", { plant })); },
  async logPlants(household, ids, kind, extra) {
    const photo = extra?.photo ? await savePhoto(household, ids[0], extra.photo) : null;
    return plantCall<string[]>(supabase.rpc("log_plants", { plant_ids: ids, kind, note: extra?.note ?? null, photo }));
  },
  async updateLog(household, plant, entry, { note, photo }) {
    const path = photo && await savePhoto(household, plant, photo);
    await plantCall(supabase.rpc("update_log", { entry, details: { ...(note !== undefined && { note }), ...(path && { photo: path }) } }), ENTRY_GONE);
  },
  async undoLog(ids) { await plantCall(supabase.rpc("undo_log", { log_ids: ids })); },
  async setPlantSettings(household, s) {
    await plantCall(supabase.rpc("set_plant_settings", { household, main_day: s.mainDay, second_day: s.secondDay, remind_hour: s.remindHour }));
  },

  async removeMember(household, member) { await must(supabase.rpc("remove_member", { household, member })); },
  async leaveHousehold(household) { await must(supabase.rpc("leave_household", { household })); },
  async deleteAccount() {
    await must(supabase.rpc("delete_my_account"));
    await supabaseApi.signOut();
  },
};
