// Displays je Haushalt (Migration 8). Ohne Migration 6, die ist bewusst nicht eingespielt.
// Alles läuft dreimal: ohne Migration 9 (Firmware-Updates), mit 9 danach und mit 9 davor.
import { test, before, after, describe } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { startDb, as, one, migration, rollback } from './db.mjs'

for (const order of [[8], [8, 9], [9, 8]]) describe(`Reihenfolge ${order.join(' vor ')}`, () => {
  let s, db
  const U = {}
  const H = {}

  const q = async (sql, args) => one(await db.query(sql, args))
  const val = (who, sql, args) => as(db, who, f => f(sql, args)).then(one)
  const addUser = email => q('insert into auth.users (email) values ($1) returning id', [email])
  const key = () => randomBytes(32).toString('hex')
  const hello = (secret, { battery = null, legacy = false } = {}) =>
    val('service_role', 'select hans.display_hello($1,$2,$3)', [secret, battery, legacy])
  const claim = (who, code, h, room = 'Flur') =>
    val(who, 'select hans.claim_device($1,$2,$3,false)', [code, h, room])
  const setDisplay = (who, d, layout, rooms = []) =>
    val(who, 'select hans.set_display($1,$2::smallint,$3::uuid[])', [d, layout, rooms])
  const deviceOf = secret => q(`select id from hans.household_devices where secret_hash = hans.sha256_hex($1)`, [secret])
  const denied = p => assert.rejects(p, e => e.code === '42501')
  const invalid = p => assert.rejects(p, e => e.code === '22023')

  before(async () => {
    s = await startDb()
    db = s.db
    U.luki = await addUser('luki@example.com')
    for (const n of [1, 2, 3]) await db.query(migration(n))
    H.luki = await q(`select hans.adopt_legacy_home('luki@example.com')`)
    await s.root.query(`create schema storage; create table storage.buckets (id text primary key, name text not null,
      public boolean default false, file_size_limit bigint); grant usage on schema storage to postgres;
      grant all on storage.buckets to postgres`)
    for (const n of [4, 5, 7, ...order]) await db.query(migration(n))
    for (const n of ['anna', 'carl']) {
      U[n] = await addUser(`${n}@example.com`)
      H[n] = await val(U[n], 'select hans.create_household($1)', [n])
    }
    U.ben = await addUser('ben@example.com')
    const { token } = await val(U.anna, 'select hans.create_invite($1,$2)', [H.anna, 'Ben'])
    await val(U.ben, 'select hans.redeem_invite($1)', [token])
  })
  after(() => s?.stop())

  test('Lukis bisheriges Panel läuft nach dem Einspielen weiter, mit Layout 2', async () => {
    const r = await hello('irgendwas', { legacy: true, battery: 80 })
    assert.equal(r.status, 'paired')
    assert.equal(r.household_id, H.luki)
    assert.equal(r.layout, 2)
    assert.deepEqual(r.rooms, [])
    assert.equal(r.legacy_home, true)
    assert.equal(await q(`select battery_pct from hans.household_devices where id = $1`, [r.device_id]), 80)
  })

  test('neues Panel bekommt einen Code, der stabil bleibt und nur als Hash liegt', async () => {
    const k = key()
    const a = await hello(k)
    assert.equal(a.status, 'unpaired')
    assert.match(a.code, /^[A-HJ-NP-Z2-9]{8}$/)
    assert.deepEqual(await hello(k), a)
    const row = (await db.query(`select * from hans.household_devices where id = $1`, [await deviceOf(k)])).rows[0]
    assert.equal(row.kind, 'display')
    assert.equal(row.household_id, null)
    assert.equal(row.pair_code_hash, await q('select hans.sha256_hex($1)', [a.code]))
    assert.ok(!JSON.stringify(row).includes(a.code))
    assert.ok(!JSON.stringify(row).includes(k))
  })

  test('falsche Schlüssel: kein Eintrag, alter Weg nur mit legacy', async () => {
    const before = await q('select count(*) from hans.household_devices')
    for (const bad of [null, '', 'abc', key().toUpperCase(), key() + '0'])
      assert.equal((await hello(bad)).status, 'unknown')
    assert.equal(await q('select count(*) from hans.household_devices'), before)
  })

  test('mit dem Code ordnet der Besitzer zu, danach ist der Code verbraucht', async () => {
    const k = key()
    const { code } = await hello(k)
    await denied(claim(U.ben, code, H.anna))
    const r = await claim(U.anna, code.toLowerCase().replace(/(....)/, '$1-'), H.anna, 'Flur')
    assert.equal(r.status, 'ok')
    assert.equal(r.kind, 'display')
    const p = await hello(k)
    assert.equal(p.status, 'paired')
    assert.equal(p.household_id, H.anna)
    assert.equal(p.layout, 1)
    assert.equal(p.legacy_home, false)
    assert.equal((await claim(U.carl, code, H.carl)).status, 'unknown')

    // Entfernt: neuer Code, der alte passt nicht mehr
    await val(U.anna, 'select hans.remove_device($1)', [p.device_id])
    const again = await hello(k)
    assert.equal(again.status, 'unpaired')
    assert.notEqual(again.code, code)
    assert.equal((await claim(U.carl, code, H.carl)).status, 'unknown')
    assert.equal((await claim(U.carl, again.code, H.carl)).status, 'ok')
    assert.equal((await hello(k)).household_id, H.carl)
  })

  test('Layout und Räume: nur der Besitzer, nur eigene Sparrows, höchstens drei', async () => {
    const k = key()
    await claim(U.anna, (await hello(k)).code, H.anna)
    const d = await deviceOf(k)
    const sp = []
    for (const room of ['Küche', 'Bad', 'Balkon', 'Keller']) {
      sp.push(await q(`insert into hans.household_devices (kind, label, household_id, room_name, is_outdoor, paired_at)
        values ('sparrow', $1, $2, $1, $3, now()) returning id`, [room, H.anna, room === 'Balkon']))
    }
    const fremd = await q(`insert into hans.household_devices (kind, label, household_id, room_name, is_outdoor, paired_at)
      values ('sparrow', 'Fremd', $1, 'Fremd', false, now()) returning id`, [H.carl])

    await setDisplay(U.anna, d, 1, sp.slice(0, 3))
    assert.deepEqual((await hello(k)).rooms, sp.slice(0, 3))
    await setDisplay(U.anna, d, 2)
    assert.equal((await hello(k)).layout, 2)

    await denied(setDisplay(U.ben, d, 1))
    await denied(setDisplay(U.carl, d, 1))
    await invalid(setDisplay(U.anna, d, 3))
    await invalid(setDisplay(U.anna, d, 1, sp))
    await invalid(setDisplay(U.anna, d, 1, [sp[0], sp[0]]))
    await invalid(setDisplay(U.anna, d, 1, [fremd]))
    await invalid(setDisplay(U.anna, d, 1, [d]))

    // Lesen: Mitglieder ja, andere nicht
    const read = who => as(db, who, f => f('select count(*) from hans.display_settings where device_id = $1', [d])).then(one)
    assert.equal(await read(U.ben), 1)
    assert.equal(await read(U.carl), 0)
    await denied(as(db, U.anna, f => f('update hans.display_settings set layout = 1')))
    await denied(as(db, 'anon', f => f('select 1 from hans.display_settings')))

    // Wechselt das Display den Haushalt, sind Layout und Räume weg
    await val(U.anna, 'select hans.remove_device($1)', [d])
    assert.equal(await q('select count(*) from hans.display_settings where device_id = $1', [d]), 0)
  })

  test('display_hello ist nur für die Service-Rolle', async () => {
    await denied(val(U.anna, 'select hans.display_hello($1)', [key()]))
    await denied(val('anon', 'select hans.display_hello($1)', [key()]))
  })

  test('nach dem Bild nimmt device_report sofort eine Messung an', async () => {
    const k = key()
    await claim(U.carl, (await hello(k)).code, H.carl)
    await hello(k)
    const r = await val('service_role', 'select hans.device_report($1,$2,$3::jsonb)', [await deviceOf(k), k,
      JSON.stringify({ status: { battery_pct: 70 }, measurements: [{ age_s: 0, temperature: 21 }] })])
    assert.equal(r.http, 200)
  })

  test('lange stille, nie zugeordnete Panels verschwinden, zugeordnet gewesene behalten ihre Runde', async () => {
    const neu = key(), alt = key()
    await hello(neu)
    await claim(U.carl, (await hello(alt)).code, H.carl)
    await val(U.carl, 'select hans.remove_device($1)', [await deviceOf(alt)])
    await db.query(`update hans.household_devices set image_at = now() - interval '31 days'
      where secret_hash in (hans.sha256_hex($1), hans.sha256_hex($2))`, [neu, alt])
    await hello(key())
    const there = k => q('select count(*) from hans.household_devices where secret_hash = hans.sha256_hex($1)', [k])
    assert.deepEqual([await there(neu), await there(alt)], [0, 1])
  })

  test('Migration 9 bleibt unberührt: Funktionen und Spalten von dort sind noch da', { skip: !order.includes(9) }, async () => {
    const src = await q(`select prosrc from pg_proc where oid = 'hans.device_report(uuid,text,jsonb)'::regprocedure`)
    assert.match(src, /firmware_offer/)
    const { rows } = await db.query(`select pg_get_function_result('hans.admin_device_status()'::regprocedure) r`)
    assert.match(rows[0].r, /ota_result/)
  })

  test('zweites Ausführen bricht ab und ändert nichts', async () => {
    const d = (await hello(null, { legacy: true })).device_id
    await setDisplay(U.luki, d, 1)
    await assert.rejects(db.query(migration(8)), /schon eingespielt/)
    await db.query('rollback')
    assert.equal((await hello(null, { legacy: true })).layout, 1)
  })

  test('Bremse gegen Fluten: höchstens 30 neue Panels je Stunde', async () => {
    const fresh = await q(`select count(*) from hans.household_devices where kind = 'display'
      and household_id is null and created_at > now() - interval '1 hour'`)
    for (let i = fresh; i < 30; i++) assert.equal((await hello(key())).status, 'unpaired')
    assert.equal((await hello(key())).status, 'busy')
  })

  test('Rückweg und erneutes Einspielen', async () => {
    await db.query(rollback(8))
    assert.equal(await q(`select to_regclass('hans.display_settings') is null`), true)
    await db.query(migration(8))
    assert.equal((await hello('x', { legacy: true })).layout, 2)
  })
})
