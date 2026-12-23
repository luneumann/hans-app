import { httpsUrl } from '../../shared/app-laden'

/**
 * Wo die APK gerade liegt (öffentlicher Bucket `downloads` in Supabase Storage). Luki setzt die
 * Adresse in Vercel, wenn es eine neue Version gibt. Gelesen zur Laufzeit wie die Angaben in
 * /api/rechtliches. Null, wenn sie fehlt oder keine https-Adresse ist.
 */
export function androidApkUrl(env: Record<string, string | undefined> = process.env): string | null {
  return httpsUrl(env.HANS_ANDROID_APK_URL)
}
