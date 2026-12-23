/**
 * Links der Seite /app „App laden“. Fehlt ein Link oder ist er keine https-Adresse, ist er null,
 * und die Seite schreibt „Kommt bald, frag Luki“ statt eines toten Links.
 */

/** TestFlight im App Store, die Apple-App, über die Hans Hauswart auf das iPhone kommt. */
export const TESTFLIGHT_APP_URL = 'https://apps.apple.com/de/app/testflight/id899247664'

/** Feste Adresse der Android-App. Sie leitet auf HANS_ANDROID_APK_URL weiter, siehe server/routes. */
export const ANDROID_APK_PATH = '/app/android.apk'

export function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  try {
    return new URL(v).protocol === 'https:' ? v : null
  } catch {
    return null
  }
}

/** Eine schlichte Mail-Adresse, sonst null. Name und Anschrift stehen nur in der Datenschutzerklärung. */
export function plainEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return /^[^\s@<>"?&]+@[^\s@<>"?&]+\.[^\s@<>"?&]+$/.test(v) ? v : null
}

export function appLadenLinks(iosTestflightUrl: unknown, server: { android?: boolean, email?: unknown } | null | undefined) {
  const email = plainEmail(server?.email)
  return {
    testflightApp: TESTFLIGHT_APP_URL,
    ios: httpsUrl(iosTestflightUrl),
    android: server?.android === true ? ANDROID_APK_PATH : null,
    // Ohne Mail-Adresse führt „Hilfe“ auf die Datenschutzseite, dort steht der Kontakt.
    help: email ? `mailto:${email}?subject=${encodeURIComponent('Hans Hauswart')}` : '/datenschutz',
  }
}
