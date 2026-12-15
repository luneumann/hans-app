/** Adresse einer Seite auf dem Hans-Server. null, wenn die Grundadresse fehlt oder kein https ist. */
export function pageOn(site: string | undefined, page: string): string | null {
  const base = site?.trim().replace(/\/+$/, "");
  return base && /^https:\/\/[^\s/]+$/i.test(base) ? `${base}/${page}` : null;
}

// Expo setzt den Wert nur ein, wenn der Name hier ausgeschrieben steht
export const PRIVACY_URL = pageOn(process.env.EXPO_PUBLIC_SITE_URL, "datenschutz");
