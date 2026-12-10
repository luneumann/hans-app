import AsyncStorage from "@react-native-async-storage/async-storage";

/** Einladung, die ohne Anmeldung geöffnet wurde: bis nach dem Anmelden merken. */
const KEY = "hans.invite";
const HOURS = 48;

export async function savePending(token: string) {
  await AsyncStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() })).catch(() => {});
}

export async function clearPending() {
  await AsyncStorage.removeItem(KEY).catch(() => {});
}

export async function pendingInvite(): Promise<string | null> {
  try {
    const p = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null") as { token: string; at: number } | null;
    if (p && Date.now() - p.at < HOURS * 3600_000) return p.token;
    if (p) await clearPending();
  } catch {}
  return null;
}
