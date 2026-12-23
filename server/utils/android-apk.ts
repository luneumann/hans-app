import { httpsUrl } from '../../shared/app-laden'

/**
 * Wo die APK gerade liegt (Vercel Blob oder Supabase Storage). Luki setzt die Adresse in Vercel,
 * wenn es eine neue Version gibt, und rollt danach neu aus: Vercel übernimmt geänderte Variablen nur
 * in neue Deployments. Null, wenn sie fehlt oder keine https-Adresse ist.
 */
export function androidApkUrl(env: Record<string, string | undefined> = process.env): string | null {
  return httpsUrl(env.HANS_ANDROID_APK_URL)
}
