// Entfernen sperren (Migration 11): Geräte ohne eigenen Schlüssel bleiben, alle anderen wie bisher.
// Ohne Migration 6, die ist bewusst nicht eingespielt.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { startDb, as, one, migration, read } from './db.mjs'

const M11 = '20261216001100_entfernen_sperren.sql'
const up = () => db.query(read('../migrations', M11))
const down = () => db.query(read('../rollback', M11))

let s, db
const U = {}, H = {}
const q = async (sql, args) => one(await db.query(sql, args))
const val = (who, sql, args) => as(db, who, f => f(sql, args)).then(one)
const addUser = email => q('insert into auth.users (email) values ($1) returning id', [email])
const key = () => randomBytes(32).toString('hex')
const hello = (secret, legacy = false) => val('service_role', 'select hans.display_hello($1,null,$2)', [secret, legacy])
const old = name => q('select device_id from hans.legacy_sparrows where sparrow_id = $1', [name])
const row = async id => (await db.query('select * from hans.household_devices where id = $1', [id])).rows[0]
const remove = (who, id) => val(who, 'select hans.remove_device($1)', [id])
const removable = (who, id) => as(db, who, f => f('select removable from hans.household_devices where id = $1', [id])).then(r => r.rows.map(x => x.removable))
const history = id => q('select count(*) from hans.measurements where device_id = $1', [id])
const denied = p => assert.rejects(p, e => e.code === '42501')
const locked = p => assert.rejects(p, e => e.code === '22023' && /alte Firmware/.test(e.message))
async function newSparrow(who, h) {
  const { rows: [{ id }] } = await db.query('select gen_random_uuid() id')
  const r = await val(who, 'select hans.register_sparrow($1,$2,$3,$4,$5,false)', [h, id, randomBytes(32).toString('hex'), 'Sparrow AB12', 'Küche'])
  assert.equal(r.status, 'ok')
  return id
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
  for (const n of [4, 5, 7, 8, 9, 10]) await db.query(migration(n))
  U.anna = await addUser('anna@example.com')
  H.anna = await val(U.anna, 'select hans.create_household($1)', ['Anna'])
  for (const n of ['living', 'hallway'])
    await db.query('insert into hans.measurements (device_id, measured_at, temperature) values ($1, now(), 21)', [await old(n)])
  await up()
})
after(() => s?.stop())

test('zweimal einspielen bricht ab und ändert nichts', async () => {
  await assert.rejects(up(), /Migration 11 ist schon eingespielt/)
  await db.query('rollback')
})

test('alte Sparrows und das alte Panel: Nein, und der Server lehnt ab, ohne etwas zu löschen', async () => {
  for (const n of ['living', 'bedroom', 'balcony', 'hallway']) {
    const id = await old(n)
    const [before, rows] = [await row(id), await history(id)]
    assert.deepEqual(await removable(U.luki, id), [false], n)
    await locked(remove(U.luki, id))
    assert.deepEqual(await row(id), before)
    assert.equal(await history(id), rows)
  }
  assert.equal(await history(await old('living')), 1)
})

test('Alten Sparrow nach dem Umstieg löschen: Befehl aus DATENBANK-EINSPIELEN.md, Schritt 14', async () => {
  const sql = read('../../docs', 'DATENBANK-EINSPIELEN.md').match(/delete from hans\.household_devices[\s\S]*?;/)[0]
  const id = await old('balcony')
  await db.query('insert into hans.measurements (device_id, measured_at, temperature) values ($1, now(), 5)', [id])
  const neu = await newSparrow(U.luki, H.luki)
  await val(U.luki, 'select hans.update_device($1,$2,true)', [neu, 'Balkon'])
  await db.query('begin')
  assert.deepEqual((await db.query(sql)).rows, [{ room_name: 'Balkon' }])
  assert.equal(await row(id), undefined)
  assert.equal(await history(id), 0)
  assert.ok(await row(neu))
  assert.ok(await row(await old('living')))
  await db.query('rollback')
  await val(U.luki, 'select hans.remove_device($1)', [neu])
})

test('Geräte mit eigenem Schlüssel: Ja, Entfernen und neu Hinzufügen wie bisher', async () => {
  const sparrow = await newSparrow(U.anna, H.anna)
  const k = key()
  const { code } = await hello(k)
  const { device_id: panel } = await val(U.anna, 'select hans.claim_device($1,$2,$3,false)', [code, H.anna, 'Bad'])
  for (const id of [sparrow, panel]) {
    await db.query('insert into hans.measurements (device_id, measured_at, temperature) values ($1, now(), 21)', [id])
    assert.deepEqual(await removable(U.anna, id), [true])
    await remove(U.anna, id)
    const d = await row(id)
    assert.deepEqual([d.household_id, d.room_name, d.removable], [null, null, true])
    assert.equal(await history(id), 0)
  }
  const again = await hello(k)
  assert.equal((await val(U.anna, 'select hans.claim_device($1,$2,$3,false)', [again.code, H.anna, 'Bad'])).status, 'ok')
})

test('Rechte: nur der eigene Haushalt sieht Ja oder Nein, der Schlüssel bleibt geheim', async () => {
  const id = await old('living')
  assert.deepEqual(await removable(U.anna, id), [])
  await denied(removable('anon', id))
  await denied(val(U.luki, 'select secret_hash from hans.household_devices limit 1'))
  await assert.rejects(val(U.luki, 'update hans.household_devices set removable = true'), /can only be updated to DEFAULT/)
  // Fremde erfahren auch über die Ablehnung nichts
  await denied(remove(U.anna, id))
  await denied(remove(U.anna, '00000000-0000-0000-0000-000000000000'))
  await denied(remove('anon', id))
  const guest = await addUser('gast@example.com')
  await db.query(`insert into hans.household_members (household_id, user_id, role) values ($1, $2, 'member')`, [H.luki, guest])
  assert.deepEqual(await removable(guest, id), [false])
  await denied(remove(guest, id))
  await db.query('delete from auth.users where id = $1', [guest])
})

test('Rückweg und noch einmal einspielen: Geräte und Verlauf bleiben', async () => {
  const id = await old('bedroom')
  const { removable: _, ...before } = await row(id)
  await down()
  assert.deepEqual(await row(id), before)
  await assert.rejects(removable(U.luki, id), e => e.code === '42703', 'so erkennt die App die fehlende Migration')
  await remove(U.luki, id)
  assert.equal(await row(id), undefined, 'wie vor der Migration')
  await up()
  await locked(remove(U.luki, await old('living')))
})

test('nach dem Umstieg des Panels geht Entfernen von selbst wieder', async () => {
  const id = await old('hallway'), k = key()
  const { code } = await hello(k)
  await q('select hans.takeover_legacy_display($1)', [code])
  assert.deepEqual(await removable(U.luki, id), [true])
  await remove(U.luki, id)
  assert.equal((await row(id)).household_id, null)
})

test('Bestand: Austreten als Letzter und Konto löschen gehen an der Sperre vorbei', async () => {
  const id = await old('living')
  assert.equal(await history(id), 1)
  await db.query('begin')
  await db.query('delete from auth.users where id = $1', [U.luki])
  assert.equal((await row(id)).household_id, null)
  assert.equal(await history(id), 0)
  await db.query('rollback')
  await val(U.luki, 'select hans.leave_household($1)', [H.luki])
  assert.equal((await row(id)).household_id, null)
  assert.equal(await history(id), 0)
})
