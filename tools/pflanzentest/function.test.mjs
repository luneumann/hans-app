// Edge Function plants-identify ohne Netz: Eingaben, Rechte, Mengengrenze, alle Fehlerwege.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { readAllowance } from '../../supabase/functions/plants-identify/allowance.ts'
import { handle } from '../../supabase/functions/plants-identify/handler.ts'
import {
  buildRequest, checkInput, checkResult, checkSpecies, identify, MAX_EDGE, MAX_IMAGE_BYTES, readJpeg, SCHEMA, toBase64,
} from '../../supabase/functions/plants-identify/identify.ts'
import { apiError, candidate, fakeClient, gps, jpeg, message, result } from './beispiel.mjs'

const HOME = '11111111-2222-3333-4444-555555555555'
const photo = toBase64(await jpeg().toBuffer())

const silent = async f => {
  const lines = [], old = console.error
  console.error = (...a) => lines.push(a.map(x => x instanceof Error ? x.stack : String(x)).join(' '))
  try { return { value: await f(), lines } } finally { console.error = old }
}
async function call(body, deps = {}, init = {}) {
  const calls = []
  const spy = (name, f) => async (...a) => (calls.push(name), f(...a))
  const all = {
    userId: spy('userId', deps.userId ?? (async () => 'person-1')),
    isMember: spy('isMember', deps.isMember ?? (async () => true)),
    useAllowance: spy('useAllowance', deps.useAllowance ?? (async () => 'ok')),
    identify: deps.identify === null ? null
      : spy('identify', deps.identify ?? (async () => ({ ok: true, result: result(), usage: {} }))),
  }
  const req = new Request('https://x.test', {
    method: 'POST', headers: { authorization: 'Bearer abc' },
    body: typeof body === 'string' ? body : JSON.stringify(body), ...init,
  })
  const { value: res, lines } = await silent(() => handle(req, all))
  return { status: res.status, body: await res.json(), calls, log: lines.join('\n') }
}
const expectError = (r, status, error) => assert.deepEqual([r.status, r.body], [status, { error }])

test('Foto und Artname liefern das Ergebnis', async () => {
  for (const input of [{ image: photo }, { species: 'Monstera' }]) {
    const r = await call({ household: HOME, ...input })
    assert.equal(r.status, 200)
    assert.deepEqual(r.body, result())
    assert.deepEqual(r.calls, ['userId', 'isMember', 'useAllowance', 'identify'])
    assert.equal(r.log, '')
  }
})

test('Anmeldung und Haushalt', async () => {
  expectError(await call(undefined, {}, { method: 'GET', body: undefined }), 405, 'method_not_allowed')
  expectError(await call({}, {}, { headers: {} }), 401, 'unauthorized')
  const out = await call({ household: HOME, image: photo }, { userId: async () => null })
  expectError(out, 401, 'unauthorized')
  assert.deepEqual(out.calls, ['userId'])
  const other = await call({ household: HOME, image: photo }, { isMember: async () => false })
  expectError(other, 403, 'forbidden')
  assert.deepEqual(other.calls, ['userId', 'isMember'])
  for (const dep of ['userId', 'isMember']) {
    const r = await call({ household: HOME, image: photo }, { [dep]: async () => { throw new Error('GEHEIM') } })
    expectError(r, 500, 'server_error')
    assert.doesNotMatch(r.log, /GEHEIM/)
  }
})

test('Falsche Eingaben kosten keinen Versuch', async () => {
  const png = toBase64(await sharp({ create: { width: 9, height: 9, channels: 3, background: '#fff' } }).png().toBuffer())
  const wide = toBase64(await jpeg(MAX_EDGE + 1, 10).toBuffer())
  const cases = [
    ['{', 400, 'bad_request'], ['[]', 400, 'bad_request'], ['null', 400, 'bad_request'],
    [{ image: photo }, 400, 'bad_request'], [{ household: 'x', image: photo }, 400, 'bad_request'],
    [{ household: HOME }, 400, 'bad_request'], [{ household: HOME, image: photo, species: 'Monstera' }, 400, 'bad_request'],
    [{ household: HOME, image: 5 }, 400, 'bad_request'], [{ household: HOME, image: '!!!' }, 400, 'bad_request'],
    [{ household: HOME, image: '' }, 415, 'unsupported_image'], [{ household: HOME, image: png }, 415, 'unsupported_image'],
    [{ household: HOME, image: photo.slice(0, photo.length / 2 & ~3) }, 415, 'unsupported_image'],
    [{ household: HOME, image: wide }, 413, 'too_large'],
    [{ household: HOME, image: 'A'.repeat(MAX_IMAGE_BYTES * 2) }, 413, 'too_large'],
    [{ household: HOME, species: 'x' }, 400, 'bad_request'], [{ household: HOME, species: 'a'.repeat(81) }, 400, 'bad_request'],
  ]
  for (const [body, status, error] of cases) {
    const r = await call(body)
    expectError(r, status, error)
    assert.ok(!r.calls.includes('useAllowance'), JSON.stringify(body).slice(0, 80))
  }
})

test('Mengengrenze: Ohne klares Ja wird nicht bestimmt', async () => {
  const cases = [
    [async () => 'limit_user', 429, 'limit_user'], [async () => 'limit_total', 429, 'limit_total'],
    [async () => undefined, 503, 'limit_unavailable'],
    [async () => { throw { code: 'PGRST202', message: 'GEHEIM' } }, 503, 'limit_unavailable'],
  ]
  for (const [useAllowance, status, error] of cases) {
    const r = await call({ household: HOME, image: photo }, { useAllowance })
    expectError(r, status, error)
    assert.ok(!r.calls.includes('identify'))
    assert.doesNotMatch(r.log, /GEHEIM/)
  }
})

test('Gezählt wird für die Person aus dem Token, nicht aus der Anfrage', async () => {
  let counted
  await call({ household: HOME, image: photo, user: 'x', person: 'x' }, { useAllowance: async u => (counted = u, 'ok') })
  assert.equal(counted, 'person-1')
})

test('Antwort der Datenbank-Funktion', () => {
  const read = (data, error = null) => readAllowance({ data, error })
  assert.equal(read({ status: 'ok' }), 'ok')
  assert.equal(read({ status: 'user_limit' }), 'limit_user')
  assert.equal(read({ status: 'total_limit' }), 'limit_total')
  for (const odd of [null, true, 'ok', {}, { status: true }, { status: 'neu' }]) assert.throws(() => read(odd))
  assert.throws(() => read({ status: 'ok' }, { code: 'PGRST202' }))
})

test('Ohne Schlüssel: klare Meldung, kein Versuch verbraucht', async () => {
  const r = await call({ household: HOME, image: photo }, { identify: null })
  expectError(r, 503, 'not_configured')
  assert.ok(!r.calls.includes('useAllowance'))
})

test('Fehler der API werden zu festen Codes, ohne Inhalte im Protokoll', async () => {
  const cases = [
    [{ body: message(undefined, { stop_reason: 'refusal' }) }, 422, 'refused', 1],
    [{ body: message('{"is_pl', { stop_reason: 'schema_enforcement_failed' }) }, 502, 'schema_failed', 1],
    [{ body: message('{"is_pl', { stop_reason: 'max_tokens' }) }, 502, 'truncated', 1],
    [{ body: message(undefined, { stop_reason: 'pause_turn' }) }, 502, 'invalid_result', 1],
    [{ body: message('GEHEIM') }, 502, 'invalid_result', 1],
    [{ body: message(undefined, { content: [] }) }, 502, 'invalid_result', 1],
    [{ body: message({ is_plant: 'ja' }) }, 502, 'invalid_result', 1],
    [apiError(529, 'overloaded_error'), 503, 'overloaded', 2],
    [apiError(429, 'rate_limit_error'), 503, 'overloaded', 2],
    [apiError(500, 'api_error'), 503, 'overloaded', 2],
    [apiError(504, 'timeout_error'), 504, 'timeout', 2],
    [apiError(429, 'rate_limit_error', { error_code: 'enforced_spend_limit_reached' }), 503, 'unavailable', 2],
    [apiError(400, 'invalid_request_error'), 503, 'unavailable', 1],
    [apiError(401, 'authentication_error'), 503, 'unavailable', 1],
    [apiError(402, 'billing_error'), 503, 'unavailable', 1],
    [apiError(403, 'permission_error'), 503, 'unavailable', 1],
    [() => { throw new TypeError('GEHEIM') }, 503, 'overloaded', 2],
  ]
  for (const [answer, status, error, attempts] of cases) {
    const { client, sdk, requests } = fakeClient(answer)
    const r = await call({ household: HOME, image: photo }, { identify: input => identify(client, sdk, input) })
    expectError(r, status, error)
    assert.equal(requests.length, attempts, error)
    assert.match(r.log, new RegExp(`plants-identify ${error}`))
    assert.doesNotMatch(r.log, /GEHEIM|Monstera|\/9j\//)
  }
})

test('Zeitlimit gilt für alles zusammen', async () => {
  const { client, sdk } = fakeClient((_, init) => new Promise((_, reject) =>
    init.signal.addEventListener('abort', () => reject(new DOMException('weg', 'AbortError')))))
  const start = Date.now()
  const r = await identify(client, sdk, { species: 'Monstera' }, { timeoutMs: 100 })
  assert.equal(r.code, 'timeout')
  assert.ok(Date.now() - start < 1000)
})

test('Unbekannter Fehler: server_error ohne Text', async () => {
  const r = await call({ household: HOME, image: photo }, { identify: async () => { throw new Error('GEHEIM') } })
  expectError(r, 500, 'server_error')
  assert.doesNotMatch(r.log, /GEHEIM/)
})

test('Anfrage: Schema, Modell, Aufwand, Bild vor Text', async () => {
  const { client, sdk, requests } = fakeClient({ body: message() })
  const r = await identify(client, sdk, { image: photo }, { model: 'claude-sonnet-5-6' })
  assert.deepEqual(r, { ok: true, result: result(), usage: { input_tokens: 2000, output_tokens: 1000 } })
  const { body, url } = requests[0]
  assert.match(url, /\/v1\/messages$/)
  assert.equal(body.model, 'claude-sonnet-5-6')
  assert.equal(body.output_config.format.type, 'json_schema')
  assert.equal(body.output_config.effort, 'medium')
  assert.deepEqual(body.messages[0].content.map(c => c.type), ['image', 'text'])
  // Lehnen aktuelle Modelle mit 400 ab
  for (const key of ['temperature', 'top_p', 'top_k', 'thinking']) assert.ok(!(key in body), key)
})

test('Schema nutzt nur, was die API annimmt', () => {
  const allowed = new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum'])
  const walk = s => {
    for (const k of Object.keys(s)) assert.ok(allowed.has(k), k)
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false)
      assert.deepEqual(s.required, Object.keys(s.properties))
      Object.values(s.properties).forEach(walk)
    }
    if (s.items) walk(s.items)
  }
  walk(SCHEMA)
})

test('Artname: übliche Schreibweisen ja, Anweisungen mit Sonderzeichen nein', () => {
  assert.equal(checkSpecies('  Monstera\n deliciosa '), 'Monstera deliciosa')
  for (const s of ["Philodendron 'Pink Princess'", 'Phalaenopsis × hybrida', 'Grünlilie', 'Drachenbaum (klein)']) assert.equal(checkSpecies(s), s)
  for (const s of ['', '12', '<system>', '{"a":1}', 'Rose; drop', null, 5, ['a']]) assert.equal(checkSpecies(s), null)
  const { text } = buildRequest({ species: 'Rosa "Aloha"' }).messages[0].content[0]
  assert.ok(text.endsWith('"Rosa \\"Aloha\\""'))
})

test('JPEG: Maße stimmen, Standort und Angehängtes sind weg, Bild bleibt gleich', async () => {
  for (const options of [{}, { progressive: true }, { chromaSubsampling: '4:4:4' }]) {
    const raw = await jpeg(120, 80, options).withExif(gps).toBuffer()
    const withTail = Buffer.concat([raw, Buffer.from('Testkamera')])
    assert.ok((await sharp(raw).metadata()).exif)
    const out = readJpeg(withTail)
    assert.deepEqual([out.width, out.height], [120, 80])
    assert.ok(!Buffer.from(out.bytes).includes('Testkamera') && !Buffer.from(out.bytes).includes('Exif'))
    assert.equal((await sharp(out.bytes).metadata()).exif, undefined)
    assert.ok((await sharp(out.bytes).raw().toBuffer()).equals(await sharp(raw).raw().toBuffer()))
  }
  const { input } = checkInput({ image: toBase64(await jpeg().withExif(gps).toBuffer()) })
  assert.ok(!Buffer.from(input.image, 'base64').includes('Testkamera'))
})

test('Ergebnis: Grenzen, Aussortieren, Neuaufbau', () => {
  const one = care => checkResult(result({ candidates: [candidate(undefined, care)] }))
  for (const care of [{ water_days: 1 }, { water_days: 60 }]) assert.ok(one(care))
  for (const care of [{ water_days: 0 }, { water_days: 61 }, { water_days: 7.5 }, { water_days: '7' }, { light: 'sonnig' },
    { toxicity: 'none' }, { temp_min: 30, temp_max: 10 }, { place: '' }, { place: 'x'.repeat(161) }]) assert.equal(one(care), null, JSON.stringify(care))

  // Ein schlechter Vorschlag fällt weg, die guten bleiben
  const mixed = checkResult(result({ candidates: [candidate('A a', { water_days: 99 }), candidate('B b'), candidate('b B'), candidate('C c')] }))
  assert.deepEqual(mixed.candidates.map(c => c.name_botanical), ['B b', 'C c'])
  assert.equal(checkResult(result({ candidates: 'abcde'.split('').map(x => candidate(`${x} x`)) })).candidates.length, 3)
  assert.deepEqual(checkResult(result({ candidates: [] })).candidates, [])
  assert.deepEqual(checkResult(result({ is_plant: false })), { is_plant: false, candidates: [], name_ideas: [] })

  const r = checkResult({ ...result(), extra: 1, name_ideas: ['Mo\u0000mo', 'Mo mo', '', 5, 'x'.repeat(21), 'A', 'B', 'C', 'D', 'E'] })
  assert.ok(!('extra' in r))
  assert.deepEqual(r.name_ideas, ['Mo mo', 'A', 'B', 'C', 'D'])
  for (const bad of [null, [], 'x', {}, { is_plant: true }]) assert.equal(checkResult(bad), null)
})
