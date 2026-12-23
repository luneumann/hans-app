import { defineEventHandler } from 'h3'
import { androidApkUrl } from '../utils/android-apk'

/** Ob /app/android.apk gerade irgendwohin führt. Die Adresse selbst braucht die Seite /app nicht. */
export default defineEventHandler(() => ({ android: androidApkUrl() !== null }))
