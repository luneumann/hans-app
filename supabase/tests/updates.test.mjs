// Firmware-Updates (Migration 9): Versionsvergleich, Kanäle, Angebot, Rückmeldung, Rechte.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { startDb, as, one, migration, read } from './db.mjs'
import { handle } from '../functions/device/handler.ts'

const M9 = '20261214000900_firmware_updates.sql'
const up = () => db.query(read('../migrations', M9))
const down = () => db.query(read('../rollback', M9))

let s, db
const U = {}, H = {}, D = {}

const q = async (sql, args) => one(await db.query(sql, args))
const val = (who, sql, args) => as(db, who, f => f(sql, args)).then(one)
const addUser = email => q('insert into auth.users (email) values ($1) returning id', [email])
function sparrow() {
  const secret = randomBytes(32).toString('hex')
  const name = `Sparrow ${randomBytes(2).toString('hex').toUpperCase()}`
  return { id: randomUUID(), secret, hash: createHash('sha256').update(secret).digest('hex'), name }
}
const reg = (who, h, d) => val(who, 'select hans.register_sparrow($1,$2,$3,$4,$5,false)', [h, d.id, d.hash, d.name, 'Küche'])
async function report(d, body) {
  await db.query('update hans.household_devices set last_seen_at = null where id = $1', [d.id])
  return val('service_role', 'select hans.device_report($1,$2,$3::jsonb)', [d.id, d.secret, JSON.stringify(body)])
}
const status = (firmware, hw = 'V2.0', extra = {}) => ({ status: { firmware, hw, battery_pct: 80 }, measurements: [], ...extra })
const offer = async (d, firmware, hw) => (await report(d, status(firmware, hw))).body.update?.version ?? null
const row = async d => (await db.query('select * from hans.household_devices where id = $1', [d.id])).rows[0]
let nr = 0
async function release(version, { hw = 'V2.0', luki = true, stable = false, kind = 'sparrow' } = {}) {
  await db.query(`insert into hans.firmware_releases (kind, version, hw, size, sha256, sig, path, luki_at, stable_at)
    values ($1, $2, $3, 1000, $4, $5, $6, case when $7 then now() end, case when $8 then now() end)`,
  [kind, version, hw, 'a'.repeat(64), 'M'.repeat(70) + '==', `t/${++nr}.bin`, luki, stable])
}
const clear = () => db.query('delete from hans.firmware_releases')

before(async () => {
  s = await startDb()
  db = s.db
  await s.root.query(`create schema storage; create table storage.buckets (id text primary key, name text not null,
    public boolean default false, file_size_limit bigint); grant usage on schema storage to postgres;
    grant all on storage.buckets to postgres`)
  U.luki = await addUser('luki@example.com')
  for (const n of [1, 2, 3]) await db.query(migration(n))
  H.luki = await q(`select hans.adopt_legacy_home('luki@example.com')`)
  for (const n of [4, 5, 7]) await db.query(migration(n))
  U.anna = await addUser('anna@example.com')
  H.anna = await val(U.anna, 'select hans.create_household($1)', ['Anna'])
  D.luki = sparrow(); D.anna = sparrow()
  await reg(U.luki, H.luki, D.luki)
  await reg(U.anna, H.anna, D.anna)
  await up()
})
after(() => s?.stop())

test('Versionen Teil für Teil als Zahl', async () => {
  const key = v => q('select hans.version_key($1)', [v])
  const gt = (a, b) => q('select hans.version_key($1) > hans.version_key($2)', [a, b])
  assert.equal(await gt('1.10.0', '1.9.0'), true)
  assert.equal(await gt('2.0.0', '1.99.99'), true)
  assert.equal(await gt('1.0.1', '1.0.0'), true)
  assert.equal(await gt('1.0.0', '1.0.1'), false)
  assert.deepEqual(await key('1.1'), await key('1.1.0'))
  assert.deepEqual(await key('1.2.3'), [1, 2, 3, 0])
  for (const v of ['1.0.0-dev', '', 'v1.0', '1..0', '1.2.3.4.5', ' 1.0', '1.0.', '9999999999']) assert.equal(await key(v), null, v)
})

test('Kanal: Geräte in Haushalten von Admins auf luki, alle anderen stable', async () => {
  assert.equal((await row(D.luki)).channel, 'luki')
  assert.equal((await row(D.anna)).channel, 'stable')
  assert.equal(await q(`select bool_and(channel = 'luki') from hans.household_devices where household_id = $1`, [H.luki]), true)
  const neu = sparrow()
  await reg(U.anna, H.anna, neu)
  assert.equal((await row(neu)).channel, 'stable')
})

test('Angebot: erst luki, nach der Freigabe auch stable', async () => {
  await clear()
  await release('1.1.0')
  assert.equal(await offer(D.luki, '1.0.0'), '1.1.0')
  assert.equal(await offer(D.anna, '1.0.0'), null)
  assert.equal(await val('service_role', 'select hans.release_promote($1,$2)', ['V2.0', '1.1']), 'ok')
  assert.equal(await val('service_role', 'select hans.release_promote($1,$2)', ['V2.0', '1.1.0']), 'already')
  assert.equal(await val('service_role', 'select hans.release_promote($1,$2)', ['V2.0', '9.0.0']), 'missing')
  assert.equal(await val('service_role', 'select hans.release_promote($1,$2)', ['V1.0', '1.1.0']), 'missing')
  assert.equal(await offer(D.anna, '1.0.0'), '1.1.0')
  const r = await report(D.luki, status('1.0.0'))
  assert.equal(r.http, 200)
  assert.deepEqual(r.body.update, { version: '1.1.0', hw: 'V2.0', size: 1000, sha256: 'a'.repeat(64),
    sig: 'M'.repeat(70) + '==', path: `t/${nr}.bin` })
  assert.deepEqual(Object.keys(r.body).sort(), ['ok', 'paired', 'saved', 'time', 'update'])
})

test('Angebot nur für die eigene Revision, nur neuer, das neueste', async () => {
  await clear()
  await release('1.9.0', { stable: true })
  await release('1.10.0', { stable: true })
  await release('1.11.0', { luki: false })                // noch für keinen Kanal frei
  await release('3.0.0', { hw: 'V3.0', stable: true })
  await release('4.0.0', { kind: 'display', stable: true })
  assert.equal(await offer(D.anna, '1.0.0'), '1.10.0')
  assert.equal(await offer(D.anna, '1.9.5'), '1.10.0')
  assert.equal(await offer(D.anna, '1.10.0'), null, 'gleich')
  assert.equal(await offer(D.anna, '1.10'), null, 'gleich, kürzer geschrieben')
  assert.equal(await offer(D.anna, '2.0.0'), null, 'älter')
  assert.equal(await offer(D.anna, '1.0.0', 'V1.0'), null, 'andere Revision')
  assert.equal(await offer(D.anna, '1.0.0', 'V3.0'), '3.0.0')
  assert.equal(await offer(D.anna, '1.0.0-dev'), null, 'Version nicht lesbar')
  assert.equal(await offer(D.anna, '1.0.0', '../x'), null, 'Revision ungültig')
  assert.equal((await report(D.anna, { status: { firmware: '1.0.0' }, measurements: [] })).body.update, undefined, 'ohne hw')
  assert.equal((await report(D.anna, { status: { hw: 'V2.0' }, measurements: [] })).body.update, undefined, 'ohne firmware')
  assert.equal((await report(D.anna, { firmware: '1.0.0', hw: 'V2.0', measurements: [] })).body.update.version, '1.10.0', 'oben in der Meldung')
  await assert.rejects(db.query(`insert into hans.firmware_releases (version, hw, size, sha256, sig, path)
    values ('1.10', 'V2.0', 1, $1, $2, 'x')`, ['a'.repeat(64), 'M'.repeat(70)]), e => e.code === '23505')
})

test('hw und ota werden gespeichert, ungültige ota nicht', async () => {
  await report(D.anna, status('1.1.0', 'V2.0', { ota: { version: '1.1.0', result: 'rolled_back' } }))
  let r = await row(D.anna)
  assert.deepEqual([r.firmware, r.hw, r.ota_version, r.ota_result], ['1.1.0', 'V2.0', '1.1.0', 'rolled_back'])
  assert.ok(Date.now() - r.ota_at < 60000)
  const at = r.ota_at
  await report(D.anna, status('1.1.0', 'V2.0', { ota: { version: '1.2.0', result: 'kaputt' } }))
  await report(D.anna, { status: { firmware: '1.1.0' }, ota: 'ok', measurements: [] })
  r = await row(D.anna)
  assert.deepEqual([r.hw, r.ota_version, r.ota_result, r.ota_at], ['V2.0', '1.1.0', 'rolled_back', at], 'bleibt ohne neue gültige Meldung')
  await report(D.anna, { status: { firmware: '1.2.0', hw: 'V2.0', ota: { version: '1.2.0', result: 'ok' } }, measurements: [] })
  r = await row(D.anna)
  assert.deepEqual([r.firmware, r.ota_version, r.ota_result], ['1.2.0', '1.2.0', 'ok'])
  // Fehler und Messungen wie bisher
  assert.equal((await report(D.anna, { status: { hw: 'V2.0' }, measurements: 'x' })).http, 400)
  assert.equal((await report({ ...D.anna, secret: 'f'.repeat(64) }, status('1.0.0'))).http, 401)
  assert.equal((await report(D.anna, { status: {}, measurements: [{ age_s: 0, temperature: 20 }] })).body.saved, 1)
})

test('Rechte: Releases nur für die Service-Rolle, Übersicht und Kanal nur für Admins', async () => {
  for (const who of [U.anna, U.luki, 'anon']) {
    await assert.rejects(val(who, 'select count(*) from hans.firmware_releases'), /permission denied/)
    await assert.rejects(val(who, `select hans.release_promote('V2.0','1.0.0')`), /permission denied/)
    await assert.rejects(val(who, `select hans.release_exists('V2.0','1.0.0')`), /permission denied/)
    await assert.rejects(val(who, `select hans.firmware_offer('sparrow','luki','V2.0','1.0.0')`), /permission denied/)
    await assert.rejects(val(who, `select hans.device_report($1,$2,'{}')`, [D.anna.id, D.anna.secret]), /permission denied/)
  }
  await assert.rejects(val('service_role', `select hans.firmware_offer('sparrow','luki','V2.0','1.0.0')`), /permission denied/)
  assert.equal(await q('select relrowsecurity from pg_class where oid = $1::regclass', ['hans.firmware_releases']), true)
  assert.equal(await q(`select public from storage.buckets where id = 'hans-firmware'`), false)

  const st = await as(db, U.luki, f => f('select * from hans.admin_device_status() where device_id = $1', [D.anna.id]))
  assert.deepEqual([st.rows[0].hw, st.rows[0].channel, st.rows[0].ota_result], ['V2.0', 'stable', 'ok'])
  await assert.rejects(val(U.anna, 'select count(*) from hans.admin_device_status()'), /kein Zugriff|permission/)
  await assert.rejects(val(U.anna, 'select hans.admin_set_channel($1,$2)', [D.anna.id, 'luki']), /kein Zugriff|permission/)
  await val(U.luki, 'select hans.admin_set_channel($1,$2)', [D.anna.id, 'luki'])
  assert.equal((await row(D.anna)).channel, 'luki')
  await assert.rejects(val(U.luki, 'select hans.admin_set_channel($1,$2)', [D.anna.id, 'beta']), e => e.code === '22023')
  await assert.rejects(val(U.luki, 'select hans.admin_set_channel($1,$2)', [randomUUID(), 'luki']), e => e.code === '22023')
  await val(U.luki, 'select hans.admin_set_channel($1,$2)', [D.anna.id, 'stable'])
  // Die App liest die Gerätetabelle nicht direkt
  await assert.rejects(val(U.anna, 'select channel from hans.household_devices limit 1'), /permission denied/)
})

test('Edge-Function-Hülle: Pfad wird zur signierten URL, Felder wie im Dokument', async () => {
  await clear()
  await release('1.1.0', { stable: true })
  await db.query('update hans.household_devices set last_seen_at = null where id = $1', [D.anna.id])
  const signed = []
  const call = (sign) => handle(new Request('http://x/device', {
    method: 'POST',
    headers: { 'x-device-id': D.anna.id, 'x-device-secret': D.anna.secret },
    body: JSON.stringify(status('1.0.0')),
  }), async (device, secret, body) => {
    await db.query('update hans.household_devices set last_seen_at = null where id = $1', [device])
    return val('service_role', 'select hans.device_report($1,$2,$3::jsonb)', [device, secret, JSON.stringify(body)])
  }, sign)
  const res = await call(async p => { signed.push(p); return 'https://dl.example/x?token=t' })
  const body = await res.json()
  assert.equal(res.status, 200)
  assert.deepEqual(signed, [`t/${nr}.bin`])
  assert.deepEqual(Object.keys(body.update), ['version', 'hw', 'url', 'size', 'sha256', 'sig'])
  assert.equal(body.update.url, 'https://dl.example/x?token=t')
  assert.equal(JSON.stringify(body).includes('t/'), false, 'kein Pfad ans Gerät')
  for (const sign of [async () => null, async () => { throw new Error('storage') }]) {
    const b = await (await call(sign)).json()
    assert.equal(b.ok, true)
    assert.equal('update' in b, false, 'ohne URL kein Angebot')
  }
})

test('Rückweg, danach wieder einspielbar', async () => {
  await down()
  assert.equal(await q(`select count(*) from information_schema.columns where table_schema = 'hans'
    and table_name = 'household_devices' and column_name in ('channel','hw','ota_result')`), 0)
  const r = await report(D.anna, status('1.0.0'))
  assert.deepEqual([r.http, 'update' in r.body], [200, false])
  const st = await as(db, U.luki, f => f('select * from hans.admin_device_status() limit 1'))
  assert.equal('hw' in st.rows[0], false)
  await up()
  assert.equal((await row(D.luki)).channel, 'luki')
  await down()
  await up()
})
