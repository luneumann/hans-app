// Umstieg eines alten Sparrows (Migration 12): Verlauf zum neuen, alter Eintrag weg.
// Ohne Migration 6 (Zeitplan), die ist bewusst nicht eingespielt. Was sie täglich aufruft, ist geprüft.
import { test, before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createHash, randomUUID } from 'node:crypto'
import { startDb, as, one, migration, read } from './db.mjs'

const M12 = '20261216001200_alten_sparrow_uebernehmen.sql'
const up = () => db.query(read('../migrations', M12))
const down = () => db.query(read('../rollback', M12))
const doc = read('../../docs', 'DATENBANK-EINSPIELEN.md').split('## 14.')[1].split('## Rückweg')[0]
const sqlBlocks = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)].map(m => m[1])

let s, db
const U = {}, H = {}
const q = async (sql, args) => one(await db.query(sql, args))
const val = (who, sql, args) => as(db, who, f => f(sql, args)).then(one)
const addUser = email => q('insert into auth.users (email) values ($1) returning id', [email])
const old = name => q('select device_id from hans.legacy_sparrows where sparrow_id = $1', [name])
const row = async id => (await db.query('select * from hans.household_devices where id = $1', [id])).rows[0]
const history = async id => (await db.query(
  'select measured_at, temperature from hans.measurements where device_id = $1 order by 1', [id])).rows.map(r => r.temperature)
const hours = async id => (await db.query(
  'select n, temperature_avg t from hans.measurements_hourly where device_id = $1 order by hour', [id])).rows.map(r => [r.n, r.t])
const takeover = room => q('select hans.takeover_legacy_sparrow($1)', [room])
const measure = (id, ago, t) => db.query(
  'insert into hans.measurements (device_id, measured_at, temperature) values ($1, now() - $2::interval, $3)', [id, ago, t])
const hourly = (id, ago, n, t) => db.query(`insert into hans.measurements_hourly (device_id, hour, n, temperature_avg)
  values ($1, date_trunc('hour', now() - $2::interval), $3, $4)`, [id, ago, n, t])
const seen = (id, ago) => db.query('update hans.household_devices set last_seen_at = now() - $2::interval where id = $1', [id, ago])
const sha = t => createHash('sha256').update(t).digest('hex')

// Im Test läuft alles in einer Transaktion, deshalb hier ohne as()
async function newSparrow(h, room) {
  const id = randomUUID(), secret = randomBytes(32).toString('hex')
  await db.query(`insert into hans.household_devices (id, kind, label, secret_hash, household_id, room_name, is_outdoor, paired_at, last_seen_at)
    values ($1, 'sparrow', 'Sparrow AB12', $2, $3, $4, true, now() - interval '2 days', now())`, [id, sha(secret), h, room])
  return { id, secret }
}
const snapshot = async () => (await db.query(`select
  (select jsonb_agg(d order by id) from hans.household_devices d) d, (select jsonb_agg(m order by device_id, measured_at) from hans.measurements m) m,
  (select jsonb_agg(h order by device_id, hour) from hans.measurements_hourly h) h, (select jsonb_agg(x order by device_id) from hans.display_settings x) x,
  (select jsonb_agg(l order by sparrow_id) from hans.legacy_sparrows l) l`)).rows[0]
// Bricht ab und ändert nichts
async function refuses(room, message) {
  const was = await snapshot()
  await db.query('savepoint a')
  await assert.rejects(takeover(room), e => message.test(e.message) && /nichts geändert/.test(e.message))
  await db.query('rollback to a')
  assert.deepEqual(await snapshot(), was)
}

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
  await assert.rejects(up(), /Zuerst 20261214000800/)
  await db.query('rollback')
  await db.query(migration(8))
  await assert.rejects(up(), /Zuerst 20261214000900/)
  await db.query('rollback')
  for (const n of [9, 10, 11]) await db.query(migration(n))
  U.anna = await addUser('anna@example.com')
  H.anna = await val(U.anna, 'select hans.create_household($1)', ['Anna'])
  await up()
})
after(() => s?.stop())
beforeEach(() => db.query('begin'))
afterEach(() => db.query('rollback'))

test('zweimal einspielen bricht ab, Rechte hat niemand, Prüfabfrage aus der Anleitung stimmt', async () => {
  assert.deepEqual((await db.query(sqlBlocks[0])).rows, [{ da: true, offen: false, alte_sparrows: 'Balkon, Schlafzimmer, Wohnzimmer' }])
  await db.query('rollback')
  await assert.rejects(up(), /Migration 12 ist schon eingespielt/)
  await db.query('rollback')
  for (const who of ['anon', U.luki, 'service_role'])
    await assert.rejects(val(who, `select hans.takeover_legacy_sparrow('Balkon')`), e => e.code === '42501')
})

test('Verlauf wandert, alter Eintrag weg, Gerät meldet weiter: Befehl aus der Anleitung', async () => {
  const alt = await old('balcony'), living = await old('living')
  const { id: neu, secret } = await newSparrow(H.luki, 'Balkon')
  await measure(alt, '3 days', 1); await measure(alt, '3 hours', 2); await measure(living, '3 hours', 9)
  await measure(neu, '1 hour', 3)
  await hourly(alt, '50 days', 12, 5); await hourly(living, '50 days', 12, 9)
  await seen(alt, '2 hours')
  const was = await row(neu)
  assert.match(one(await db.query(sqlBlocks[1])), /^ok: Balkon hat den alten Verlauf, 2 Messungen und 1 Stundenwerte$/)
  assert.deepEqual(await history(neu), [1, 2, 3])
  assert.deepEqual(await hours(neu), [[12, 5]])
  assert.deepEqual([was.channel, (await row(alt))?.channel], ['stable', undefined])
  assert.deepEqual(await row(neu), { ...was, channel: 'luki' }, 'ID, Schlüssel, Raum und Koppelzeit bleiben, der Update-Kanal zieht mit um')
  assert.equal(await row(alt), undefined)
  assert.equal(await q('select count(*) from hans.measurements where device_id = $1', [alt]), 0)
  assert.deepEqual([await history(living), await hours(living)], [[9], [[12, 9]]])
  await db.query(`insert into hans.sensor_readings (sparrow_id, metric, value) values ('balcony', 'temperature', 7), ('living', 'temperature', 8)`)
  assert.deepEqual([await history(neu), await history(living)], [[1, 2, 3], [9, 8]], 'alte Firmware am Balkon stört niemanden')
  await seen(neu, '5 minutes')
  const r = await q('select hans.device_report($1,$2,$3)', [neu, secret, { measurements: [{ age_s: 0, temperature: 4 }] }])
  assert.deepEqual([r.http, r.body.saved], [200, 1])
  await refuses('Balkon', /^0 alte Sparrows/)
})

test('Überschneidung: gleiche Zeit zählt einmal und der neue gilt, Lücken füllt der alte', async () => {
  const alt = await old('balcony')
  const { id: neu } = await newSparrow(H.luki, 'Balkon')
  await measure(alt, '10 hours', 1)
  await measure(alt, '9 hours', 2); await measure(neu, '9 hours', 20)                // gleicher Zeitpunkt
  await measure(alt, '8 hours 2 minutes', 3); await measure(neu, '8 hours', 30)      // versetzt
  await measure(alt, '7 hours', 4)                                                    // der neue war kurz weg
  await measure(neu, '6 hours', 50)
  await hourly(alt, '50 days', 12, 1); await hourly(neu, '50 days', 12, 10); await hourly(alt, '51 days', 12, 2)
  await seen(alt, '7 hours')
  await takeover('Balkon')
  assert.deepEqual(await history(neu), [1, 20, 30, 4, 50])
  assert.deepEqual(await hours(neu), [[12, 2], [12, 10]])
})

test('Panel: gleiche Spalte, andere Panels unverändert', async () => {
  const [alt, living, bedroom] = [await old('balcony'), await old('living'), await old('bedroom')]
  const { id: neu } = await newSparrow(H.luki, 'Balkon')
  await measure(neu, '1 hour', 3)
  const panel = rooms => q(`with d as (insert into hans.household_devices (kind, label, household_id, room_name)
    values ('display', 'P', $1, 'Flur') returning id) insert into hans.display_settings (device_id, rooms) select id, $2 from d returning device_id`, [H.luki, rooms])
  const cases = [[[living, alt, bedroom], [living, neu, bedroom]], [[alt], [neu]], [[alt, living, neu], [neu, living]],
    [[neu, living], [neu, living]], [[living, bedroom], [living, bedroom]], [[], []]]
  const ids = []
  for (const [rooms] of cases) ids.push(await panel(rooms))
  await takeover('Balkon')
  for (const [i, [, want]] of cases.entries())
    assert.deepEqual(await q('select rooms::text[] from hans.display_settings where device_id = $1', [ids[i]]), want, `Fall ${i}`)
})

test('Nicht eindeutig oder falscher Haushalt: Abbruch ohne Änderung', async () => {
  const living = await old('living')
  await measure(await old('balcony'), '1 day', 1)
  for (const name of ['Keller', '', null, 'Flur']) await refuses(name, /^0 alte Sparrows/)
  const anna = await newSparrow(H.anna, 'Balkon')
  await measure(anna.id, '1 hour', 1)
  await refuses('Balkon', /^0 neue Sparrows/)
  const a = await newSparrow(H.luki, 'Balkon')
  const b = await newSparrow(H.luki, 'balkon ')
  for (const x of [a, b]) await measure(x.id, '1 hour', 1)
  await refuses('Balkon', /^2 neue Sparrows/)
  await db.query('update hans.household_devices set room_name = $2 where id = $1', [b.id, 'Keller'])
  await db.query('update hans.household_devices set room_name = $2 where id = $1', [living, 'Balkon'])
  await refuses('Balkon', /^2 alte Sparrows/)
  await db.query('update hans.household_devices set room_name = $2 where id = $1', [living, 'Wohnzimmer'])
  assert.match(await takeover(' BALKON '), /^ok/)
  assert.deepEqual([await history(a.id), await history(anna.id), await history(b.id)], [[1, 1], [1], [1]])
})

test('Alter meldet noch oder neuer noch nicht: Abbruch ohne Änderung', async () => {
  const alt = await old('balcony')
  const { id: neu } = await newSparrow(H.luki, 'Balkon')
  await refuses('Balkon', /neue Sparrow hat/) // noch keine Messung
  await measure(neu, '1 hour', 3)
  await db.query(`insert into hans.sensor_readings (sparrow_id, metric, value) values ('balcony', 'temperature', 7)`)
  await refuses('Balkon', /alte Sparrow hat sich/)
  await seen(alt, '29 minutes')
  await refuses('Balkon', /alte Sparrow hat sich/)
  await seen(alt, '31 minutes'); await seen(neu, '40 minutes')
  await refuses('Balkon', /neue Sparrow hat/)
  await seen(neu, '1 minute')
  assert.match(await takeover('Balkon'), /^ok/)
})

test('Verdichtung vorher und nachher: nichts geht verloren', async () => {
  const alt = await old('balcony')
  const { id: neu } = await newSparrow(H.luki, 'Balkon')
  for (const [ago, t] of [['50 days', 1], ['40 days', 2], ['3 days', 3]]) await measure(alt, ago, t)
  await measure(neu, '1 hour', 4)
  await db.query('select * from hans.compact_measurements(false)')
  await takeover('Balkon')
  assert.deepEqual([await hours(neu), await history(neu)], [[[1, 1], [1, 2]], [3, 4]])
  await measure(neu, '45 days', 5) // wie bei einem Umstieg vor der ersten Verdichtung
  await db.query('select * from hans.compact_measurements(false)')
  assert.deepEqual([await hours(neu), await history(neu)], [[[1, 1], [1, 5], [1, 2]], [3, 4]])
})

test('Rückweg und noch einmal einspielen: übernommener Verlauf bleibt', async () => {
  const { id: neu } = await newSparrow(H.luki, 'Balkon')
  await measure(await old('balcony'), '1 day', 1); await measure(neu, '1 hour', 2)
  await takeover('Balkon')
  await db.query('commit')
  await down()
  assert.equal(await q(`select to_regprocedure('hans.takeover_legacy_sparrow(text)')`), null)
  assert.deepEqual(await history(neu), [1, 2])
  await up()
  await assert.rejects(takeover('Balkon'), /^error: 0 alte Sparrows/)
})

test('gleichzeitige Spiegelung des alten Sparrows: wartet und bricht nichts', async () => {
  await db.query('rollback')
  const { id: neu } = await newSparrow(H.luki, 'Schlafzimmer')
  await measure(neu, '1 hour', 2)
  const other = await s.connect()
  await db.query('begin')
  await takeover('Schlafzimmer')
  const late = other.query(`insert into hans.sensor_readings (sparrow_id, metric, value) values ('bedroom', 'temperature', 7) returning id`)
  await new Promise(r => setTimeout(r, 200))
  await db.query('commit')
  assert.equal((await late).rowCount, 1, 'die alte Tabelle nimmt den Wert weiter an')
  assert.deepEqual(await history(neu), [2])
})
