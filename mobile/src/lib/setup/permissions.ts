/**
 * Bluetooth-Rechte auf Android. iOS fragt selbst, sobald die Bibliothek Bluetooth anfasst.
 *
 * Ab Android 12 (API 31) reichen BLUETOOTH_SCAN und BLUETOOTH_CONNECT. SCAN ist in app.json mit
 * neverForLocation deklariert, also ohne Standort. Bis Android 11 gibt es dafür nur den Standort.
 * Ohne die Rechte meldet die Bibliothek nicht „nicht erlaubt“, sondern scheitert bei der Suche.
 * Deshalb fragt die App vor jeder Suche.
 */
export const SCAN = "android.permission.BLUETOOTH_SCAN";
export const CONNECT = "android.permission.BLUETOOTH_CONNECT";
export const LOCATION = "android.permission.ACCESS_FINE_LOCATION";

/** Antworten wie bei PermissionsAndroid. */
export type Answer = "granted" | "denied" | "never_ask_again";

/** Ein Ausschnitt von PermissionsAndroid, damit es sich ohne React Native prüfen lässt. */
export type AndroidPermissions = {
  check(permission: string): Promise<boolean>;
  request(permission: string, rationale: Rationale): Promise<Answer>;
};
export type Rationale = { title: string; message: string; buttonPositive: string; buttonNegative: string };

/** Zeigt Android, wenn jemand schon einmal abgelehnt hat. */
export function rationale(apiLevel: number, what = "deinen Sparrow"): Rationale {
  return {
    title: apiLevel >= 31 ? "Geräte in der Nähe" : "Standort für Bluetooth",
    message: apiLevel >= 31
      ? `Damit findet Hans ${what} per Bluetooth.`
      : `Android erlaubt die Bluetooth-Suche nur mit Standort. Hans nutzt ihn nur, um ${what} zu finden.`,
    buttonPositive: "Weiter",
    buttonNegative: "Nicht jetzt",
  };
}

export function needed(apiLevel: number): string[] {
  return apiLevel >= 31 ? [SCAN, CONNECT] : [LOCATION];
}

/** Fragt nur, was noch fehlt, eins nach dem anderen. SCAN und CONNECT teilen sich einen Dialog. */
export async function askBluetooth(os: AndroidPermissions, apiLevel: number, what?: string): Promise<"granted" | "denied"> {
  for (const p of needed(apiLevel)) {
    if (await os.check(p)) continue;
    if ((await os.request(p, rationale(apiLevel, what))) !== "granted") return "denied";
  }
  return "granted";
}
