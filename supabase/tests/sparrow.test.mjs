// Anmeldung selbst erzeugter Sparrows (Migration 7). Hier mit Migration 6, in haushalte.test.mjs ohne.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { startDb, as, one, migration, rollback } from './db.mjs'

let s, db
const U = {} // anna (Besitzerin), ben (Mitglied bei Anna), carl (Besitzer), luki (Admin)
const H = {}

const q = async (sql, args) => one(await db.query(sql, args))
const val = (who, sql, args, client = db) => as(client, who, f => f(sql, args)).then(one)
const addUser = email => q('insert into auth.users (email) values ($1) returning id', [email])
/** Neues Konto mit eigenem Haushalt, damit Bremse und Obergrenze andere Tests nicht stören */
async function home(name) {
  const u = await addUser(`${name}@example.com`)
  return { u, h: await val(u, 'select hans.create_household($1)', [name]) }
}
/** Ein Sparrow, wie ihn die Firmware erzeugt */
function sparrow(name = 'Sparrow A3F2') {
  const secret = randomBytes(32).toString('hex')
  return { id: randomUUID(), secret, hash: createHash('sha256').update(secret).digest('hex'), name }
}
const reg = (who, h, d, { room = 'Küche', outdoor = false, client } = {}) =>
  val(who, 'select hans.register_sparrow($1,$2,$3,$4,$5,$6)', [h, d.id, d.hash, d.name, room, outdoor], client)
const status = (...a) => reg(...a).then(r => r.status)
const remove = (who, d) => val(who, 'select hans.remove_device($1)', [d.id])
const row = async d => (await db.query('select * from hans.household_devices where id = $1', [d.id])).rows[0]
const report = (d, secret = d.secret) => val('service_role', 'select hans.device_report($1,$2,$3::jsonb)',
  [d.id, secret, JSON.stringify({ measurements: [{ age_s: 0, temperature: 21 }, { age_s: 3600, temperature: 5 }] })])
const fails = u => q('select coalesce(max(cardinality(fails)), 0) from hans.code_attempts where user_id = $1', [u])
const ok = d => ({ status: 'ok', device_id: d.id, kind: 'sparrow' })
const denied = p => assert.rejects(p, e => e.code === '42501')
const invalid = p => assert.rejects(p, e => e.code === '22023')

before(async () => {
  s = await startDb()
  db = s.db
  await s.root.query(`create schema cron; grant usage on schema cron to postgres;
    create function cron.schedule(text, text, text) returns bigint language sql as 'select 1::bigint'`)
  U.luki = await addUser('luki@example.com')
  for (const n of [1, 2, 3]) await db.query(migration(n))
  await db.query(`select hans.adopt_legacy_home('luki@example.com')`)
  for (const n of [4, 5, 6, 7]) await db.query(migration(n))
  for (const n of ['anna', 'carl']) ({ u: U[n], h: H[n] } = await home(n))
  U.ben = await addUser('ben@example.com')
  const { token } = await val(U.anna, 'select hans.create_invite($1,$2)', [H.anna, 'Ben'])
  await val(U.ben, 'select hans.redeem_invite($1)', [token])
})
after(() => s?.stop())

test('anmelden, danach nimmt device_report mit dem passenden Schlüssel an', async () => {
  const d = sparrow()
  assert.equal((await report(d)).http, 401)
  assert.deepEqual(await reg(U.anna, H.anna, d, { room: '  Balkon ', outdoor: true }), ok(d))
  const r = await row(d)
  assert.equal(r.secret_hash, await q('select hans.sha256_hex($1)', [d.secret]))
  assert.deepEqual([r.kind, r.label, r.household_id, r.room_name, r.is_outdoor, r.registered_by],
    ['sparrow', d.name, H.anna, 'Balkon', true, U.anna])
  assert.ok(Date.now() - r.paired_at < 60000)
  assert.equal((await report(d, 'f'.repeat(64))).http, 401)
  assert.equal((await report(d, d.hash)).http, 401, 'der Hash allein genügt nicht')
  const rep = await report(d)
  assert.deepEqual([rep.http, rep.body.paired, rep.body.saved], [200, true, 1])
  assert.equal(await val(U.ben, 'select temperature from hans.measurements where device_id = $1', [d.id]), 21)
})

test('draußen darf fehlen, dann gilt drinnen', async () => {
  const d = sparrow()
  await val(U.anna, 'select hans.register_sparrow($1,$2,$3,$4,$5)', [H.anna, d.id, d.hash, d.name, 'x'])
  assert.equal((await row(d)).is_outdoor, false)
  const e = sparrow()
  await reg(U.anna, H.anna, e, { outdoor: null })
  assert.equal((await row(e)).is_outdoor, false)
})

test('nur der Besitzer des Haushalts, nicht Mitglied, Fremde, Admin, Anonym oder Service', async () => {
  const d = sparrow()
  for (const who of [U.ben, U.carl, U.luki, 'anon', 'service_role']) await denied(reg(who, H.anna, d))
  for (const h of [null, randomUUID()]) await denied(reg(U.anna, h, d))
  await denied(reg(randomUUID(), H.anna, d)) // Konto gibt es nicht
  await denied(reg('', H.anna, d)) // angemeldet ohne Nutzer
  assert.equal(await row(d), undefined)
  await denied(val(U.anna, 'select registered_by from hans.household_devices'))
})

test('ID, Hash, Kurzname und Raum werden streng geprüft, ohne als Fehlversuch zu zählen', async () => {
  const d = sparrow()
  const bad = {
    id: [null, '00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff',
      '00010203-0405-1607-8809-0a0b0c0d0e0f', '00010203-0405-4607-c809-0a0b0c0d0e0f'],
    hash: [null, '', d.hash.slice(1), d.hash + '0', d.hash.toUpperCase().replace(/^./, 'A'), 'g' + d.hash.slice(1), d.hash + '\n', ' ' + d.hash],
    name: [null, '', 'Sparrow', 'Sparrow A3F', 'Sparrow A3F22', 'Sparrow a3f2', 'sparrow A3F2', 'Sparrow G000', 'Sparrow  A3F2',
      ' Sparrow A3F2', 'Sparrow A3F2\n', 'x\nSparrow A3F2'],
  }
  for (const [k, vs] of Object.entries(bad)) for (const v of vs) await invalid(reg(U.anna, H.anna, { ...d, [k]: v }))
  await assert.rejects(reg(U.anna, H.anna, { ...d, id: 'kaputt' }), e => e.code === '22P02')
  for (const room of [null, '', '  ', 'x'.repeat(41)]) await invalid(reg(U.anna, H.anna, d, { room }))
  assert.equal(await row(d), undefined)
  assert.equal(await fails(U.anna), 0)
  for (const name of ['Sparrow 0000', 'Sparrow FFFF']) assert.equal(await status(U.anna, H.anna, { ...sparrow(), name }), 'ok')
})

test('im selben Haushalt wiederholen ändert nur Raum und drinnen/draußen, der Verlauf bleibt', async () => {
  const d = sparrow()
  await reg(U.anna, H.anna, d)
  await report(d)
  await db.query(`update hans.household_devices set paired_at = now() - interval '1 day' where id = $1`, [d.id])
  const a = await row(d)
  assert.deepEqual(await reg(U.anna, H.anna, { ...d, name: 'Sparrow 1111' }, { room: 'Bad', outdoor: true }), ok(d))
  assert.deepEqual(await row(d), { ...a, room_name: 'Bad', is_outdoor: true })
  assert.equal(await q('select count(*) from hans.measurements where device_id = $1', [d.id]), 1)
})

test('vergeben: anderer Hash, fremder Haushalt, Altbestand, Display – immer dieselbe Antwort, nichts ändert sich', async () => {
  const d = sparrow(), weg = sparrow()
  for (const x of [d, weg]) await reg(U.carl, H.carl, x)
  await remove(U.carl, weg)
  const alt = { ...sparrow(), id: await q(`select device_id from hans.legacy_sparrows where sparrow_id = 'living'`) }
  const lose = sparrow() // Altbestand ohne Schlüssel und ohne Haushalt
  await db.query(`insert into hans.household_devices (id, kind, label) values ($1, 'sparrow', $2)`, [lose.id, lose.name])
  const disp = sparrow()
  await db.query(`insert into hans.household_devices (id, kind, label, secret_hash) values ($1, 'display', 'D', $2)`, [disp.id, disp.hash])
  let i = 0
  for (const x of [d, { ...d, hash: sparrow().hash }, { ...weg, hash: sparrow().hash }, alt, lose, disp]) {
    const before = await row(x)
    const { u, h } = await home(`taken${i++}`)
    assert.deepEqual(await reg(u, h, x), { status: 'taken' })
    assert.deepEqual(await row(x), before)
    assert.equal(await fails(u), 1)
  }
  // auch im eigenen Haushalt: anderer Hash, Altbestand
  const own = await row(d)
  assert.equal(await status(U.carl, H.carl, { ...d, hash: sparrow().hash }), 'taken')
  assert.deepEqual(await row(d), own)
  assert.equal(await status(U.luki, await q('select household_id from hans.legacy_home'), alt), 'taken')
})

test('entfernt: mit gleichem Hash neu anmeldbar, mit frischer Koppelzeit, ohne alten Verlauf', async () => {
  const d = sparrow()
  await reg(U.anna, H.anna, d, { room: 'Geheim' })
  await report(d)
  await remove(U.anna, d)
  assert.equal((await row(d)).household_id, null)
  await db.query('update hans.household_devices set last_seen_at = null where id = $1', [d.id])
  assert.deepEqual(await reg(U.carl, H.carl, { ...d, name: 'Sparrow 2222' }, { room: 'Flur' }), ok(d))
  const r = await row(d)
  assert.deepEqual([r.household_id, r.room_name, r.label, r.registered_by, r.secret_hash], [H.carl, 'Flur', 'Sparrow 2222', U.carl, d.hash])
  assert.ok(Date.now() - r.paired_at < 60000)
  assert.equal(await q('select count(*) from hans.measurements where device_id = $1', [d.id]), 0)
  assert.equal((await report(d)).body.saved, 1, 'die alte Messung (1 Stunde) wird verworfen')
})

test('vom Admin angelegter Sparrow: mit Hash anmeldbar, der Admin-Name bleibt', async () => {
  const a = await val(U.luki, `select hans.admin_register_device('sparrow','Sparrow 07')`)
  const d = { ...sparrow(), id: a.device_id, hash: await q('select hans.sha256_hex($1)', [a.secret]) }
  assert.equal(await status(U.carl, H.carl, d), 'ok')
  assert.equal((await row(d)).label, 'Sparrow 07')
})

// --- Bremse und Obergrenze ---------------------------------------------------------------------

test('Fehlversuche: nach fünf ist Schluss, gemeinsam mit den Codes', async () => {
  const { u, h } = await home('rater')
  const fremd = sparrow()
  await reg(U.carl, H.carl, fremd)
  for (let i = 0; i < 4; i++) assert.equal(await status(u, h, fremd), 'taken')
  assert.equal((await val(u, 'select hans.claim_device($1,$2,$3)', ['FALSCH', h, 'x'])).status, 'unknown')
  const d = sparrow()
  const r = await reg(u, h, d)
  assert.equal(r.status, 'limited')
  assert.ok(r.minutes >= 1 && r.minutes <= 15)
  assert.equal(await row(d), undefined)
  assert.equal((await val(u, 'select hans.redeem_invite($1)', ['x'])).status, 'limited')
  await db.query(`update hans.code_attempts set fails = array(select t - interval '16 minutes' from unnest(fails) t) where user_id = $1`, [u])
  assert.equal(await status(u, h, d), 'ok')
})

test('parallele Fehlversuche umgehen die Bremse nicht', async () => {
  const { u, h } = await home('parallel')
  const d = sparrow()
  await reg(U.carl, H.carl, d)
  const cs = await Promise.all(Array.from({ length: 10 }, () => s.connect()))
  const res = await Promise.all(cs.map(client => status(u, h, d, { client })))
  assert.deepEqual(res.sort(), [...Array(5).fill('limited'), ...Array(5).fill('taken')])
})

test('Obergrenze 20 je Haushalt, auch gleichzeitig; vorhandene bleiben änderbar', async () => {
  const { u, h } = await home('voll')
  const ds = Array.from({ length: 18 }, () => sparrow())
  for (const d of ds) assert.equal(await status(u, h, d), 'ok')
  const cs = await Promise.all(Array.from({ length: 8 }, () => s.connect()))
  const res = await Promise.all(cs.map(client => status(u, h, sparrow(), { client })))
  assert.deepEqual(res.sort(), [...Array(6).fill('full'), 'ok', 'ok'])
  assert.equal(await q('select count(*) from hans.household_devices where household_id = $1', [h]), 20)
  assert.equal(await status(u, h, ds[0], { room: 'Neu' }), 'ok')
  // Voll verrät nicht, ob es die ID gibt
  const fremd = sparrow()
  await reg(U.carl, H.carl, fremd)
  assert.deepEqual(await reg(u, h, fremd), { status: 'full' })
  assert.equal(await fails(u), 0)
  await remove(u, ds[0])
  assert.equal(await status(u, h, sparrow()), 'ok')
})

test('Obergrenze hält auch ohne die Sperre der Bremse (zwei Konten, derselbe Haushalt)', async () => {
  // Nach einem Besitzerwechsel können zwei Konten kurz überlappen: nur die Haushaltssperre trennt sie
  const { u, h } = await home('wechsel-alt')
  const neu = await addUser('wechsel-neu@example.com')
  for (let i = 0; i < 19; i++) await reg(u, h, sparrow())
  const [a, b] = [await s.connect(), await s.connect()]
  await a.query('begin')
  await a.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: u })])
  const d1 = sparrow(), d2 = sparrow()
  const sql = 'select hans.register_sparrow($1,$2,$3,$4,$5)'
  // Besitzerwechsel ist schon geschehen, die Anmeldung des alten Besitzers aber noch offen
  await a.query(sql, [h, d1.id, d1.hash, d1.name, 'x'])
  await db.query('update hans.household_members set user_id = $1 where household_id = $2', [neu, h])
  const second = status(neu, h, d2, { client: b })
  await new Promise(r => setTimeout(r, 100))
  await a.query('commit')
  assert.equal(await second, 'full')
})

test('Schleife aus Anmelden und Entfernen endet bei 100 je Konto, auch über neue Haushalte', async () => {
  let { u, h } = await home('schleife')
  let first
  for (let i = 0; i < 100; i++) {
    const d = sparrow()
    first ??= d
    assert.equal(await status(u, h, d), 'ok', `${i}`)
    if (i % 2) await remove(u, d)
    if (i % 10 === 9) { // Haushalt verlassen löscht ihn
      await val(u, 'select hans.leave_household($1)', [h])
      h = await val(u, `select hans.create_household('neu')`)
    }
  }
  const neu = sparrow()
  assert.equal(await status(u, h, neu), 'full')
  assert.equal(await row(neu), undefined)
  assert.equal(await status(u, h, first), 'ok', 'ein eigener entfernter geht weiter')
  // Weitergegeben: zählt beim neuen Besitzer, hier wird ein Platz frei
  await remove(u, first)
  const x = await home('beschenkt')
  assert.equal(await status(x.u, x.h, first), 'ok')
  assert.equal(await status(u, h, neu), 'ok')
  // Konto löschen geht weiterhin
  await val(u, 'select hans.delete_my_account()')
  assert.deepEqual([(await row(neu)).household_id, (await row(neu)).registered_by], [null, null])
})

// --- Gleichzeitig --------------------------------------------------------------------------------

test('gleichzeitig dieselbe ID: genau einer gewinnt, ohne Ausnahme', async () => {
  const hs = []
  for (let i = 0; i < 6; i++) hs.push(await home(`renn${i}`))
  const cs = await Promise.all(hs.map(() => s.connect()))
  for (const schon of [false, true, false, true]) { // neu und vorher entfernt
    const d = sparrow()
    if (schon) { await reg(U.carl, H.carl, d); await remove(U.carl, d) }
    const res = await Promise.all(hs.map(({ u, h }, i) => status(u, h, d, { client: cs[i] })))
    assert.deepEqual(res.sort(), ['ok', ...Array(5).fill('taken')])
  }
})

test('gleichzeitig dieselbe ID, der Zweite wartet auf den Ersten', async () => {
  const d = sparrow(), x = await home('zweiter'), c = await s.connect()
  await c.query('begin')
  await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.carl })])
  await c.query('select hans.register_sparrow($1,$2,$3,$4,$5)', [H.carl, d.id, d.hash, d.name, 'x'])
  const second = status(x.u, x.h, d)
  await new Promise(r => setTimeout(r, 100))
  await c.query('commit')
  assert.equal(await second, 'taken')
  assert.equal((await row(d)).household_id, H.carl)
})

test('doppelt getippt: derselbe Haushalt bekommt zweimal ok', async () => {
  const { u, h } = await home('doppelt')
  const d = sparrow(), cs = [await s.connect(), await s.connect()]
  assert.deepEqual(await Promise.all(cs.map(client => status(u, h, d, { client }))), ['ok', 'ok'])
})

// --- Gleiche Namen und Rückweg (muss als Letztes laufen) -------------------------------------------

test('gleicher Kurzname kollidiert nicht und blockiert niemanden, Admin-Namen bleiben eindeutig', async () => {
  const x = await home('name-x'), y = await home('name-y')
  for (const o of [x, x, y]) assert.equal(await status(o.u, o.h, sparrow('Sparrow BEEF')), 'ok')
  const admin = label => val(U.luki, `select hans.admin_register_device('display',$1)`, [label])
  await admin('Sparrow BEEF')
  await assert.rejects(admin('Sparrow BEEF'), e => e.code === '23505')
  assert.equal(await status(y.u, y.h, sparrow('Sparrow BEEF')), 'ok')
  const st = await as(db, U.luki, f => f(`select device_id, label from hans.admin_device_status() where label = 'Sparrow BEEF'`))
  assert.equal(new Set(st.rows.map(r => r.device_id)).size, 5)
})

test('Rückweg mit doppelten Namen, danach wieder einspielbar', async () => {
  const beef = async () => (await db.query(`select id, label, pair_code_hash is not null admin from hans.household_devices
    where label like 'Sparrow BEEF%' order by label`)).rows
  const d = sparrow(), h = await home('rueckweg')
  await reg(h.u, h.h, d)
  const n = await q('select count(*) from hans.household_devices')
  const m = await q('select count(*) from hans.measurements')
  await db.query(rollback(7))
  const b = await beef()
  assert.equal(b.length, 5)
  assert.equal(b.find(r => r.label === 'Sparrow BEEF').admin, true, 'der Admin-Name bleibt')
  for (const r of b.filter(r => !r.admin)) assert.equal(r.label, `Sparrow BEEF ${r.id.slice(0, 8)}`)
  assert.equal(await q('select count(*) from hans.household_devices'), n)
  assert.equal(await q('select count(*) from hans.measurements'), m)
  assert.equal(await q(`select count(*) from pg_proc where pronamespace = 'hans'::regnamespace and proname = 'register_sparrow'`), 0)
  await assert.rejects(db.query(`insert into hans.household_devices (kind, label) values ('sparrow','Sparrow BEEF')`), e => e.code === '23505')
  assert.equal((await report(d)).http, 200, 'angemeldete Sparrows melden weiter')
  await db.query(migration(7))
  assert.equal(await status(h.u, h.h, d, { room: 'Neu' }), 'ok')
  assert.equal(await status(h.u, h.h, sparrow('Sparrow BEEF')), 'ok')
  await db.query(rollback(7))
})
