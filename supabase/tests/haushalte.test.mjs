import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startDb, as, one, migration, rollback } from './db.mjs'
import { handle } from '../functions/device/handler.ts'

let s, db
const U = {} // Nutzer: luki, anna (Besitzerin), ben (Mitglied bei Anna), carl (Besitzer), neu (ohne Haushalt)
const H = {} // Haushalte
const D = {} // Geräte {device_id, secret, pair_code}

const run = (who, sql, args) => as(db, who, q => q(sql, args))
const rows = async (who, sql, args) => (await run(who, sql, args)).rows
const val = async (who, sql, args) => one(await run(who, sql, args))
const denied = (p, re = /permission denied|kein Zugriff|row-level security/) => assert.rejects(p, re)
const invite = async (owner, home, name = 'Gast') =>
  (await val(owner, 'select hans.create_invite($1,$2)', [home, name])).token
const register = (kind, label) => val(U.luki, 'select hans.admin_register_device($1,$2)', [kind, label])
const claim = (who, code, home, room = 'Küche') =>
  val(who, 'select hans.claim_device($1,$2,$3,false)', [code, home, room])
const addUser = async email => one(await db.query('insert into auth.users (email) values ($1) returning id', [email]))

/** Meldung über die echte Edge-Function-Hülle, die SQL-Funktion läuft als service_role. */
async function report(dev, body, { wait = true, headers = {}, method = 'POST' } = {}) {
  if (wait) await db.query('update hans.household_devices set last_seen_at = null where id = $1', [dev.device_id])
  const req = new Request('http://x/device', {
    method,
    headers: { 'x-device-id': dev.device_id, 'x-device-secret': dev.secret, ...headers },
    body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  })
  const res = await handle(req, (device, secret, b) =>
    val('service_role', 'select hans.device_report($1,$2,$3::jsonb)', [device, secret, JSON.stringify(b)]))
  return { status: res.status, body: await res.json() }
}

// Alles, was ein Nutzer lesen kann: Liste der Haushalte/Geräte je Tabelle
const READS = {
  households: 'select id as ref from hans.households',
  household_members: 'select household_id as ref from hans.household_members',
  household_settings: 'select household_id as ref from hans.household_settings',
  invites: 'select household_id as ref from hans.invites',
  household_devices: 'select household_id as ref from hans.household_devices',
  measurements: 'select device_id as ref from hans.measurements',
  measurements_hourly: 'select device_id as ref from hans.measurements_hourly',
}
const refs = async (who, table) => new Set((await rows(who, READS[table])).map(r => r.ref))

before(async () => {
  s = await startDb()
  db = s.db
  // Alte Historie: 3 Messungen mit vier Zeilen, eine 40 Tage alt, dazu eine dichte Folge vor 41 Tagen
  for (const age of ['40 days', '2 hours', '1 hour 55 minutes'])
    for (const [i, m] of ['temperature', 'humidity', 'pressure', 'light'].entries())
      await db.query(`insert into hans.sensor_readings (sparrow_id, metric, value, recorded_at)
        values ('living', $1, $2, now() - $3::interval + make_interval(secs => $4))`, [m, 20 + i, age, i * 2])
  await db.query(`insert into hans.sensor_readings (sparrow_id, metric, value, recorded_at)
    select 'balcony', 'temperature', g, date_trunc('hour', now() - interval '41 days') + make_interval(secs => g * 20)
      from generate_series(0, 8) g`)

  U.luki = await addUser('Luki@example.com')
  for (const n of [1, 2, 3]) await db.query(migration(n))
  await assert.rejects(db.query(migration(4)), /keinen Besitzer/)
  await db.query('rollback')
  await assert.rejects(db.query(`select hans.adopt_legacy_home('falsch@example.com')`), /Kein Konto/)
  H.luki = one(await db.query(`select hans.adopt_legacy_home(' luki@example.com ')`))
  await assert.rejects(db.query(`select hans.adopt_legacy_home('luki@example.com')`), /schon gelaufen/)
  for (const n of [4, 5, 7]) await db.query(migration(n))

  for (const n of ['anna', 'ben', 'carl', 'neu']) U[n] = await addUser(`${n}@example.com`)
  for (const n of ['anna', 'carl']) H[n] = await val(U[n], 'select hans.create_household($1)', [n])
  await val(U.ben, 'select hans.redeem_invite($1)', [await invite(U.anna, H.anna, 'Ben')])
  for (const n of ['anna', 'carl']) {
    D[n] = await register('sparrow', `Sparrow ${n}`)
    assert.equal((await claim(U[n], D[n].pair_code, H[n])).status, 'ok')
    await report(D[n], { measurements: [{ age_s: 0, temperature: 21.5, humidity: 50 }] })
    await run(U[n], `select hans.set_weather_place($1,'Ort',1,2)`, [H[n]])
    await invite(U[n], H[n])
    await db.query(`insert into hans.measurements_hourly (device_id, hour, n) values ($1, '2026-01-01', 1)`, [D[n].device_id])
  }
})
after(() => s?.stop())

// --- Trennung -------------------------------------------------------------------------------

async function leaks() {
  const own = { anna: [H.anna, D.anna.device_id], ben: [H.anna, D.anna.device_id], carl: [H.carl, D.carl.device_id], neu: [] }
  const found = []
  for (const table of Object.keys(READS))
    for (const who of Object.keys(own))
      for (const ref of await refs(U[who], table))
        if (!own[who].includes(ref)) found.push(`${who} liest ${table}`)
  return found
}

test('kein Haushalt liest Daten eines anderen, ohne Haushalt gibt es nichts', async () => {
  assert.deepEqual(await leaks(), [])
  for (const t of Object.keys(READS)) assert.equal((await refs(U.neu, t)).size, 0, t)
})

test('der eigene Haushalt ist vollständig lesbar, Einladungen nur für den Besitzer', async () => {
  for (const t of Object.keys(READS)) {
    assert.equal((await refs(U.anna, t)).size, 1, `anna ${t}`)
    assert.equal((await refs(U.ben, t)).size, t === 'invites' ? 0 : 1, `ben ${t}`)
  }
})

test('Gegenprobe: ohne RLS schlägt der Trennungstest an, für jede Tabelle', async () => {
  for (const t of Object.keys(READS)) {
    await db.query(`alter table hans.${t} disable row level security`)
    const found = await leaks()
    await db.query(`alter table hans.${t} enable row level security`)
    assert.ok(found.some(f => f.endsWith(t)), `${t} nicht bemerkt`)
  }
  assert.deepEqual(await leaks(), [])
})

test('anonym: keine einzige neue Tabelle und Funktion ist erreichbar', async () => {
  const t = await db.query(`select c.oid::regclass::text t from pg_class c where relnamespace = 'hans'::regnamespace
    and relkind in ('r','p') and relname not in ('devices','sensor_readings')`)
  assert.equal(t.rows.length, 11)
  for (const { t: name } of t.rows) {
    assert.equal(one(await db.query(`select has_table_privilege('anon', $1, 'select,insert,update,delete,truncate')
      or has_any_column_privilege('anon', $1, 'select,insert,update,references')`, [name])), false, name)
    assert.equal(one(await db.query(`select relrowsecurity from pg_class where oid = $1::regclass`, [name])), true, name)
    await denied(run('anon', `select 1 from ${name}`))
  }
  const f = await db.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace = 'hans'::regnamespace
    and has_function_privilege('anon', p.oid, 'execute')`)
  assert.deepEqual(f.rows.map(r => r.f), ['hans.is_legacy_member()'])
})

test('angemeldet: keine Tabelle ist direkt schreibbar, Hashes und interne Tabellen sind nicht lesbar', async () => {
  const t = await db.query(`select c.oid::regclass::text t from pg_class c where relnamespace = 'hans'::regnamespace
    and relkind in ('r','p') and relname not in ('devices','sensor_readings')`)
  for (const { t: name } of t.rows)
    assert.equal(one(await db.query(`select has_table_privilege('authenticated', $1, 'insert,update,delete,truncate')
      or has_any_column_privilege('authenticated', $1, 'insert,update')`, [name])), false, name)
  await denied(run(U.anna, 'update hans.household_members set role = \'owner\''))
  await denied(run(U.anna, 'delete from hans.measurements'))
  await denied(run(U.anna, 'select secret_hash from hans.household_devices'))
  await denied(run(U.anna, 'select pair_code_hash from hans.household_devices'))
  await denied(run(U.anna, 'select token_hash from hans.invites'))
  for (const n of ['app_admins', 'code_attempts', 'legacy_home', 'legacy_sparrows'])
    await denied(run(U.anna, `select * from hans.${n}`))
})

test('interne Funktionen sind für Angemeldete gesperrt', async () => {
  const f = await db.query(`select proname from pg_proc where pronamespace = 'hans'::regnamespace
    and has_function_privilege('authenticated', oid, 'execute') order by 1`)
  assert.deepEqual(f.rows.map(r => r.proname), ['admin_device_status', 'admin_register_device', 'claim_device',
    'create_household', 'create_invite', 'delete_my_account', 'is_legacy_member', 'leave_household', 'my_devices',
    'my_households', 'my_owned_households', 'redeem_invite', 'register_sparrow', 'remove_device', 'remove_member', 'rename_household',
    'revoke_invite', 'set_weather_place', 'update_device'])
})

test('fremde und einfache Mitglieder ändern nichts am Haushalt', async () => {
  const inv = one(await db.query('select id from hans.invites where household_id = $1 and used_at is null', [H.anna]))
  for (const who of [U.ben, U.carl, U.neu, U.luki]) {
    await denied(run(who, `select hans.rename_household($1,'x')`, [H.anna]))
    await denied(run(who, `select hans.set_weather_place($1,'x',1,1)`, [H.anna]))
    await denied(run(who, `select hans.create_invite($1,'x')`, [H.anna]))
    await denied(run(who, 'select hans.revoke_invite($1)', [inv]))
    await denied(run(who, 'select hans.remove_member($1,$2)', [H.anna, U.anna]))
    await denied(run(who, `select hans.update_device($1,'x',false)`, [D.anna.device_id]))
    await denied(run(who, 'select hans.remove_device($1)', [D.anna.device_id]))
    await denied(claim(who, D.anna.pair_code, H.anna))
  }
  for (const fn of ['rename_household($1,\'x\')', 'remove_device($1)', 'revoke_invite($1)'])
    await denied(run(U.anna, `select hans.${fn}`, ['00000000-0000-0000-0000-000000000000']))
})

test('Admin sieht nur den Gerätestatus', async () => {
  const st = await rows(U.luki, 'select * from hans.admin_device_status()')
  assert.deepEqual(Object.keys(st[0]).sort(),
    ['battery_pct', 'battery_v', 'device_id', 'firmware', 'kind', 'label', 'last_seen_at', 'paired', 'rssi'])
  assert.ok(st.some(d => d.device_id === D.anna.device_id))
  for (const t of Object.keys(READS))
    for (const ref of await refs(U.luki, t))
      assert.ok(![H.anna, H.carl, D.anna.device_id, D.carl.device_id].includes(ref), t)
  await denied(run(U.anna, 'select * from hans.admin_device_status()'))
  await denied(run(U.anna, `select hans.admin_register_device('sparrow','x')`))
})

// --- Geräte ---------------------------------------------------------------------------------

test('Gerät: falscher, fremder oder fehlender Schlüssel wird abgewiesen', async () => {
  const before = one(await db.query('select count(*) from hans.measurements'))
  const body = { measurements: [{ age_s: 0, temperature: 1 }] }
  for (const headers of [{ 'x-device-secret': D.carl.secret }, { 'x-device-secret': 'f'.repeat(64) }, { 'x-device-secret': '' },
    { 'x-device-id': 'kaputt' }, { 'x-device-id': '00000000-0000-0000-0000-000000000000' }])
    assert.equal((await report(D.anna, body, { headers })).status, 401)
  assert.equal(one(await db.query('select count(*) from hans.measurements')), before)
  await denied(val(U.anna, 'select hans.device_report($1,$2,$3)', [D.anna.device_id, D.anna.secret, body]))
})

test('alter Sparrow ohne Schlüssel kann sich nicht anmelden', async () => {
  const id = one(await db.query(`select device_id from hans.legacy_sparrows where sparrow_id = 'living'`))
  assert.equal((await report({ device_id: id, secret: 'a'.repeat(64) }, {})).status, 401)
})

test('Gerät schreibt nur bei sich, Status und Werte kommen an', async () => {
  const d = await register('sparrow', 'Status')
  await claim(U.anna, d.pair_code, H.anna, 'Bad')
  await db.query(`update hans.household_devices set paired_at = now() - interval '1 day' where id = $1`, [d.device_id])
  const r = await report(d, {
    device_id: D.carl.device_id,
    status: { battery_pct: 87, battery_v: 3.95, rssi: -61, firmware: '1.0.0', room_name: 'x', household_id: H.carl },
    measurements: [{ age_s: 0, temperature: 20.25, humidity: 55, pressure: 1012 }, { age_s: 300, temperature: 19 },
      { age_s: 0, temperature: 999, humidity: 'x' }, { temperature: 3 }, 'quatsch',
      { age_s: 600, temperature: 999, humidity: 40, device_id: D.carl.device_id }],
  })
  assert.equal(r.status, 200)
  assert.equal(r.body.paired, true)
  assert.equal(r.body.saved, 3)
  const [dev] = await rows(U.ben, 'select * from (select id, household_id, room_name, battery_pct, battery_v, rssi, firmware from hans.household_devices) x where id = $1', [d.device_id])
  assert.deepEqual({ ...dev, battery_v: Math.round(dev.battery_v * 100) },
    { id: d.device_id, household_id: H.anna, room_name: 'Bad', battery_pct: 87, battery_v: 395, rssi: -61, firmware: '1.0.0' })
  const m = await rows(U.ben, 'select temperature, humidity, pressure from hans.measurements where device_id = $1 order by measured_at desc', [d.device_id])
  assert.deepEqual(m, [{ temperature: 20.25, humidity: 55, pressure: 1012 }, { temperature: 19, humidity: null, pressure: null },
    { temperature: null, humidity: 40, pressure: null }])
  // fehlender Status lässt den alten stehen
  assert.equal((await report(d, {})).status, 200)
  assert.equal(one(await db.query('select battery_pct from hans.household_devices where id = $1', [d.device_id])), 87)
})

test('Gerät: Drosselung und kaputte Anfragen', async () => {
  assert.equal((await report(D.anna, {})).status, 200)
  assert.equal((await report(D.anna, {}, { wait: false })).status, 429)
  assert.equal((await report(D.anna, '{kaputt')).status, 400)
  for (const b of [[], 'text', null, { status: 1 }, { measurements: {} }, { measurements: Array(301).fill({}) }])
    assert.equal((await report(D.anna, JSON.stringify(b))).status, 400, JSON.stringify(b).slice(0, 40))
  assert.equal((await report(D.anna, {}, { method: 'GET' })).status, 405)
  assert.equal((await report(D.anna, 'x'.repeat(70000))).status, 413)
})

test('ungekoppelt: Status ja, Messungen nein', async () => {
  const d = await register('sparrow', 'Lose')
  const r = await report(d, { status: { battery_pct: 5 }, measurements: [{ age_s: 0, temperature: 20 }] })
  assert.deepEqual([r.status, r.body.paired, r.body.saved], [200, false, 0])
})

test('Weitergabe: nach dem Entfernen ist alles Private weg, alte Messungen landen nicht beim Nächsten', async () => {
  const d = await register('sparrow', 'Wandernd')
  await claim(U.anna, d.pair_code, H.anna, 'Geheimzimmer')
  await report(d, { measurements: [{ age_s: 0, temperature: 20 }] })
  assert.equal((await claim(U.carl, d.pair_code, H.carl)).status, 'taken')
  await run(U.anna, 'select hans.remove_device($1)', [d.device_id])
  assert.deepEqual((await db.query(`select room_name, is_outdoor, paired_at, household_id from hans.household_devices where id = $1`, [d.device_id])).rows[0],
    { room_name: null, is_outdoor: null, paired_at: null, household_id: null })
  assert.equal(one(await db.query('select count(*) from hans.measurements where device_id = $1', [d.device_id])), 0)
  assert.equal((await claim(U.carl, d.pair_code.toLowerCase().replace(/(.{5})/, '$1-'), H.carl)).status, 'ok')
  const r = await report(d, { measurements: [{ age_s: 3600, temperature: 5 }, { age_s: 0, temperature: 6 }] })
  assert.equal(r.body.saved, 1)
  assert.deepEqual((await rows(U.carl, 'select temperature from hans.measurements where device_id = $1', [d.device_id])).map(r => r.temperature), [6])
  await run(U.carl, 'select hans.remove_device($1)', [d.device_id])
})

// --- Koppeln und Einladen -------------------------------------------------------------------

test('Fehlversuche: nach fünf ist Schluss, gemeinsam für Code und Einladung, je Konto', async () => {
  const u = await addUser('rater@example.com')
  const h = await val(u, `select hans.create_household('R')`)
  const d = await register('display', 'Limit')
  for (let i = 0; i < 3; i++) assert.equal((await claim(u, `FALSCH${i}`, h)).status, 'unknown')
  for (let i = 0; i < 2; i++) assert.equal((await val(u, 'select hans.redeem_invite($1)', [`falsch${i}`])).status, 'unknown')
  const r = await claim(u, d.pair_code, h)
  assert.equal(r.status, 'limited')
  assert.ok(r.minutes >= 1 && r.minutes <= 15)
  assert.equal((await val(u, 'select hans.redeem_invite($1)', [await invite(U.carl, H.carl)])).status, 'limited')
  assert.equal((await claim(U.carl, d.pair_code, H.carl)).status, 'ok', 'andere Konten sind nicht betroffen')
  await run(U.carl, 'select hans.remove_device($1)', [d.device_id])
  await db.query(`update hans.code_attempts set fails = array(select t - interval '16 minutes' from unnest(fails) t) where user_id = $1`, [u])
  assert.equal((await claim(u, d.pair_code, h)).status, 'ok')
  await run(u, 'select hans.delete_my_account()')
})

test('parallele Fehlversuche umgehen das Limit nicht', async () => {
  const u = await addUser('parallel@example.com')
  const cs = await Promise.all(Array.from({ length: 12 }, () => s.connect()))
  const res = await Promise.all(cs.map((c, i) => as(c, u, q => q('select hans.redeem_invite($1)', [`x${i}`])).then(one)))
  assert.equal(res.filter(r => r.status === 'unknown').length, 5)
  assert.equal(res.filter(r => r.status === 'limited').length, 7)
})

test('Einladung: einmal einlösbar, läuft ab, lässt sich zurückziehen', async () => {
  const u = await addUser('gast@example.com')
  const redeem = (who, t) => val(who, 'select hans.redeem_invite($1)', [t]).then(r => r.status)
  const t1 = await invite(U.carl, H.carl)
  assert.equal(await redeem(u, ` ${t1.toUpperCase()} `), 'ok')
  assert.equal(await redeem(u, t1), 'member')
  assert.equal(await redeem(U.neu, t1), 'used')
  const t2 = await val(U.carl, 'select hans.create_invite($1,$2)', [H.carl, 'x'])
  assert.equal(await val(U.carl, 'select hans.revoke_invite($1)', [t2.id]), 'revoked')
  assert.equal(await redeem(U.neu, t2.token), 'revoked')
  const t3 = await val(U.carl, 'select hans.create_invite($1,$2)', [H.carl, 'x'])
  await db.query(`update hans.invites set expires_at = now() where id = $1`, [t3.id])
  assert.equal(await redeem(U.neu, t3.token), 'expired')
  await run(U.carl, 'select hans.remove_member($1,$2)', [H.carl, u])
  assert.equal(one(await db.query('select count(*) from hans.household_members where user_id = $1', [U.neu])), 0)
})

test('gleichzeitiges Einlösen: genau einer gewinnt', async () => {
  const t = await invite(U.carl, H.carl)
  const us = await Promise.all(Array.from({ length: 6 }, (_, i) => i).map(i => addUser(`renn${i}@example.com`)))
  const cs = await Promise.all(us.map(() => s.connect()))
  const res = await Promise.all(us.map((u, i) => as(cs[i], u, q => q('select hans.redeem_invite($1)', [t])).then(one)))
  assert.deepEqual(res.map(r => r.status).sort(), ['ok', 'used', 'used', 'used', 'used', 'used'])
  for (const u of us) await db.query('delete from auth.users where id = $1', [u])
})

test('entferntes Mitglied sieht sofort nichts mehr, auch nicht über eine frühere Einladung', async () => {
  const u = await addUser('weg@example.com')
  const t = await invite(U.anna, H.anna)
  await val(u, 'select hans.redeem_invite($1)', [t])
  assert.equal((await refs(u, 'measurements')).size >= 1, true)
  await run(U.anna, 'select hans.remove_member($1,$2)', [H.anna, u])
  for (const x of Object.keys(READS)) assert.equal((await refs(u, x)).size, 0, x)
  assert.equal((await val(u, 'select hans.redeem_invite($1)', [t])).status, 'used')
})

// --- Konto löschen --------------------------------------------------------------------------

test('Konto löschen geht auch ohne Haushalt, andere bleiben unberührt', async () => {
  const count = async (sql, args) => one(await db.query(sql, args))
  const fresh = await addUser('ohne@example.com')
  const former = await addUser('frueher@example.com') // war Gast, hat Fehlversuche, jetzt ohne Haushalt
  const t = await invite(U.carl, H.carl)
  await val(former, 'select hans.redeem_invite($1)', [t])
  await val(former, 'select hans.redeem_invite($1)', ['falsch'])
  await run(former, 'select hans.leave_household($1)', [H.carl])
  const others = await count('select count(*) from auth.users')
  const homes = await count('select count(*) from hans.households')
  for (const u of [fresh, former]) {
    assert.equal(await count('select count(*) from hans.household_members where user_id = $1', [u]), 0)
    await run(u, 'select hans.delete_my_account()')
    assert.equal(await count('select count(*) from auth.users where id = $1', [u]), 0)
    assert.equal(await count('select count(*) from hans.code_attempts where user_id = $1', [u]), 0)
  }
  assert.equal(await count('select count(*) from auth.users'), others - 2)
  assert.equal(await count('select count(*) from hans.households'), homes)
  await denied(run('anon', 'select hans.delete_my_account()'))
})

test('Konto löschen: ältestes Mitglied erbt, mit dem Letzten verschwindet alles', async () => {
  const [a, b, c] = await Promise.all(['a', 'b', 'c'].map(n => addUser(`erbe-${n}@example.com`)))
  const h = await val(a, `select hans.create_household('Erbe')`)
  for (const u of [b, c]) await val(u, 'select hans.redeem_invite($1)', [await invite(a, h)])
  const open = await invite(a, h)
  const d = await register('sparrow', 'Erbstück')
  await claim(a, d.pair_code, h, 'Privat')
  await report(d, { measurements: [{ age_s: 0, temperature: 20 }] })
  await run(a, 'select hans.delete_my_account()')
  const roles = async () => Object.fromEntries((await db.query('select user_id, role from hans.household_members where household_id = $1', [h])).rows.map(r => [r.user_id, r.role]))
  assert.deepEqual(await roles(), { [b]: 'owner', [c]: 'member' })
  assert.equal(one(await db.query('select count(*) from hans.measurements where device_id = $1', [d.device_id])), 1)
  assert.notEqual((await val(c, 'select hans.redeem_invite($1)', [open])).status, 'ok')
  await run(b, 'select hans.leave_household($1)', [h])
  assert.deepEqual(await roles(), { [c]: 'owner' })
  await run(c, 'select hans.delete_my_account()')
  assert.equal(one(await db.query('select count(*) from hans.households where id = $1', [h])), 0)
  assert.equal(one(await db.query('select count(*) from hans.measurements where device_id = $1', [d.device_id])), 0)
  const [dev] = (await db.query('select household_id, room_name from hans.household_devices where id = $1', [d.device_id])).rows
  assert.deepEqual(dev, { household_id: null, room_name: null })
  assert.equal((await claim(U.anna, d.pair_code, H.anna)).status, 'ok', 'Gerät lässt sich neu koppeln')
  await run(U.anna, 'select hans.remove_device($1)', [d.device_id])
  await db.query('delete from auth.users where id = $1', [b])
})

test('gleichzeitiger Austritt hinterlässt keinen Haushalt ohne Besitzer', async () => {
  for (let i = 0; i < 10; i++) {
    const [a, b] = [await addUser(`p${i}a@example.com`), await addUser(`p${i}b@example.com`)]
    const h = await val(a, `select hans.create_household('P')`)
    await val(b, 'select hans.redeem_invite($1)', [await invite(a, h)])
    const c2 = await s.connect()
    await Promise.all([as(db, a, q => q('select hans.leave_household($1)', [h])), as(c2, b, q => q('select hans.leave_household($1)', [h]))])
    assert.equal(one(await db.query('select count(*) from hans.households where id = $1', [h])), 0)
  }
})

// --- Alte Wege und Umzug ----------------------------------------------------------------------

const POST = `insert into public.sensor_readings (sparrow_id, metric, value) values ($1,$2,$3)`
const living = `select device_id from hans.legacy_sparrows where sparrow_id = 'living'`

test('Umzug: Historie wird zu Messungen zusammengefasst, Wiederholung ändert nichts', async () => {
  assert.equal(one(await db.query('select hans.copy_legacy_history()')), 3 + 3) // living 3, balcony 9 Zeilen in 3 Minuten
  assert.equal(one(await db.query('select hans.copy_legacy_history()')), 0)
  const m = (await db.query(`select temperature, humidity, pressure, light from hans.measurements where device_id = (${living})`)).rows
  assert.equal(m.length, 3)
  for (const x of m) assert.deepEqual(x, { temperature: 20, humidity: 21, pressure: 22, light: 23 })
  assert.equal(one(await db.query('select count(*) from hans.sensor_readings')), 21)
})

test('alter Sparrow schreibt anonym weiter, landet nur in Haushalt 1 und wird gespiegelt', async () => {
  for (const [m, v] of [['temperature', 22.5], ['humidity', 44], ['pressure', 1001], ['light', 12]]) {
    await run('anon', POST, ['living', m, v])
    await new Promise(r => setTimeout(r, 20))
  }
  await run('anon', POST, ['hallway', 'temperature', 25])
  await run('anon', POST, ['living', 'unbekannt', 1])
  const m = await rows(U.luki, `select temperature, humidity, pressure, light from hans.measurements
    where device_id = (select id from hans.household_devices where room_name = 'Wohnzimmer') and measured_at > now() - interval '1 minute'`)
  assert.deepEqual(m, [{ temperature: 22.5, humidity: 44, pressure: 1001, light: 12 }])
  await run('anon', POST, ['living', 'temperature', 23])
  assert.equal(one(await db.query(`select count(*) from hans.measurements where device_id = (${living}) and measured_at > now() - interval '1 minute'`)), 2)
  assert.equal(one(await db.query(`select count(*) from hans.measurements m join hans.household_devices d on d.id = m.device_id
    where d.household_id is distinct from $1 and m.temperature in (22.5, 23, 25)`, [H.luki])), 0)
})

test('ein Fehler der Spiegelung verhindert das Speichern nie', async () => {
  await db.query('alter table hans.measurements rename to weg')
  try { await run('anon', POST, ['living', 'temperature', 30]) } finally { await db.query('alter table hans.weg rename to measurements') }
  assert.equal(one(await db.query(`select count(*) from hans.sensor_readings where value = 30`)), 1)
})

test('alter Sparrow außerhalb von Haushalt 1 wird nicht gespiegelt', async () => {
  await db.query('begin')
  await db.query(`update hans.household_devices set household_id = $1 where id = (${living})`, [H.carl])
  await db.query(POST, ['living', 'temperature', 31])
  assert.equal(one(await db.query(`select count(*) from hans.measurements where device_id = (${living}) and temperature = 31`)), 0)
  await db.query('rollback')
})

test('Vogelzahl: anonym anhängen geht weiter', async () => {
  await run('anon', `insert into public.birdhouse_visits (day, visits) values (current_date, 7)`)
  for (const who of [U.luki, 'service_role'])
    assert.equal((await rows(who, 'select * from public.birdhouse_visits')).length, 1)
})

test('Dashboard und E-Ink-Bild lesen wie bisher, alle anderen nichts', async () => {
  const dash = `select sparrow_id, metric, value, recorded_at from public.sensor_readings
    where recorded_at >= now() - interval '7 days' and metric in ('temperature','humidity') order by recorded_at desc limit 9997`
  for (const who of [U.luki, 'service_role']) {
    assert.ok((await rows(who, dash)).length > 4)
    assert.equal((await rows(who, 'select * from public.devices')).length, 4)
  }
  for (const who of ['anon', U.anna, U.ben, U.carl, U.neu])
    for (const t of ['public.sensor_readings', 'public.devices', 'public.birdhouse_visits', 'hans.sensor_readings', 'hans.devices'])
      assert.equal((await rows(who, `select * from ${t}`)).length, 0, t)
})

test('niemand sonst ändert die alten Tabellen, auch wenn eine alte Regel es erlauben würde', async () => {
  const n = one(await db.query('select count(*) from hans.sensor_readings'))
  await db.query('create policy weit on hans.sensor_readings for all to anon, authenticated using (true) with check (true)')
  try {
    for (const who of ['anon', U.anna, U.neu]) {
      assert.equal((await run(who, 'delete from public.sensor_readings')).rowCount, 0)
      assert.equal((await run(who, 'update public.sensor_readings set value = 0')).rowCount, 0)
    }
    await denied(run(U.anna, POST, ['living', 'temperature', 1]))
    assert.equal((await run(U.luki, 'update public.sensor_readings set value = value')).rowCount, n)
  } finally { await db.query('drop policy weit on hans.sensor_readings') }
  assert.equal(one(await db.query('select count(*) from hans.sensor_readings')), n)
})

// --- Verdichtung ------------------------------------------------------------------------------

test('Verdichtung: Trockenlauf ändert nichts, Ernstfall verdichtet nur Altes, zweiter Lauf ändert nichts', async () => {
  const state = async () => (await db.query(`select (select count(*) from hans.measurements) m, (select count(*) from hans.sensor_readings) s,
    (select count(*) from hans.measurements where measured_at > now() - interval '30 days') mj,
    (select count(*) from hans.sensor_readings where recorded_at > now() - interval '30 days') sj`)).rows[0]
  const a = await state()
  const dry = (await db.query('select * from hans.compact_measurements()')).rows
  assert.deepEqual(await state(), a)
  assert.deepEqual(dry[1], { tabelle: 'sensor_readings', zeilen_vorher: 13, zeilen_nachher: 5 })
  await db.query('select * from hans.compact_measurements(false)')
  const b = await state()
  assert.deepEqual([b.mj, b.sj], [a.mj, a.sj])
  assert.equal(b.m, b.mj)
  assert.equal(b.s, a.s - 8)
  const h = (await db.query(`select n, temperature_min, temperature_avg, temperature_max from hans.measurements_hourly
    where device_id = (select device_id from hans.legacy_sparrows where sparrow_id = 'balcony')`)).rows
  assert.deepEqual(h, [{ n: 3, temperature_min: 1, temperature_avg: 4, temperature_max: 7 }])
  assert.equal(one(await db.query(`select value from hans.sensor_readings where sparrow_id = 'balcony'`)), 4)
  await db.query('select * from hans.compact_measurements(false)')
  assert.deepEqual(await state(), b)
  await denied(run(U.anna, 'select * from hans.compact_measurements()'))
  await assert.rejects(db.query('select hans.copy_legacy_history()'), /doppelt/)
})

test('Zeitplan verlangt pg_cron', async () => {
  await assert.rejects(db.query(migration(6)), /pg_cron/)
  await db.query('rollback')
  await s.root.query(`create schema cron; create table cron.log (x text);
    create function cron.schedule(text, text, text) returns bigint language sql as $$ insert into cron.log values ($3); select 1::bigint $$;
    create function cron.unschedule(text) returns boolean language sql as $$ delete from cron.log; select true $$;
    grant usage on schema cron to postgres; grant all on cron.log to postgres`)
  await db.query(migration(6))
  await db.query(one(await db.query('select x from cron.log')))
  await db.query(rollback(6))
})

// --- Rückweg (muss als Letztes laufen) -----------------------------------------------------------

test('Rückweg: alter Stand wie zuvor, danach wieder einspielbar', async () => {
  const snap = async () => (await s.root.query(`select
    (select jsonb_agg(c.oid::regclass::text || c.relkind::text || coalesce(c.relacl::text, '') order by c.oid) from pg_class c
      where relnamespace in ('hans'::regnamespace, 'public'::regnamespace)) o,
    (select jsonb_agg(schemaname || tablename || policyname order by schemaname, tablename, policyname) from pg_policies) p,
    (select jsonb_agg(oid::regprocedure::text) from pg_proc where pronamespace = 'hans'::regnamespace) f,
    (select jsonb_agg(tgname) from pg_trigger where not tgisinternal) t`)).rows[0]
  const n = one(await db.query('select count(*) from hans.sensor_readings'))
  for (const i of [7, 5, 4, 3, 2, 1]) await db.query(rollback(i))
  const a = await snap()
  assert.equal(a.f, null)
  assert.equal(a.t, null)
  assert.equal(a.p.length, 5)
  assert.equal(one(await db.query('select count(*) from hans.sensor_readings')), n)
  await run('anon', POST, ['living', 'temperature', 20])
  assert.equal((await rows(U.neu, 'select * from public.devices')).length, 4)
  for (const i of [1, 2, 3]) await db.query(migration(i))
  await db.query(`select hans.adopt_legacy_home('luki@example.com')`)
  for (const i of [4, 5, 7]) await db.query(migration(i))
  for (const i of [7, 5, 4, 3, 2, 1]) await db.query(rollback(i))
  assert.deepEqual(await snap(), a)
})
