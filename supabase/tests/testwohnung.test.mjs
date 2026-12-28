// Testwohnung für die Store-Prüfer (supabase/testwohnung.sql).
// Ohne Migration 6, die ist bewusst nicht eingespielt.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startDb, as, one, migration, migrations, read } from './db.mjs'

const SQL = read('../testwohnung.sql')
const MAIL = 'pruefer@example.com'
let s, db
const U = {}
const q = async (sql, args) => one(await db.query(sql, args))
const val = (who, sql, args) => as(db, who, f => f(sql, args)).then(one)
const rows = (who, sql, args) => as(db, who, f => f(sql, args)).then(r => r.rows)
const addUser = email => q('insert into auth.users (email) values ($1) returning id', [email])
/** Antwort der Kontrollabfrage am Ende */
const run = async (mail = MAIL) => (await db.query(SQL.replace("'PRUEFER-ADRESSE'", `'${mail}'`))).at(-1).rows
const fails = async (mail, text) => { await assert.rejects(run(mail), text); await db.query('rollback') }
const homes = who => rows(who, 'select id, name from hans.households')
/** Alles außer der Testwohnung */
const others = async () => JSON.stringify(await Promise.all([
  `select * from hans.households where name <> 'Testwohnung' order by id`,
  `select m.* from hans.household_members m join hans.households h on h.id = m.household_id where h.name <> 'Testwohnung' order by 1, 2`,
  `select * from hans.household_devices where label not like 'Testgerät%' order by id`,
  `select m.* from hans.measurements m join hans.household_devices d on d.id = m.device_id where d.label not like 'Testgerät%' order by 1, 2`,
].map(x => db.query(x).then(r => r.rows))))
let before0

before(async () => {
  s = await startDb()
  db = s.db
  // Wie bei Supabase. In deutscher Zeit fehlt oder doppelt sich um die Zeitumstellung eine Stunde Verlauf.
  await db.query(`set timezone to 'UTC'`)
  U.luki = await addUser('luki@example.com')
  for (const n of [1, 2, 3]) await db.query(migration(n))
  await db.query(`select hans.adopt_legacy_home('luki@example.com')`)
  await s.root.query(`create schema storage; create table storage.buckets (id text primary key, name text not null,
    public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security; alter table storage.objects owner to postgres; grant usage, create on schema storage to postgres;
    grant all on storage.buckets to postgres`)
  for (let n = 4; n <= migrations.length; n++) if (n !== 6 && n !== 14) await db.query(migration(n))
  U.anna = await addUser('anna@example.com')
  await val(U.anna, 'select hans.create_household($1)', ['Anna'])
  await db.query(`insert into hans.measurements (device_id, measured_at, temperature)
    select id, now(), 20 from hans.household_devices`)
  before0 = await others()
})
after(() => s?.stop())

test('im Repo steht nur der Platzhalter', () => {
  assert.equal(SQL.match(/PRUEFER-ADRESSE'/g).length, 1)
  assert.doesNotMatch(SQL, /@/)
})

test('ohne Konto, mit stehen gelassenem Platzhalter oder für Luki selbst bricht es ab', async () => {
  await fails('PRUEFER-ADRESSE', /Kein Konto/)
  await fails('niemand@example.com', /Kein Konto/)
  await fails('luki@example.com', /Admin-Konto/)
  assert.equal(await others(), before0)
  assert.equal(await q(`select count(*) from hans.households where name = 'Testwohnung'`), 0)
})

test('legt Testwohnung mit zwei Sparrows und frischem Verlauf an', async () => {
  U.p = await addUser(MAIL)
  const out = await run(' Pruefer@Example.com')
  assert.deepEqual(out.map(r => [r.haushalt, r.raum]).sort(), [['Testwohnung', 'Balkon'], ['Testwohnung', 'Wohnzimmer']])
  assert.deepEqual((await homes(U.p)).map(h => h.name), ['Testwohnung'])
  const devices = await rows(U.p, 'select id, kind, removable from hans.household_devices')
  assert.deepEqual(devices.map(d => [d.kind, d.removable]), [['sparrow', true], ['sparrow', true]])
  // Heute, in einem Monat und in 89 Tagen: immer ein Wert, der höchstens 15 Minuten alt ist
  for (const { id } of devices) for (const days of [0, 30, 89]) {
    const age = await q(`select extract(epoch from now() + $2 * interval '1 day' - max(measured_at))::float8 from hans.measurements
      where device_id = $1 and measured_at <= now() + $2 * interval '1 day'`, [id, days])
    assert.ok(age >= 0 && age <= 900, `${days}: ${age}`)
  }
  const [w] = (await db.query(`select min(temperature) lo, max(temperature) hi, min(humidity) rlo, max(humidity) rhi, count(*) n
    from hans.measurements m join hans.household_devices d on d.id = m.device_id where d.label like 'Testgerät%'`)).rows
  assert.ok(w.lo > 3 && w.hi < 24 && w.rlo > 35 && w.rhi < 90, JSON.stringify(w))
  assert.equal(w.n, 2 * (97 * 96 + 1))
})

test('noch einmal: ein Haushalt, zwei Geräte, auch nach Umbenennen und Entfernen', async () => {
  const [{ id }] = await homes(U.p)
  await val(U.p, 'select hans.rename_household($1,$2)', [id, 'Umbenannt'])
  const [d] = await rows(U.p, 'select id from hans.household_devices')
  await val(U.p, 'select hans.remove_device($1)', [d.id])
  await run()
  assert.deepEqual(await homes(U.p), [{ id, name: 'Testwohnung' }])
  assert.equal(await q(`select count(*) from hans.household_devices where label like 'Testgerät%'`), 2)
  assert.equal(await q(`select count(*) from hans.households where name = 'Umbenannt'`), 0)
})

test('Konto löschen räumt alles weg, danach geht es mit neuem Konto von vorn', async () => {
  await val(U.p, 'select hans.delete_my_account()')
  assert.equal(await q('select count(*) from auth.users where email = $1', [MAIL]), 0)
  assert.equal(await q(`select count(*) from hans.households where name = 'Testwohnung'`), 0)
  assert.equal(await q(`select count(*) from hans.measurements m join hans.household_devices d on d.id = m.device_id where d.label like 'Testgerät%'`), 0)
  await fails(MAIL, /Kein Konto/)
  U.p = await addUser(MAIL)
  assert.equal((await run()).length, 2)
  assert.deepEqual((await homes(U.p)).map(h => h.name), ['Testwohnung'])
  assert.equal(await q(`select count(*) from hans.household_devices where label like 'Testgerät%'`), 2)
})

test('alle anderen Haushalte bleiben unberührt, Fremde sehen die Testwohnung nicht', async () => {
  assert.equal(await others(), before0)
  for (const who of [U.luki, U.anna]) assert.ok(!(await homes(who)).some(h => h.name === 'Testwohnung'))
})
