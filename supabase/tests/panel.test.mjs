// Neue Panel-Firmware (Migration 10): Meldung ohne Geräte-ID, Panel-Releases, Umstieg des
// bisherigen Panels und Rückweg. Ohne Migration 6, die ist bewusst nicht eingespielt.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { startDb, as, one, migration, read } from './db.mjs'
import { handle } from '../functions/device/handler.ts'

const M10 = '20261215001000_panel_firmware.sql'
const up = () => db.query(read('../migrations', M10))
const down = () => db.query(read('../rollback', M10))

let s, db
const U = {}, H = {}
const q = async (sql, args) => one(await db.query(sql, args))
const val = (who, sql, args) => as(db, who, f => f(sql, args)).then(one)
const addUser = email => q('insert into auth.users (email) values ($1) returning id', [email])
const key = () => randomBytes(32).toString('hex')
const hello = (secret, legacy = false) => val('service_role', 'select hans.display_hello($1,null,$2)', [secret, legacy])
const deviceOf = secret => q('select id from hans.household_devices where secret_hash = hans.sha256_hex($1)', [secret])
const row = async id => (await db.query('select * from hans.household_devices where id = $1', [id])).rows[0]
const hallway = () => q(`select device_id from hans.legacy_sparrows where sparrow_id = 'hallway'`)
const status = (extra = {}) => ({ status: { firmware: '2.0.0', hw: 'E1002', battery_pct: 70 },
  measurements: [{ age_s: 0, temperature: 21.5, humidity: 48 }], ...extra })
const rawReport = (secret, body) => val('service_role', 'select hans.display_report($1,$2::jsonb)', [secret, JSON.stringify(body)])
async function report(secret, body = status()) {
  await db.query('update hans.household_devices set last_seen_at = null where secret_hash = hans.sha256_hex($1)', [secret])
  return rawReport(secret, body)
}
const release = (kind, hw, version, size = 1000) => db.query(
  `insert into hans.firmware_releases (kind, version, hw, size, sha256, sig, path, luki_at)
   values ($1,$2,$3,$4,$5,$6,$7, now())`,
  [kind, version, hw, size, 'a'.repeat(64), 'M'.repeat(70) + '==', `${kind}/${hw}/${version}`])

before(async () => {
  s = await startDb()
  db = s.db
  U.luki = await addUser('luki@example.com')
  for (const n of [1, 2, 3]) await db.query(migration(n))
  H.luki = await q(`select hans.adopt_legacy_home('luki@example.com')`)
  await s.root.query(`create schema storage; create table storage.buckets (id text primary key, name text not null,
    public boolean default false, file_size_limit bigint); grant usage on schema storage to postgres;
    grant all on storage.buckets to postgres`)
  for (const n of [4, 5, 7]) await db.query(migration(n))
  U.anna = await addUser('anna@example.com')
  H.anna = await val(U.anna, 'select hans.create_household($1)', ['Anna'])
})
after(() => s?.stop())

test('fehlt Migration 8 oder 9, bricht die Datei klar ab. Zweimal ebenso.', async () => {
  const fails = async text => {
    await assert.rejects(up(), e => e.message.includes(text))
    await db.query('rollback')
  }
  await fails('20261214000800_displays.sql')
  await db.query(migration(8))
  await fails('20261214000900_firmware_updates.sql')
  await db.query(migration(9))
  await up()
  await fails('Migration 10 ist schon eingespielt')
  assert.equal(await q(`select file_size_limit from storage.buckets where id = 'hans-firmware'`), 4194304)
})

test('ein neues Panel meldet nur mit seinem Schlüssel, erst ohne, dann mit Haushalt', async () => {
  const k = key()
  const early = await rawReport(k, status())
  assert.equal(early.http, 401, 'vor dem ersten Bild kennt der Server das Panel nicht')
  const { code } = await hello(k)
  let r = await report(k)
  assert.equal(r.http, 200)
  assert.deepEqual([r.body.paired, r.body.saved], [false, 0])
  assert.equal((await rawReport(k, status())).http, 429)
  const claimed = await val(U.anna, 'select hans.claim_device($1,$2,$3,false)', [code, H.anna, 'Flur'])
  assert.equal(claimed.status, 'ok')
  r = await report(k)
  assert.deepEqual([r.http, r.body.paired, r.body.saved], [200, true, 1])
  const d = await row(await deviceOf(k))
  assert.deepEqual([d.id, d.firmware, d.hw, d.battery_pct], [claimed.device_id, '2.0.0', 'E1002', 70])
})

test('falscher Schlüssel, Unsinn und der Schlüssel eines Sparrows: 401', async () => {
  for (const k of [key(), '', null, 'x', key().toUpperCase()]) assert.equal((await rawReport(k, status())).http, 401, String(k))
  const sparrow = key()
  await db.query(`insert into hans.household_devices (kind, label, secret_hash) values ('sparrow', 'Sparrow AB12', hans.sha256_hex($1))`, [sparrow])
  assert.equal((await rawReport(sparrow, status())).http, 401)
})

test('Edge Function: ohne x-device-id geht es den Weg des Displays, mit falscher ID bleibt es 401', async () => {
  const k = key()
  await hello(k)
  const seen = []
  const rpc = (device, secret, body) => { seen.push(device); return device === null ? report(secret, body) : { http: 200, body: {} } }
  const post = headers => handle(new Request('http://x/device', { method: 'POST', headers, body: JSON.stringify(status()) }), rpc)
  const res = await post({ 'x-device-secret': k })
  assert.equal(res.status, 200)
  assert.equal((await res.json()).paired, false)
  assert.deepEqual(seen, [null])
  for (const h of [{}, { 'x-device-id': '', 'x-device-secret': k }, { 'x-device-id': 'abc', 'x-device-secret': k }, { 'x-device-secret': 'kurz' }])
    assert.equal((await post(h)).status, 401, JSON.stringify(h))
  assert.equal(seen.length, 1)
})

test('Panel-Releases: größerer Slot, getrennt vom Sparrow, Angebot nur für den Gerätetyp', async () => {
  await release('display', 'E1002', '2.1.0', 4194304)
  await release('sparrow', 'E1002', '9.0.0')
  await assert.rejects(release('display', 'E1002', '2.2.0', 4194305), e => e.code === '23514')
  await assert.rejects(release('sparrow', 'V2.0', '1.2.0', 1966081), e => e.code === '23514')
  const k = key()
  await hello(k)
  assert.equal((await report(k)).body.update, undefined, 'stable bekommt noch nichts')
  const call = (fn, ...a) => val('service_role', `select hans.${fn}(${a.map((_, i) => `$${i + 1}`)})`, a)
  assert.equal(await call('release_exists', 'display', 'E1002', '2.1'), true)
  assert.equal(await call('release_exists', 'E1002', '2.1.0'), false, 'die alte Funktion sieht nur Sparrows')
  assert.equal(await call('release_promote', 'display', 'E1002', '2.1.0'), 'ok')
  assert.equal(await call('release_promote', 'display', 'E1002', '2.1.0'), 'already')
  assert.equal(await call('release_promote', 'display', 'E1002', '3.0.0'), 'missing')
  const r = await report(k)
  assert.equal(r.body.update.version, '2.1.0')
  assert.equal(r.body.update.path, 'display/E1002/2.1.0')
})

test('Umstieg: Das bisherige Panel behält Haushalt, Raum, Verlauf, Layout und Kanal', async () => {
  const id = await hallway()
  const before = await row(id)
  await db.query(`insert into hans.measurements (device_id, measured_at, temperature) values ($1, date_trunc('second', now() - interval '1 day'), 20)`, [id])
  const history = await q('select count(*) from hans.measurements where device_id = $1', [id])
  const k = key()
  const { code } = await hello(k)
  await report(k)
  const neu = await deviceOf(k)

  for (const bad of ['ABCDEFGH', '', null]) await assert.rejects(q('select hans.takeover_legacy_display($1)', [bad]), /nichts geändert/)
  assert.equal((await row(neu)).household_id, null)
  assert.match(await q('select hans.takeover_legacy_display($1)', [code.toLowerCase()]), /^ok: Flur/)

  assert.equal(await row(neu), undefined)
  const now = await row(id)
  for (const f of ['household_id', 'room_name', 'channel', 'paired_at', 'label']) assert.deepEqual(now[f], before[f], f)
  assert.equal(now.channel, 'luki')
  assert.equal(await q('select count(*) from hans.measurements where device_id = $1', [id]), history)
  const r = await hello(k)
  assert.deepEqual([r.status, r.device_id, r.layout, r.legacy_home], ['paired', id, 2, true])
  assert.deepEqual([(await report(k)).body.paired, (await row(id)).firmware], [true, '2.0.0'])
  assert.equal(await q('select count(*) from hans.measurements where device_id = $1', [id]), history + 1)

  // Zweimal ausführen schadet nicht, der Code ist verbraucht
  await assert.rejects(q('select hans.takeover_legacy_display($1)', [code]), /nichts geändert/)
  // Zurück zur alten Firmware: Der alte Token zeigt auf dieselbe Zeile
  assert.equal((await hello('alt', true)).device_id, id)
})

test('ein Panel, das schon einem Haushalt gehört, lässt sich nicht übernehmen', async () => {
  const k = key()
  const { code } = await hello(k)
  await val(U.anna, 'select hans.claim_device($1,$2,$3,false)', [code, H.anna, 'Bad'])
  await assert.rejects(q('select hans.takeover_legacy_display($1)', [code]), /nichts geändert/)
  assert.equal((await row(await deviceOf(k))).household_id, H.anna)
})

test('nach dem Entfernen zeigt das umgestellte Panel einen neuen Code', async () => {
  const id = await hallway()
  const before = await row(id)
  await db.query('begin')
  await db.query(`update hans.household_devices set household_id = null, room_name = null, paired_at = null where id = $1`, [id])
  const again = await row(id)
  assert.equal(again.pair_code_hash, null)
  assert.equal(again.secret_hash, before.secret_hash)
  await db.query('rollback')
})

test('Rechte: nur die Service-Rolle, der Umstieg niemand über die API', async () => {
  const calls = {
    'hans.display_report($1,\'{}\'::jsonb)': true, 'hans.release_exists($1,\'a\',\'1\')': true,
    'hans.release_promote($1,\'a\',\'1\')': true, 'hans.takeover_legacy_display($1)': false,
  }
  for (const [sql, service] of Object.entries(calls)) {
    for (const who of ['anon', U.luki]) await assert.rejects(val(who, `select ${sql}`, ['x']), e => e.code === '42501', sql)
    if (service) await val('service_role', `select ${sql}`, ['x'])
    else await assert.rejects(val('service_role', `select ${sql}`, ['x']), e => e.code === '42501')
  }
})

test('Rückweg und noch einmal einspielen: Panels und Verlauf bleiben', async () => {
  const id = await hallway()
  const before = await row(id)
  await release('sparrow', 'V2.0', '1.1.0')
  await down()
  assert.deepEqual(await row(id), before)
  assert.equal(await q(`select count(*) from hans.firmware_releases where kind = 'display'`), 0)
  assert.equal(await q(`select count(*) from hans.firmware_releases where kind = 'sparrow'`), 2)
  await assert.rejects(release('display', 'E1002', '2.1.0', 1966081), e => e.code === '23514')
  assert.equal((await hello('alt', true)).status, 'paired')
  await up()
  await release('display', 'E1002', '2.1.0', 1966081)
})
