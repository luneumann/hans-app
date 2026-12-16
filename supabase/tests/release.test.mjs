// Edge Function „release“: Token-Schutz, Prüfung von Größe, sha256, Version und Signatur, Freigabe.
// Schlüssel und Token werden hier erzeugt, nichts Echtes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import {
  handle, importPublicKey, verifySignature, derToRaw, signedText, appVersion, KINDS,
} from '../functions/release/handler.ts'
import { PUBLIC_KEYS } from '../functions/release/keys.ts'

const FIRST_LINE = KINDS.sparrow.firstLine, MAX_SIZE = KINDS.sparrow.maxSize
const sha = b => createHash('sha256').update(b).digest('hex')
const pair = () => generateKeyPairSync('ec', { namedCurve: 'P-256' })
const haupt = pair(), ersatz = pair(), fremd = pair()
const pem = k => k.publicKey.export({ type: 'spki', format: 'pem' })
const TOKEN = randomBytes(32).toString('hex')
const keys = [await importPublicKey(pem(haupt)), await importPublicKey(pem(ersatz))]
const cfg = { tokenSha256: sha(TOKEN), keys }

/** Kleines ESP32-Image mit esp_app_desc_t an der üblichen Stelle */
function image(version = '1.1.0', size = 4096) {
  const b = Buffer.alloc(size)
  randomBytes(size).copy(b)
  b[0] = 0xe9
  b.writeUInt32LE(0xabcd5432, 32)
  b.fill(0, 48, 80)
  b.write(version, 48, 'utf8')
  return b
}
const sigOf = (key, text) => sign('sha256', Buffer.from(text), { key: key.privateKey, dsaEncoding: 'der' }).toString('base64')
function fields({ version = '1.1.0', hw = 'V2.0', img = image(version), key = haupt, first = FIRST_LINE, ...over } = {}) {
  const f = { version, hw, size: img.length, sha256: sha(img), ...over }
  return { img, f: { ...f, sig: over.sig ?? sigOf(key, signedText(f, first)) } }
}
function memStore() {
  const s = { rows: [], files: new Map(), failInsert: false }
  return Object.assign(s, {
    exists: async (kind, hw, v) => s.rows.some(r => r.kind === kind && r.hw === hw && r.version === v),
    upload: async (p, b) => { s.files.set(p, b) },
    remove: async p => { s.files.delete(p) },
    insert: async r => { if (s.failInsert) throw new Error('db'); s.rows.push({ ...r, stable: false }) },
    promote: async (kind, hw, v) => {
      const r = s.rows.find(r => r.kind === kind && r.hw === hw && r.version === v)
      if (!r) return 'missing'
      if (r.stable) return 'already'
      r.stable = true
      return 'ok'
    },
  })
}
function upload({ img, f }, { token = TOKEN, url = 'http://x/release' } = {}) {
  const form = new FormData()
  form.set('image', new Blob([img]), 'firmware.bin')
  for (const [k, v] of Object.entries(f)) form.set(k, String(v))
  return new Request(url, { method: 'POST', headers: token ? { 'x-release-token': token } : {}, body: form })
}
const stable = (body, token = TOKEN) => new Request('http://x/functions/v1/release/stable', {
  method: 'POST', headers: { 'x-release-token': token, 'content-type': 'application/json' }, body: JSON.stringify(body),
})
const run = async (req, store = memStore(), c = cfg) => {
  const res = await handle(req, c, store)
  return { status: res.status, body: await res.json(), store }
}

test('die echten öffentlichen Schlüssel lassen sich laden', async () => {
  assert.equal(PUBLIC_KEYS.length, 2)
  for (const k of PUBLIC_KEYS) assert.ok(await importPublicKey(k))
  assert.notEqual(PUBLIC_KEYS[0], PUBLIC_KEYS[1])
})

test('Schlüssel in allen Schreibweisen, Unsinn nicht', async () => {
  const der = haupt.publicKey.export({ type: 'spki', format: 'der' })
  const raw = der.subarray(der.length - 65)
  const text = signedText({ version: '1.0.0', hw: 'V2.0', size: 1, sha256: 'a'.repeat(64) }, FIRST_LINE)
  const sig = sigOf(haupt, text)
  for (const k of [pem(haupt), der.toString('base64'), raw.toString('base64')]) {
    assert.equal(await verifySignature([await importPublicKey(k)], text, sig), true)
  }
  for (const k of ['', undefined, 'abc', Buffer.alloc(65, 4).toString('base64'), '%%%']) assert.equal(await importPublicKey(k), null)
})

test('signierter Text genau wie im Dokument', () => {
  assert.equal(signedText({ version: '1.1.0', hw: 'V2.0', size: 1634567, sha256: 'ab' }, FIRST_LINE),
    'hans-sparrow-fw\n1.1.0\nV2.0\n1634567\nab')
})

test('Signaturprüfung: Haupt- und Ersatzschlüssel ja, fremder Schlüssel und andere Zeilen nein', async () => {
  const text = signedText({ version: '1.1.0', hw: 'V2.0', size: 10, sha256: 'b'.repeat(64) }, FIRST_LINE)
  // viele Signaturen, damit auch r und s mit führender Null oder gesetztem oberem Bit vorkommen
  for (let i = 0; i < 40; i++) {
    assert.equal(await verifySignature(keys, text, sigOf(i % 2 ? haupt : ersatz, text)), true)
  }
  assert.equal(await verifySignature(keys, text, sigOf(fremd, text)), false)
  assert.equal(await verifySignature(keys, text + '\n', sigOf(haupt, text)), false)
  assert.equal(await verifySignature(keys, text.replace(FIRST_LINE, 'hans-panel-fw'), sigOf(haupt, text)), false)
  assert.equal(await verifySignature(keys, text, 'kein base64!'), false)
  assert.equal(await verifySignature(keys, text, Buffer.alloc(64, 1).toString('base64')), false, 'r‖s statt DER')
  assert.equal(derToRaw(Uint8Array.from([0x30, 6, 2, 1, 1, 2, 1, 1, 0])), null, 'Länge passt nicht')
  assert.deepEqual(Array.from(derToRaw(Uint8Array.from([0x30, 6, 2, 1, 5, 2, 1, 7]))).filter(Boolean), [5, 7])
})

test('Version aus dem Image', () => {
  assert.equal(appVersion(image('1.2.3')), '1.2.3')
  const b = image('1.2.3'); b[0] = 0
  assert.equal(appVersion(b), null)
  const c = image('1.2.3'); c.writeUInt32LE(0, 32)
  assert.equal(appVersion(c), null)
  assert.equal(appVersion(new Uint8Array(10)), null)
})

test('Token: ohne, falsch oder nicht eingerichtet wird nichts angenommen', async () => {
  const up = fields()
  for (const token of ['', 'x', TOKEN.slice(1), TOKEN.toUpperCase(), randomBytes(32).toString('hex'), sha(TOKEN)]) {
    const r = await run(upload(up, { token }))
    assert.deepEqual([r.status, r.body.error, r.store.rows.length, r.store.files.size], [401, 'unauthorized', 0, 0], token)
    assert.equal((await run(stable({ version: '1.1.0', hw: 'V2.0' }, token))).status, 401)
  }
  for (const tokenSha256 of [undefined, '', 'nicht-hex']) {
    const r = await run(upload(up), memStore(), { ...cfg, tokenSha256 })
    assert.deepEqual([r.status, r.body.error, r.store.rows.length], [503, 'not_configured', 0])
  }
  assert.equal((await run(new Request('http://x/release', { headers: { 'x-release-token': TOKEN } }))).status, 405)
})

test('gültiges Release wird angelegt, nur für luki, danach für stable freigegeben', async () => {
  const up = fields({ key: ersatz })
  const r = await run(upload(up))
  assert.equal(r.status, 201, JSON.stringify(r.body))
  assert.deepEqual(r.body, { ok: true, version: '1.1.0', hw: 'V2.0', channel: 'luki' })
  assert.equal(r.store.rows.length, 1)
  const row = r.store.rows[0]
  assert.deepEqual(row, { kind: 'sparrow', version: '1.1.0', hw: 'V2.0', size: up.img.length, sha256: sha(up.img), sig: up.f.sig,
    path: 'sparrow/V2.0/1.1.0.bin', stable: false })
  assert.deepEqual(Buffer.from(r.store.files.get(row.path)), up.img)

  assert.deepEqual((await run(upload(up), r.store)).body.error, 'exists')
  assert.deepEqual(await run(stable({ version: '1.1.0', hw: 'V2.0' }), r.store).then(x => [x.status, x.body.channel, x.body.already]),
    [200, 'stable', false])
  assert.equal(row.stable, true)
  assert.equal((await run(stable({ version: '1.1.0', hw: 'V2.0' }), r.store)).body.already, true)
  assert.equal((await run(stable({ version: '1.2.0', hw: 'V2.0' }), r.store)).status, 404)
  for (const b of [{}, { version: '1.1.0' }, { version: '1.x', hw: 'V2.0' }, { version: '1.1.0', hw: '../a' }]) {
    assert.equal((await run(stable(b), r.store)).status, 400)
  }
})

test('falsche Größe, sha256, Version oder Signatur: nichts angelegt', async () => {
  const img = image()
  const cases = {
    size_mismatch: fields({ img, size: img.length + 1 }),
    sha256_mismatch: fields({ img, sha256: 'c'.repeat(64) }),
    version_mismatch: fields({ img: image('1.0.9'), version: '1.1.0' }),
    bad_signature: fields({ key: fremd }),
  }
  cases.bad_signature_line = fields({ first: 'hans-panel-fw' })
  cases.bad_signature_hw = { img, f: { ...fields({ img }).f, hw: 'V3.0' } }
  for (const [name, up] of Object.entries(cases)) {
    const r = await run(upload(up))
    assert.deepEqual([r.status, r.body.error, r.store.rows.length, r.store.files.size],
      [422, name.replace(/_line|_hw/, ''), 0, 0], name)
  }
  for (const over of [{ version: '1.1.0-rc' }, { hw: 'V 2' }, { sha256: 'xyz' }, { sig: 'kurz' }, { size: 'abc' }]) {
    const { img: i, f } = fields()
    assert.equal((await run(upload({ img: i, f: { ...f, ...over } }))).status, 400, JSON.stringify(over))
  }
  const ohneBild = new FormData()
  for (const [k, v] of Object.entries(fields().f)) ohneBild.set(k, String(v))
  assert.equal((await run(new Request('http://x/release', { method: 'POST', headers: { 'x-release-token': TOKEN }, body: ohneBild }))).status, 400)
  const gross = fields({ img: image('1.1.0', 128), size: MAX_SIZE + 1 })
  assert.equal((await run(upload(gross))).status, 413)
})

test('schlägt das Anlegen fehl, wird das Image wieder gelöscht', async () => {
  const store = memStore()
  store.failInsert = true
  const r = await run(upload(fields()), store)
  assert.deepEqual([r.status, store.files.size], [500, 0])
})

test('ohne öffentliche Schlüssel kein Release', async () => {
  const r = await run(upload(fields()), memStore(), { ...cfg, keys: [] })
  assert.deepEqual([r.status, r.body.error], [503, 'not_configured'])
})

test('Panel: eigene erste Zeile, eigener Ordner, größerer Slot', async () => {
  const first = KINDS.display.firstLine
  assert.equal(first, 'hans-panel-fw')
  const panel = over => fields({ version: '2.1.0', hw: 'E1002', kind: 'display', first, ...over })
  const gross = panel({ img: image('2.1.0', MAX_SIZE + 4096) })
  const r = await run(upload(gross))
  assert.equal(r.status, 201, JSON.stringify(r.body))
  assert.equal(r.store.rows[0].kind, 'display')
  assert.equal(r.store.rows[0].path, 'panel/E1002/2.1.0.bin')
  // Gleiche Revision und Version beim Sparrow ist ein anderes Release
  assert.equal((await run(stable({ version: '2.1.0', hw: 'E1002' }), r.store)).status, 404)
  assert.equal((await run(stable({ version: '2.1.0', hw: 'E1002', kind: 'display' }), r.store)).status, 200)
  assert.equal((await run(upload(gross), r.store)).status, 409)

  // Eine Signatur gilt nur für ihren Gerätetyp, in beide Richtungen
  assert.equal((await run(upload(panel({ first: FIRST_LINE })))).body.error, 'bad_signature')
  assert.equal((await run(upload(fields({ first })))).body.error, 'bad_signature')
  assert.equal((await run(upload(panel({ img: image('2.1.0', 128), size: KINDS.display.maxSize + 1 })))).status, 413)
  for (const kind of ['', 'panel', 'toString', '__proto__']) {
    assert.equal((await run(upload(panel({ kind })))).status, 400, kind)
    assert.equal((await run(stable({ version: '2.1.0', hw: 'E1002', kind }))).status, 400, kind)
  }
})
