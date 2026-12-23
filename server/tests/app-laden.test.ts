import { afterEach, describe, expect, test, vi } from 'vitest'
import { createApp, toWebHandler } from 'h3'
import apkRoute from '../routes/app/android.apk'
import appLadenApi from '../api/app-laden.get'
import { ANDROID_APK_PATH, appLadenLinks, httpsUrl, plainEmail, TESTFLIGHT_APP_URL } from '../../shared/app-laden'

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

  test('die Seite erfährt nur, ob es die APK gibt, und die Mail-Adresse, nie die Anschrift', async () => {
    vi.stubEnv('HANS_ANDROID_APK_URL', APK)
    vi.stubEnv('HANS_PRIVACY_EMAIL', ' hilfe@example.org ')
    vi.stubEnv('HANS_PRIVACY_NAME', 'Max Muster')
    vi.stubEnv('HANS_PRIVACY_ADDRESS', 'Musterweg 1\\n12345 Musterstadt')
    const body = await (await fetchLocal('/api/app-laden')).text()
    expect(JSON.parse(body)).toEqual({ android: true, email: 'hilfe@example.org' })
    expect(body).not.toMatch(/Muster/)
    vi.stubEnv('HANS_ANDROID_APK_URL', '')
    vi.stubEnv('HANS_PRIVACY_EMAIL', '')
    expect(await (await fetchLocal('/api/app-laden')).json()).toEqual({ android: false, email: null })
  })
})

describe('Seite /app', () => {
  test('mit allen Links', () => {
    expect(appLadenLinks(TESTFLIGHT, { android: true, email: 'hilfe@example.org' })).toEqual({
      testflightApp: TESTFLIGHT_APP_URL,
      ios: TESTFLIGHT,
      android: ANDROID_APK_PATH,
      help: 'mailto:hilfe@example.org?subject=Hans%20Hauswart',
    })
    expect(ANDROID_APK_PATH).toBe('/app/android.apk')
    expect(TESTFLIGHT_APP_URL).toMatch(/^https:\/\/apps\.apple\.com\/.+\/id899247664$/)
  })

  test('ohne Links ist alles „Kommt bald“, Hilfe führt zur Datenschutzseite', () => {
    for (const ios of [undefined, null, '', '  ', 'kommt noch', 'http://testflight.apple.com/join/x', 42])
      for (const server of [undefined, null, {}, { android: false, email: null }])
        expect(appLadenLinks(ios, server)).toEqual({
          testflightApp: TESTFLIGHT_APP_URL, ios: null, android: null, help: '/datenschutz',
        })
  })

  test('nur https-Adressen gelten als Link, nur schlichte Mail-Adressen als Hilfe', () => {
    expect(httpsUrl(` ${TESTFLIGHT} `)).toBe(TESTFLIGHT)
    expect(httpsUrl('javascript:alert(1)')).toBeNull()
    expect(httpsUrl('/relativ')).toBeNull()
    expect(plainEmail('a@b.de')).toBe('a@b.de')
    for (const bad of ['', 'keine', 'a@b', 'a b@c.de', 'a@b.de?bcc=x@y.de', 'a@b.de?cc=x', '<a@b.de>'])
      expect(plainEmail(bad)).toBeNull()
  })
})
