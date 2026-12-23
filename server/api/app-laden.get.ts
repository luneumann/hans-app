import { defineEventHandler } from 'h3'
import { androidApkUrl } from '../utils/android-apk'
import { plainEmail } from '../../shared/app-laden'

/**
 * Was die Seite /app vom Server braucht: ob /app/android.apk gerade irgendwohin führt (die Adresse
 * selbst nicht) und die Mail-Adresse für „Hilfe“. Name und Anschrift gibt es hier bewusst nicht.
 */
export default defineEventHandler(() => ({
  android: androidApkUrl() !== null,
  email: plainEmail(process.env.HANS_PRIVACY_EMAIL),
}))
