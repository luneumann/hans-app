import { defineEventHandler, sendRedirect, setResponseHeader, setResponseStatus } from 'h3'
import { androidApkUrl } from '../../utils/android-apk'

/**
 * Feste Adresse der Android-App für /app, Karte und Übergabe-Sheet. Die Datei selbst liegt in
 * Supabase Storage, ihre Adresse ändert sich mit jeder Version. Siehe docs/store/checkliste.md,
 * Abschnitt 7.
 */
export default defineEventHandler((event) => {
  const url = androidApkUrl()
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (!url) {
    setResponseStatus(event, 404)
    setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8')
    return 'Die Android-App kommt bald. Frag Luki.\n'
  }
  return sendRedirect(event, url, 302)
})
