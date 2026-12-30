import { afterEach, describe, expect, test, vi } from 'vitest'
import { createApp, toWebHandler } from 'h3'
import deviceRoute from '../routes/functions/v1/device'

const app = createApp()
app.use('/functions/v1/device', deviceRoute)
const call = (init?: RequestInit) => toWebHandler(app)(new Request('https://hans.test/functions/v1/device', init))

const upstream = (status = 200, body = '{"ok":true}') => {
  const mock = vi.fn(async (_url: string, _init: RequestInit) =>
    new Response(body, { status, headers: { 'content-type': 'application/json' } }))
  vi.stubGlobal('fetch', mock)
  return mock
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('/functions/v1/device', () => {
  test('reicht Meldung und Geräteschlüssel durch, sonst keine Köpfe', async () => {
    vi.stubEnv('HANS_DEVICE_UPSTREAM', '')
    vi.stubEnv('SUPABASE_URL', 'https://projekt.example/')
    const mock = upstream()
    const res = await call({
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-device-id': 'id', 'x-device-secret': 'geheim', cookie: 'a=b', authorization: 'Bearer x' },
      body: '{"t":1}',
    })
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('{"ok":true}')
    const [url, init] = mock.mock.calls[0]!
    expect(url).toBe('https://projekt.example/functions/v1/device')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"t":1}')
    expect(init.redirect).toBe('manual')
    expect(init.headers).toEqual({ 'content-type': 'application/json', 'x-device-id': 'id', 'x-device-secret': 'geheim' })
  })

  test('HANS_DEVICE_UPSTREAM geht vor, der Status bleibt', async () => {
    vi.stubEnv('HANS_DEVICE_UPSTREAM', 'https://neu.example')
    vi.stubEnv('SUPABASE_URL', 'https://alt.example')
    const mock = upstream(401, '{"error":"unauthorized"}')
    const res = await call({ method: 'POST', body: '{}' })
    expect(res.status).toBe(401)
    expect(mock.mock.calls[0]![0]).toBe('https://neu.example/functions/v1/device')
  })

  test('ohne https-Ziel 503, zu groß 413, Server weg 502', async () => {
    vi.stubEnv('HANS_DEVICE_UPSTREAM', '')
    vi.stubEnv('SUPABASE_URL', 'http://unsicher.example')
    const mock = upstream()
    expect((await call({ method: 'POST', body: '{}' })).status).toBe(503)
    vi.stubEnv('SUPABASE_URL', 'https://projekt.example')
    expect((await call({ method: 'POST', body: 'x'.repeat(65 * 1024) })).status).toBe(413)
    expect(mock).not.toHaveBeenCalled()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('weg') }))
    expect((await call({ method: 'POST', body: '{}' })).status).toBe(502)
  })
})
