import { afterEach, describe, expect, test, vi } from 'vitest'
import { createApp, toWebHandler } from 'h3'
import apkRoute from '../routes/app/android.apk'
import appLadenApi from '../api/app-laden.get'
import { ANDROID_APK_PATH, appLadenLinks, httpsUrl, TESTFLIGHT_APP_URL } from '../../shared/app-laden'

const APK = 'https://projekt.supabase.co/storage/v1/object/public/downloads/hans-hauswart-1.0.0.apk'
const TESTFLIGHT = 'https://testflight.apple.com/join/AbCdEf12'

const app = createApp()
app.use('/app/android.apk', apkRoute)
app.use('/api/app-laden', appLadenApi)
const fetchLocal = (path: string) => toWebHandler(app)(new Request(`http://hans.test${path}`))

afterEach(() => vi.unstubAllEnvs())

describe('/app/android.apk', () => {
  test('leitet mit 302 auf HANS_ANDROID_APK_URL weiter', async () => {
    vi.stubEnv('HANS_ANDROID_APK_URL', ` ${APK}\n`)
    const res = await fetchLocal('/app/android.apk')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(APK)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  test('ohne Variable 404 mit kurzem Text', async () => {
    for (const value of ['', '   ', 'http://unsicher.example/a.apk', 'keine-adresse']) {
      vi.stubEnv('HANS_ANDROID_APK_URL', value)
      const res = await fetchLocal('/app/android.apk')
      expect(res.status).toBe(404)
      expect(res.headers.get('location')).toBeNull()
      expect(await res.text()).toBe('Die Android-App kommt bald. Frag Luki.\n')
    }
  })

  test('die Seite erfährt nur, ob es die APK gibt, nicht die Adresse', async () => {
    vi.stubEnv('HANS_ANDROID_APK_URL', APK)
    expect(await (await fetchLocal('/api/app-laden')).json()).toEqual({ android: true })
    vi.stubEnv('HANS_ANDROID_APK_URL', '')
    expect(await (await fetchLocal('/api/app-laden')).json()).toEqual({ android: false })
  })
})

describe('Seite /app', () => {
  test('mit allen Links', () => {
    expect(appLadenLinks(TESTFLIGHT, true)).toEqual({
      testflightApp: TESTFLIGHT_APP_URL,
      ios: TESTFLIGHT,
      android: ANDROID_APK_PATH,
    })
    expect(ANDROID_APK_PATH).toBe('/app/android.apk')
    expect(TESTFLIGHT_APP_URL).toMatch(/^https:\/\/apps\.apple\.com\/.+\/id899247664$/)
  })

  test('ohne Links bleibt nur TestFlight aus dem App Store, der Rest ist „Kommt bald“', () => {
    for (const ios of [undefined, null, '', '  ', 'kommt noch', 'http://testflight.apple.com/join/x', 42])
      expect(appLadenLinks(ios, false)).toEqual({ testflightApp: TESTFLIGHT_APP_URL, ios: null, android: null })
  })

  test('nur https-Adressen gelten als Link', () => {
    expect(httpsUrl(` ${TESTFLIGHT} `)).toBe(TESTFLIGHT)
    expect(httpsUrl('javascript:alert(1)')).toBeNull()
    expect(httpsUrl('/relativ')).toBeNull()
  })
})
