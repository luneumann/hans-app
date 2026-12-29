// Pflanzen (Migration 13): Gießregel, Rechte, Logbuch, Speicher, Mengengrenze, Austreten.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { startDb, as, one, migration, read } from './db.mjs'

const M13 = '20261228001300_pflanzen.sql'
const up = () => db.query(read('../migrations', M13))
const down = () => db.query(read('../rollback', M13))

let s, db
const U = {}, H = {}, P = {} // anna besitzt, ben ist Mitglied bei Anna, carl ist fremd, neu ohne Haushalt
const q = async (sql, args) => one(await db.query(sql, args))
const val = (who, sql, args) => as(db, who, f => f(sql, args)).then(one)
const rows = (who, sql, args) => as(db, who, f => f(sql, args)).then(r => r.rows)
const count = (who, sql, args) => as(db, who, f => f(sql, args)).then(r => r.rowCount)
const addUser = email => q('insert into auth.users (email) values ($1) returning id', [email])
const code = c => p => assert.rejects(p, e => (assert.equal(e.code, c, e.message), true))
const denied = code('42501'), invalid = code('22023')
const join = (h, u, role = 'member') =>
  db.query('insert into hans.household_members (household_id, user_id, role) values ($1,$2,$3)', [h, u, role])
const add = (who, h, details = {}, id = null) =>
  val(who, 'select hans.add_plant($1,$2,$3)', [h, { name: 'Fred', water_days: 7, ...details }, id])
const update = (who, id, details) => val(who, 'select hans.update_plant($1,$2)', [id, details])
const log = (who, ids, kind = 'watered', note = null, photo = null) =>
  val(who, 'select hans.log_plants($1,$2,$3,$4)', [ids, kind, note, photo])
const plant = async id => (await db.query('select * from hans.plants where id = $1', [id])).rows[0]
const photoPath = (h, p, end = '.jpg') => `${h}/${p}/${randomUUID()}${end}`
const day = (iso, n = 0) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10)
const next = (watered, rhythm, { main = 7, second = 3, created = '2027-01-01T12:00:00Z' } = {}) =>
  q('select hans.plant_next_day($1,$2,$3,$4,$5)::text', [watered, created, rhythm, main, second])

before(async () => {
  s = await startDb()
  db = s.db
  // Wie bei Supabase: storage gehört einer eigenen Rolle, die Rechte sind weit, die Zeilenrechte an
  await s.root.query(`create role supabase_storage_admin; create schema storage authorization supabase_storage_admin;
    set role supabase_storage_admin;
    create table storage.buckets (id text primary key, name text not null, public boolean default false,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets, name text, unique (bucket_id, name));
    grant usage on schema storage to postgres, anon, authenticated, service_role;
    grant all on storage.buckets to postgres, service_role;
    grant all on storage.objects to postgres, anon, authenticated, service_role;
    reset role; grant supabase_storage_admin to postgres;
    insert into storage.buckets (id, name) values ('hans-firmware', 'hans-firmware');
    insert into storage.objects (bucket_id, name) values ('hans-firmware', 'sparrow/V2.0/1.1.0.bin')`)
  for (const n of ['anna', 'ben', 'carl', 'neu']) U[n] = await addUser(`${n}@example.com`)
  for (const n of [1, 2]) await db.query(migration(n))
  H.anna = await val(U.anna, 'select hans.create_household($1)', ['Anna']) // vor der Migration
  await assert.rejects(up(), /storage.objects fehlt oder hat keine Zeilenrechte/)
  await db.query('rollback')
  await s.root.query('alter table storage.objects enable row level security')
  await s.root.query('alter role postgres nobypassrls') // die Fotogrenze zählte dann still null
  await assert.rejects(up(), /Bitte als Rolle postgres ausführen/)
  await db.query('rollback')
  await s.root.query('alter role postgres bypassrls')
  await up()
  H.carl = await val(U.carl, 'select hans.create_household($1)', ['Carl']) // danach
  await join(H.anna, U.ben)
  P.anna = await add(U.anna, H.anna)
  P.carl = await add(U.carl, H.carl, { name: 'Olga' })
})
after(() => s?.stop())

// Gießregel ---------------------------------------------------------------------------------------
const SO = '2027-01-03', MI = '2027-01-06', DO = '2027-01-07'
test('Gießtage: alle Zeilen der Prüftabelle', async () => {
  for (const [last, rhythm, plus] of [
    [SO, 6, 7], [SO, 7, 7], [SO, 10, 7], [SO, 11, 14], [SO, 30, 28], [SO, 4, 3], [MI, 4, 4], [DO, 7, 10],
  ]) assert.equal(await next(`${last}T12:00:00Z`, rhythm), day(last, plus), `${last} Rhythmus ${rhythm}`)
  assert.equal(await next(null, 7, { created: `${DO}T12:00:00Z` }), day(SO, 7))
})

test('Gießtage: nie gegossen, der Tag des Anlegens zählt mit, durstige nehmen auch den zweiten Tag', async () => {
  assert.equal(await next(null, 7, { created: `${SO}T12:00:00Z` }), SO)
  assert.equal(await next(null, 4, { created: `${day(SO, 1)}T12:00:00Z` }), MI)
  assert.equal(await next(null, 5, { created: `${day(SO, 1)}T12:00:00Z` }), day(SO, 7))
})

test('Gießtage: Gleichstand gilt der spätere, geänderte Gießtage wirken sofort', async () => {
  assert.equal(await next(`${day(SO, 1)}T12:00:00Z`, 4), day(SO, 7), 'Freitag liegt genau zwischen Mi und So')
  assert.equal(await next(`${SO}T12:00:00Z`, 7, { main: 6 }), day(SO, 6))
  assert.equal(await next(`${SO}T12:00:00Z`, 7, { main: 1 }), day(SO, 8))
  assert.equal(await next(`${SO}T12:00:00Z`, 3, { main: 6, second: 2 }), day(SO, 2))
})

test('Gießtage: ohne zweiten Tag gilt für alle nur der Haupttag', async () => {
  for (let l = 0; l < 7; l++) for (const r of [1, 2, 3, 4, 5, 7, 11, 60]) {
    const last = `${day(SO, l)}T12:00:00Z`, got = await next(last, r, { second: null })
    assert.equal(new Date(got).getUTCDay(), 0, `${l} ${r} ${got}`)
    // Ab 5 Tagen zählt der zweite Tag ohnehin nicht
    if (r > 4) assert.equal(got, await next(last, r))
    assert.equal(new Date(await next(null, r, { second: null, created: last })).getUTCDay(), 0)
  }
  assert.equal(await next(`${SO}T12:00:00Z`, 4, { second: null }), day(SO, 7))
  assert.equal(await next(`${MI}T12:00:00Z`, 1, { second: null }), day(SO, 7))
})

test('Gießtage: Tage gelten in Berlin, im Sommer wie im Winter und über die Umstellung hinweg', async () => {
  // Samstag 22:30 UTC: im Sommer schon Sonntag, im Winter noch Samstag
  assert.equal(await next('2026-07-04T22:30:00Z', 7), '2026-07-12')
  assert.equal(await next('2027-01-02T22:30:00Z', 1), '2027-01-03')
  assert.equal(await next('2027-01-02T23:30:00Z', 1), '2027-01-06')
  for (const sunday of ['2027-03-21', '2027-03-28', '2026-10-18', '2026-10-25'])
    for (const t of ['00:30:00', '12:00:00', '23:30:00'])
      assert.equal(await q(`select hans.plant_next_day(($1 || ' ' || $2)::timestamp at time zone 'Europe/Berlin', now(), 7, 7, 3)::text`,
        [sunday, t]), day(sunday, 7), `${sunday} ${t}`)
})

test('Gießtage: gleich einer zweiten, unabhängigen Rechnung, für alle Wochentage und Rhythmen', async () => {
  const wd = d => new Date(d).getUTCDay() || 7
  const { rows: res } = await db.query(`select l, r, m, z, hans.plant_next_day((date '2027-01-04' + l) + interval '12 hours', now(), r, m, z)::text d
    from generate_series(0, 6) l, generate_series(1, 60) r, generate_series(1, 7) m, generate_series(1, 7) z where m <> z`)
  assert.equal(res.length, 7 * 60 * 42)
  for (const { l, r, m, z, d } of res) {
    let best = null
    for (let i = 1; i <= 80; i++) {
      const w = wd(day('2027-01-04', l + i))
      if (w !== m && !(r <= 4 && w === z)) continue
      if (best === null || Math.abs(i - r) <= Math.abs(best - r)) best = i
    }
    if (d !== day('2027-01-04', l + best)) assert.fail(`${JSON.stringify({ l, r, m, z, d })} erwartet +${best}`)
  }
})

test('Übersicht: verpasst bleibt fällig, bis jemand gießt. Behandelt und Notiz zählen nicht.', async () => {
  const id = await add(U.anna, H.anna)
  const view = async () => (await rows(U.ben, 'select *, next_day::text as next_day from hans.plant_overview where id = $1', [id]))[0]
  // Nie gegossen und vor 30 Tagen angelegt: steht seit dem ersten Gießtag danach
  await db.query(`update hans.plants set created_at = now() - interval '30 days' where id = $1`, [id])
  let v = await view()
  assert.equal(v.due, true)
  assert.equal(v.last_watered_at, null)
  assert.ok(Date.parse(v.next_day) < Date.now() - 22 * 864e5)

  await log(U.anna, [id])
  await db.query(`update hans.plant_log set logged_at = now() - interval '20 days' where plant_id = $1`, [id])
  const missed = await view()
  assert.equal(missed.due, true)
  assert.ok(Date.parse(missed.next_day) < Date.now() - 6 * 864e5, 'rutscht nicht weiter')
  await log(U.ben, [id], 'treated', 'Neemöl')
  await log(U.ben, [id], 'note', 'Milben')
  assert.deepEqual(await view(), missed)

  const [entry] = await log(U.ben, [id])
  v = await view()
  assert.equal(v.due, false)
  assert.equal(v.last_watered_by, U.ben)
  assert.equal(await val(U.anna, 'select hans.undo_log($1)', [[entry]]), 1)
  assert.deepEqual(await view(), missed, 'zurückgenommen')
})

test('Gießtage ändern: jedes Mitglied, Übersicht rechnet neu, Unsinn wird abgelehnt', async () => {
  const set = (who, ...a) => val(who, 'select hans.set_plant_settings($1,$2,$3,$4)', [H.anna, ...a])
  const get = async () => { const [{ main_day, second_day, remind_hour }] = await rows(U.anna, 'select * from hans.plant_settings'); return [main_day, second_day, remind_hour] }
  assert.deepEqual(await get(), [7, 3, 10], 'Vorgabe, auch für einen Haushalt von vor der Migration')
  assert.deepEqual((await rows(U.carl, 'select main_day, second_day from hans.plant_settings')), [{ main_day: 7, second_day: 3 }])
  await set(U.ben, 6, 2, 18)
  assert.deepEqual(await get(), [6, 2, 18])
  await log(U.anna, [P.anna])
  assert.equal(await val(U.anna, 'select extract(isodow from next_day)::int from hans.plant_overview where id = $1', [P.anna]), 6)
  for (const bad of [[7, 7, 10], [0, 3, 10], [7, 8, 10], [7, 3, 24], [7, 3, -1], [null, 3, 10], [null, null, 10], [8, null, 10], [7, null, null], [7, null, 24], [7, 3, null]])
    await invalid(set(U.anna, ...bad))
  assert.deepEqual(await get(), [6, 2, 18], 'Abgelehntes ändert nichts')
  await denied(set(U.carl, 7, 3, 10))
  // Zweiter Tag aus: Auch eine durstige Pflanze kommt am Haupttag dran
  const thirsty = await add(U.anna, H.anna, { water_days: 1 })
  await log(U.anna, [thirsty])
  await set(U.ben, 6, null, 18)
  assert.deepEqual(await get(), [6, null, 18])
  const { rows: all } = await db.query('select extract(isodow from next_day)::int d, due from hans.plant_overview where household_id = $1', [H.anna])
  assert.ok(all.length >= 2 && all.every(x => x.d === 6 && x.due !== null), JSON.stringify(all))
  await set(U.anna, 7, 3, 10)
})

// Pflanzen und Logbuch ------------------------------------------------------------------------------
test('anlegen und ändern: jedes Mitglied, nur genannte Felder ändern sich, Eingaben werden geprüft', async () => {
  const id = randomUUID(), photo = photoPath(H.anna, id)
  const care = { light: 'hell', water_days: 9 }
  const details = { name: '  Fred   II ', species: 'Monstera', species_latin: 'Monstera deliciosa', room: 'Wohnzimmer', place: 'Fensterbank', water_days: 9, care, photo, remind: true }
  assert.equal(await add(U.ben, H.anna, details, id), id)
  let p = await plant(id)
  const want = { ...details, name: 'Fred II', id, household_id: H.anna, created_by: U.ben, created_at: p.created_at }
  assert.deepEqual(p, want)
  assert.equal(await add(U.ben, H.anna, { name: 'Anders' }, id), id, 'Wiederholung')
  assert.deepEqual(await plant(id), want)

  // Erinnerung: Vorgabe an, beim Ändern ohne Angabe bleibt der alte Wert
  const remind = async d => { await update(U.anna, id, d); return (await plant(id)).remind }
  for (const d of [{}, { remind: null }, { remind: true }]) assert.equal((await plant(await add(U.anna, H.anna, d))).remind, true)
  assert.equal((await plant(await add(U.anna, H.anna, { remind: false }))).remind, false)
  assert.equal(await remind({ remind: false }), false)
  assert.equal(await remind({ room: 'Wohnzimmer' }), false)
  assert.equal(await remind({ remind: null }), true)
  await update(U.anna, id, { remind: false, place: ' ', care: null })
  p = await plant(id)
  assert.deepEqual(p, { ...want, remind: false, place: null, care: null })

  for (const bad of [{ name: '' }, { name: null }, { name: 'x'.repeat(41) }, { water_days: 0 }, { water_days: 61 }, { water_days: null },
    { species: 'x'.repeat(81) }, { room: 'x'.repeat(41) }, { care: [] }, { care: 'x' }, { care: { a: 'x'.repeat(8000) } },
    { household_id: H.carl }, { id: randomUUID() }, { created_by: U.anna }, { quatsch: 1 },
    { photo: photoPath(H.carl, id) }, { photo: photoPath(H.anna, P.anna) }, { photo: photoPath(H.anna, id, '_klein.jpg') },
    { photo: `${H.anna}/${id}/../x.jpg` }, { photo: 'x' }]) {
    await invalid(update(U.anna, id, bad))
    await invalid(add(U.anna, H.anna, bad))
  }
  for (const bad of [null, '[]', '"x"']) await invalid(val(U.anna, 'select hans.update_plant($1,$2)', [id, bad]))
  assert.deepEqual(await plant(id), p)
  await val(U.ben, 'select hans.remove_plant($1)', [id])
  assert.equal(await plant(id), undefined)
})

test('Logbuch: „Alle gegossen“ auf einmal, alles oder nichts, zurücknehmen auch durch andere', async () => {
  const a = await add(U.anna, H.anna), b = await add(U.anna, H.anna)
  const n = () => q('select count(*) from hans.plant_log where plant_id = any ($1)', [[a, b]])
  const ids = await log(U.ben, [a, b, a])
  assert.equal(ids.length, 2)
  assert.deepEqual((await rows(U.anna, 'select kind, user_id from hans.plant_log where id = any ($1)', [ids])),
    [{ kind: 'watered', user_id: U.ben }, { kind: 'watered', user_id: U.ben }])
  await denied(log(U.anna, [a, P.carl]))
  await denied(log(U.anna, [a, randomUUID()]))
  await invalid(log(U.anna, []))
  await invalid(log(U.anna, null))
  await invalid(log(U.anna, [a], 'gedüngt'))
  await invalid(log(U.anna, [a], null))
  await invalid(log(U.anna, [a], 'note', '  '))
  await invalid(log(U.anna, [a], 'note', 'x'.repeat(501)))
  await invalid(log(U.anna, [a, b], 'watered', null, photoPath(H.anna, a)))
  await invalid(log(U.anna, [a], 'watered', null, photoPath(H.anna, b)))
  assert.equal(await n(), 2)
  const photo = photoPath(H.anna, a)
  const [e] = await log(U.anna, [a], 'note', null, photo)
  assert.equal(await q('select photo from hans.plant_log where id = $1', [e]), photo)
  const undo = (who, x) => val(who, 'select hans.undo_log($1)', [x])
  assert.equal(await undo(U.carl, ids), 0)
  assert.equal(await undo(U.neu, ids), 0)
  assert.equal(await n(), 3)
  assert.equal(await undo(U.anna, ids), 2)
  assert.equal(await undo(U.anna, ids), 0, 'zweimal schadet nicht')
  await val(U.anna, 'select hans.remove_plant($1)', [a])
  assert.equal(await n(), 0, 'Pflanze weg, Logbuch weg')
})

const updateLog = (who, id, details) => val(who, 'select hans.update_log($1,$2)', [id, details])
const entryOf = async id => (await db.query('select * from hans.plant_log where id = $1', [id])).rows[0]

test('Eintrag ergänzen: nur Notiz und Foto, nur genannte Felder, Rückgängig greift weiter', async () => {
  const p = await add(U.anna, H.anna), photo = photoPath(H.anna, p), other = await add(U.anna, H.anna)
  const [id] = await log(U.ben, [p])
  await db.query(`update hans.plant_log set logged_at = now() - interval '3 days' where id = $1`, [id])
  const start = await entryOf(id)
  const overview = () => rows(U.anna, 'select * from hans.plant_overview where id = $1', [p])
  const plan = await overview()
  const is = async want => assert.deepEqual(await entryOf(id), { ...start, ...want })
  for (let i = 0; i < 2; i++) { // zweimal schadet nicht
    await updateLog(U.ben, id, { note: '  Milben ' })
    await is({ note: 'Milben' })
  }
  await updateLog(U.ben, id, { photo })
  await is({ note: 'Milben', photo })
  await updateLog(U.ben, id, {})
  await is({ note: 'Milben', photo })
  await updateLog(U.ben, id, { note: null })
  await is({ photo })
  await updateLog(U.ben, id, { photo: null, note: 'x'.repeat(500) })
  await is({ note: 'x'.repeat(500) })
  assert.deepEqual(await overview(), plan)
  for (const bad of [null, '[]', '"x"', { quatsch: 1 }, { note: 'a', kind: 'treated' }, { logged_at: '2020-01-01' }, { user_id: U.anna },
    { plant_id: other }, { id: randomUUID() }, { note: 'x'.repeat(501) }, { photo: 'x' }, { photo: photoPath(H.anna, other) },
    { photo: photoPath(H.carl, p) }, { photo: photo.replace('.jpg', '_klein.jpg') }]) await invalid(updateLog(U.ben, id, bad))
  await is({ note: 'x'.repeat(500) })

  // Eine reine Notiz braucht danach noch Notiz oder Foto
  const [n] = await log(U.ben, [p], 'note', 'Mücken')
  const empty = q => assert.rejects(q, e => e.code === '22023' && e.message === 'Notiz oder Foto fehlt')
  await empty(updateLog(U.ben, n, { note: ' ' }))
  await updateLog(U.ben, n, { note: null, photo })
  await empty(updateLog(U.ben, n, { photo: null }))
  assert.deepEqual([(await entryOf(n)).note, (await entryOf(n)).photo], [null, photo])

  assert.equal(await val(U.ben, 'select hans.undo_log($1)', [[id, n]]), 2)
  await denied(updateLog(U.ben, id, { note: 'weg' }))
})

test('Eintrag ergänzen: nur der eigene und nur als Mitglied, alles andere sieht gleich aus', async () => {
  const u = await addUser('kurz@example.com')
  await join(H.anna, u)
  await join(H.carl, u)
  const [mine] = await log(u, [P.anna]), [annas] = await log(U.anna, [P.anna]), [carls] = await log(U.carl, [P.carl])
  const same = p => assert.rejects(p, e => e.code === '42501' && e.message === 'kein Zugriff')
  await updateLog(u, mine, { note: 'meins' })
  const all = () => db.query('select * from hans.plant_log order by id').then(r => r.rows)
  const before = await all()
  // Mitglied im selben Haushalt, auch der Besitzer nicht, fremder Haushalt, unbekannt. Auch mit Unsinn als Angabe.
  for (const details of [{ note: 'x' }, { quatsch: 1 }, null]) {
    await same(updateLog(u, annas, details))
    await same(updateLog(U.anna, mine, details))
    await same(updateLog(U.ben, carls, details))
    await same(updateLog(U.neu, mine, details))
    await same(updateLog(U.anna, randomUUID(), details))
    await same(updateLog(U.anna, null, details))
  }
  await denied(updateLog('anon', mine, { note: 'x' }))
  assert.deepEqual(await all(), before)
  // Ausgetreten: der Eintrag ist ohne Person, auch nach einer Rückkehr nicht mehr der eigene
  await val(u, 'select hans.leave_household($1)', [H.anna])
  await same(updateLog(u, mine, { note: 'x' }))
  await join(H.anna, u)
  await same(updateLog(u, mine, { note: 'x' }))
  assert.deepEqual([(await entryOf(mine)).note, (await entryOf(mine)).user_id], ['meins', null])
  assert.equal(await val(U.anna, 'select hans.undo_log($1)', [[mine, annas]]), 2, 'löschen darf weiter jeder')
  await db.query('delete from auth.users where id = $1', [u])
})

test('Obergrenze 200 Pflanzen je Haushalt hält auch gleichzeitig', async () => {
  const h = await val(U.neu, 'select hans.create_household($1)', ['Voll'])
  await db.query(`insert into hans.plants (household_id, name, water_days) select $1, 'x', 7 from generate_series(1, 198)`, [h])
  const conns = await Promise.all(Array.from({ length: 6 }, () => s.connect()))
  const res = await Promise.allSettled(conns.map(c =>
    as(c, U.neu, f => f('select hans.add_plant($1,$2)', [h, { name: 'y', water_days: 7 }]))))
  assert.equal(res.filter(r => r.status === 'fulfilled').length, 2)
  for (const r of res) if (r.status === 'rejected') assert.match(r.reason.message, /Höchstens 200/)
  await val(U.neu, 'select hans.leave_household($1)', [h])
  assert.equal(await q('select count(*) from hans.plants where household_id = $1', [h]), 0)
})

// Trennung -------------------------------------------------------------------------------------------
const TABLES = ['plants', 'plant_log', 'plant_settings', 'push_devices', 'plant_reminders', 'plant_identify_uses']
const READABLE = ['plants', 'plant_log', 'plant_settings', 'plant_overview']

test('fremde Haushalte sehen und ändern nichts', async () => {
  await log(U.anna, [P.anna], 'watered', 'geheim')
  const before = await plant(P.anna)
  const logs = await q('select count(*) from hans.plant_log')
  const seen = async who => { // nacheinander, jede Abfrage in eigener Transaktion
    const out = []
    for (const t of READABLE) out.push(await rows(who, `select * from hans.${t}`))
    return out
  }
  for (const who of [U.carl, U.neu]) {
    assert.doesNotMatch(JSON.stringify(await seen(who)), new RegExp(`${H.anna}|${P.anna}|geheim`))
    await denied(add(who, H.anna))
    await denied(add(who, H.anna, {}, P.anna))
    await denied(update(who, P.anna, { name: 'x' }))
    await denied(val(who, 'select hans.remove_plant($1)', [P.anna]))
    await denied(log(who, [P.anna]))
    await denied(val(who, 'select hans.set_plant_settings($1,1,2,3)', [H.anna]))
    await denied(val(who, 'select hans.set_my_name($1,$2)', [H.anna, 'x']))
  }
  assert.deepEqual((await seen(U.neu)).flat(), [])
  // Fremd und nicht vorhanden sind nicht zu unterscheiden, auch nicht mit fremder ID beim Anlegen
  await denied(update(U.carl, randomUUID(), { name: 'x' }))
  await denied(val(U.carl, 'select hans.remove_plant($1)', [randomUUID()]))
  await denied(add(U.carl, H.carl, {}, P.anna))
  await denied(add(U.carl, null))
  assert.deepEqual(await plant(P.anna), before)
  assert.equal(await q('select count(*) from hans.plant_log'), logs)
  for (const list of await seen(U.ben)) assert.match(JSON.stringify(list), new RegExp(H.anna + '|' + P.anna))
})

test('Gegenprobe: ohne Zeilenrechte sähe Carl fremde Zeilen', async () => {
  for (const t of ['plants', 'plant_log', 'plant_settings']) {
    const key = t === 'plant_log' ? 'plant_id' : 'household_id', mine = t === 'plant_log' ? P.carl : H.carl
    const foreign = () => count(U.carl, `select 1 from hans.${t} where ${key} <> $1`, [mine])
    assert.equal(await foreign(), 0)
    await db.query(`alter table hans.${t} disable row level security`)
    assert.ok(await foreign() > 0, t)
    await db.query(`alter table hans.${t} enable row level security`)
  }
})

test('Rechte: anonym nichts, angemeldet nie direkt schreiben, Internes bleibt zu', async () => {
  for (const t of [...TABLES, 'plant_overview']) {
    await denied(rows('anon', `select * from hans.${t}`))
    for (const p of ['insert', 'update', 'delete', 'truncate'])
      assert.equal(await q(`select has_table_privilege('authenticated', 'hans.${t}', $1)`, [p]), false, `${t} ${p}`)
    assert.equal(await q(`select has_table_privilege('authenticated', 'hans.${t}', 'select')`), READABLE.includes(t), t)
  }
  const { rows: fns } = await db.query(`select p.proname n, has_function_privilege('anon', p.oid, 'execute') anon,
      has_function_privilege('authenticated', p.oid, 'execute') app, has_function_privilege('service_role', p.oid, 'execute') srv
    from pg_proc p where p.pronamespace = 'hans'::regnamespace
      and position('create function hans.' || p.proname || '(' in $1) > 0 order by 1`, [read('../migrations', M13)])
  assert.equal(fns.length, 21)
  assert.deepEqual(fns.filter(f => f.anon), [])
  assert.deepEqual(fns.filter(f => f.app).map(f => f.n), ['add_plant', 'is_plant_file', 'log_plants', 'my_plants', 'plant_next_day',
    'register_push', 'remove_plant', 'set_my_name', 'set_plant_settings', 'undo_log', 'unregister_push', 'update_log', 'update_plant'])
  assert.deepEqual(fns.filter(f => f.srv).map(f => f.n), ['plant_next_day', 'take_identify_use'])
  await denied(val(U.anna, 'select hans.take_identify_use($1)', [U.anna]))
  assert.ok((await rows('service_role', 'select * from hans.plant_overview')).length >= 2, 'für die Erinnerung')
})

// Speicher --------------------------------------------------------------------------------------------
test('Speicher: nur der Ordner des eigenen Haushalts, hans-firmware bleibt zu', async () => {
  const put = (who, name, bucket = 'hans-pflanzen') =>
    count(who, 'insert into storage.objects (bucket_id, name) values ($1,$2)', [bucket, name])
  const list = who => rows(who, 'select bucket_id, name from storage.objects order by name')
  const del = (who, name) => count(who, 'delete from storage.objects where name = $1', [name])
  const big = photoPath(H.anna, P.anna), small = big.replace('.jpg', '_klein.jpg'), foreign = photoPath(H.carl, P.carl)
  assert.equal(await put(U.anna, big), 1)
  assert.equal(await put(U.ben, small), 1)
  assert.equal(await put(U.carl, foreign), 1)
  assert.deepEqual((await list(U.ben)).map(o => o.name).sort(), [big, small].sort())
  assert.deepEqual((await list(U.carl)).map(o => o.name), [foreign])
  assert.deepEqual(await list(U.neu), [])
  assert.deepEqual(await list('anon'), [])

  const uuid = randomUUID()
  for (const [who, name, bucket] of [
    [U.carl, photoPath(H.anna, P.anna)], [U.neu, photoPath(H.anna, P.anna)], ['anon', photoPath(H.anna, P.anna)],
    [U.anna, photoPath(H.anna, P.anna), 'hans-firmware'], [U.anna, 'sparrow/V2.0/9.9.9.bin', 'hans-firmware'],
    [U.anna, `${H.anna}/${P.anna}/x.jpg`], [U.anna, `${H.anna}/${uuid}.jpg`], [U.anna, `${H.anna}/${P.anna}/${uuid}.png`],
    [U.anna, `${H.anna}/${P.anna}/${uuid}.jpg/x`], [U.anna, `${H.anna}/${P.anna}/${uuid}.jpg\n`], [U.anna, `${H.anna}/../${H.carl}/${uuid}.jpg`],
    [U.anna, `/${photoPath(H.anna, P.anna)}`], [U.anna, photoPath(H.anna.toUpperCase(), P.anna)], [U.anna, null],
  ]) await denied(put(who, name, bucket))

  for (const who of [U.carl, U.neu, 'anon']) assert.equal(await del(who, big), 0)
  assert.equal(await del(U.anna, 'sparrow/V2.0/1.1.0.bin'), 0)
  assert.equal(await count(U.anna, `update storage.objects set bucket_id = 'hans-firmware'`), 0, 'nichts lässt sich ändern oder verschieben')
  assert.equal(await del(U.ben, big), 1)
  assert.equal(await q(`select count(*) from storage.objects where bucket_id = 'hans-firmware'`), 1)
})

const LIMIT = /^hans_photo_limit: /
const fillPhotos = async (h, n) => db.query(`insert into storage.objects (bucket_id, name)
  select 'hans-pflanzen', $1 || '/' || gen_random_uuid() || '/' || gen_random_uuid() || '.jpg' from generate_series(1, $2::int)`, [h, n])
const photos = h => q(`select count(distinct replace(name, '_klein', '')) from storage.objects where bucket_id = 'hans-pflanzen' and name like $1 || '/%'`, [h])
const upload = (c, who, name) => as(c, who, f => f(`insert into storage.objects (bucket_id, name) values ('hans-pflanzen', $1)`, [name]))

test('Fotogrenze: 300 je Haushalt, zwei Dateien sind ein Foto, Löschen macht Platz', async () => {
  await db.query(`delete from storage.objects where bucket_id = 'hans-pflanzen'`)
  await fillPhotos(H.anna, 299) // ohne Pflanze, verwaiste zählen mit
  const last = photoPath(H.anna, P.anna), small = last.replace('.jpg', '_klein.jpg'), more = photoPath(H.anna, P.anna)
  await upload(db, U.ben, last)
  const full = p => assert.rejects(p, e => e.code === '42501' && LIMIT.test(e.message) && !/row-level security/.test(e.message))
  await full(upload(db, U.anna, more))
  await full(upload(db, 'service_role', more)) // Supabase schreibt am Ende an den Regeln vorbei
  await upload(db, U.ben, small) // das Vorschaubild zum letzten Foto passt noch
  assert.equal(await photos(H.anna), 300)
  // Fremde scheitern an der Regel und erfahren nicht, dass der Haushalt voll ist
  for (const who of [U.carl, U.neu]) await assert.rejects(upload(db, who, more), /row-level security/)
  await upload(db, U.carl, photoPath(H.carl, P.carl))
  await db.query(`insert into storage.objects (bucket_id, name) values ('hans-firmware', 'sparrow/V2.0/1.2.0.bin')`)
  await as(db, U.ben, f => f('delete from storage.objects where name = any ($1)', [[last, small]]))
  await upload(db, U.anna, more)
  await db.query(`delete from storage.objects where bucket_id = 'hans-pflanzen' or name like '%1.2.0.bin'`)
})

test('Fotogrenze hält auch bei gleichzeitigen Uploads, so wie Supabase sie abwickelt', async () => {
  await fillPhotos(H.anna, 295)
  const conns = await Promise.all(Array.from({ length: 12 }, () => s.connect()))
  const probe = async (c, name) => { // Probelauf als Nutzer, wird zurückgerollt
    await as(c, U.anna, async f => { await f(`insert into storage.objects (bucket_id, name) values ('hans-pflanzen', $1)`, [name]); throw new Error('probe') })
      .catch(e => { if (e.message !== 'probe') throw e })
  }
  const names = conns.map(() => photoPath(H.anna, P.anna))
  await Promise.all(conns.map((c, i) => probe(c, names[i]))) // alle kämen durch
  const res = await Promise.allSettled(conns.map((c, i) => upload(c, 'service_role', names[i])))
  assert.equal(res.filter(r => r.status === 'fulfilled').length, 5)
  for (const r of res) if (r.status === 'rejected') assert.match(r.reason.message, LIMIT)
  assert.equal(await photos(H.anna), 300)
  await db.query(`delete from storage.objects where bucket_id = 'hans-pflanzen'`)
})

// Mengengrenze ------------------------------------------------------------------------------------------
test('Mengengrenze: 20 je Person und Tag, 300 je Monat, auch bei gleichzeitigen Aufrufen', async () => {
  const conns = await Promise.all(Array.from({ length: 12 }, () => s.connect()))
  const take = (c, who) => as(c, 'service_role', f => f('select hans.take_identify_use($1)', [who])).then(one).then(r => r.status)
  const burst = async (n, who) => {
    const res = (await Promise.all(conns.map(async (c, i) => {
      const out = []
      for (let k = i; k < n; k += conns.length) out.push(await take(c, who(k)))
      return out
    }))).flat()
    return res.reduce((m, r) => ({ ...m, [r]: (m[r] ?? 0) + 1 }), {})
  }
  const day0 = `(now() at time zone 'Europe/Berlin')::date::timestamp at time zone 'Europe/Berlin'`
  const month0 = `date_trunc('month', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin'`
  const fill = (n, at) => db.query(`insert into hans.plant_identify_uses (used_at) select ${at} from generate_series(1, ${n})`)

  assert.deepEqual(await burst(36, () => U.anna), { ok: 20, user_limit: 16 })
  assert.equal(await take(db, U.ben), 'ok', 'je Person')
  await db.query(`update hans.plant_identify_uses set used_at = ${day0} - interval '1 second' where user_id = $1`, [U.anna])
  assert.equal(await take(db, U.anna), 'ok', 'gestern zählt nicht für heute')

  await db.query('delete from hans.plant_identify_uses')
  await fill(500, `${month0} - interval '1 second'`)
  await fill(295, month0)
  const many = [U.anna, U.ben, U.carl, U.neu]
  assert.deepEqual(await burst(36, k => many[k % 4]), { ok: 5, total_limit: 31 })
  // Ein gelöschtes Konto macht keinen Platz frei
  const gone = await addUser('weg@example.com')
  await db.query('update hans.plant_identify_uses set user_id = $1 where used_at >= ' + month0, [gone])
  await db.query('delete from auth.users where id = $1', [gone])
  assert.equal(await take(db, U.anna), 'total_limit')

  // Aufräumen: alt weg, laufender Monat bleibt
  await fill(3, `least(${month0}, now() - interval '31 days') - interval '1 second'`)
  await take(db, U.anna)
  assert.equal(await q(`select count(*) from hans.plant_identify_uses where used_at < least(${month0}, now() - interval '31 days')`), 0)
  assert.equal(await q(`select count(*) from hans.plant_identify_uses where used_at >= ${month0}`), 300)
  await db.query('delete from hans.plant_identify_uses')
  await invalid(val('service_role', 'select hans.take_identify_use(null)'))
})

// Mitteilungen, Name, Austreten ----------------------------------------------------------------------------
const TOKEN = n => `ExponentPushToken[${n}]`
const reg = (who, n, platform = 'ios') => val(who, 'select hans.register_push($1,$2)', [TOKEN(n), platform])
const owner = n => db.query('select user_id from hans.push_devices where token = $1', [TOKEN(n)]).then(r => r.rows[0]?.user_id)

test('Empfänger: wechselt mit der Anmeldung, nur der eigene lässt sich löschen, höchstens zehn', async () => {
  await reg(U.anna, 'handy')
  await reg(U.anna, 'handy')
  await val(U.carl, 'select hans.unregister_push($1)', [TOKEN('handy')])
  assert.equal(await owner('handy'), U.anna)
  await reg(U.ben, 'handy', 'android')
  assert.equal(await owner('handy'), U.ben)
  await val(U.ben, 'select hans.unregister_push($1)', [TOKEN('handy')])
  assert.equal(await owner('handy'), undefined)
  for (let i = 0; i < 12; i++) await reg(U.anna, `t${i}`)
  assert.equal(await q('select count(*) from hans.push_devices where user_id = $1', [U.anna]), 10)
  assert.deepEqual([await owner('t0'), await owner('t1'), await owner('t11')], [undefined, undefined, U.anna])
  await assert.rejects(reg(U.anna, 'x', 'windows'))
  await assert.rejects(val(U.anna, 'select hans.register_push($1,$2)', ['https://example.com', 'ios']))
  await db.query('delete from hans.push_devices')
})

test('Name: auch der Besitzer gibt sich einen, nur für sich und nur in diesem Haushalt', async () => {
  const names = () => rows(U.ben, 'select user_id, name from hans.household_members').then(r => Object.fromEntries(r.map(x => [x.user_id, x.name])))
  assert.deepEqual(await names(), { [U.anna]: null, [U.ben]: null })
  await val(U.anna, 'select hans.set_my_name($1,$2)', [H.anna, ' Anna '])
  assert.deepEqual(await names(), { [U.anna]: 'Anna', [U.ben]: null })
  await invalid(val(U.anna, 'select hans.set_my_name($1,$2)', [H.anna, ' ']))
  await denied(val('anon', 'select hans.set_my_name($1,$2)', [H.anna, 'x']))
})

for (const [how, act] of Object.entries({
  Austreten: u => val(u, 'select hans.leave_household($1)', [H.anna]),
  Entfernen: u => val(U.anna, 'select hans.remove_member($1,$2)', [H.anna, u]),
  'Konto löschen': u => val(u, 'select hans.delete_my_account()'),
})) test(`${how}: Einträge bleiben ohne Person, Zugriff und Empfänger sind weg`, async () => {
  const u = await addUser('gast@example.com')
  await join(H.anna, u)
  const p = await add(u, H.anna), [mine] = await log(u, [p]), [annas] = await log(U.anna, [p])
  await reg(u, 'gast')
  await act(u)
  assert.equal((await plant(p)).created_by, null)
  const who = id => q('select user_id from hans.plant_log where id = $1', [id])
  assert.equal(await who(mine), null)
  assert.equal(await who(annas), U.anna)
  assert.equal(await owner('gast'), undefined)
  assert.deepEqual(await rows(u, 'select id from hans.plants'), [])
  await denied(log(u, [p]))
  await db.query('delete from auth.users where id = $1', [u])
})

test('Austreten aus einem von zwei Haushalten: der andere bleibt unberührt, der Empfänger auch', async () => {
  const u = await addUser('zwei@example.com')
  await join(H.anna, u)
  await join(H.carl, u)
  const [a] = await log(u, [P.anna]), [c] = await log(u, [P.carl])
  await reg(u, 'zwei')
  await val(u, 'select hans.leave_household($1)', [H.anna])
  assert.equal(await q('select user_id from hans.plant_log where id = $1', [a]), null)
  assert.equal(await q('select user_id from hans.plant_log where id = $1', [c]), u)
  assert.equal(await owner('zwei'), u)
  await db.query('delete from auth.users where id = $1', [u])
})

test('gleichzeitig eintragen und entfernt werden: kein Name bleibt stehen, keine Blockade', async t => {
  const u = await addUser('eile@example.com')
  const [a, b] = [await s.connect(), await s.connect()]
  const waits = pid => q(`select wait_event_type = 'Lock' from pg_stat_activity where pid = $1`, [pid])
  const untilWaiting = async (c) => { for (let i = 0; i < 200; i++) { if (await waits(c.processID)) return; await new Promise(r => setTimeout(r, 10)) } assert.fail('wartet nicht') }
  // Schlägt etwas fehl, darf die offene Transaktion die folgenden Tests nicht aufhalten
  t.after(() => a.query('rollback'))
  // 1. Eintrag läuft noch, der Austritt wartet darauf
  await join(H.anna, u)
  await a.query('begin')
  await a.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: u })])
  await a.query('select hans.log_plants($1,$2)', [[P.anna], 'watered'])
  let other = as(b, u, f => f('select hans.leave_household($1)', [H.anna]))
  await untilWaiting(b)
  await a.query('commit')
  await other
  assert.equal(await q('select count(*) from hans.plant_log where user_id = $1', [u]), 0)
  // 2. Austritt läuft noch, der Eintrag wartet und wird dann abgelehnt
  await join(H.anna, u)
  await a.query('begin')
  await a.query('delete from hans.household_members where household_id = $1 and user_id = $2', [H.anna, u])
  other = as(b, u, f => f('select hans.log_plants($1,$2)', [[P.anna], 'watered']))
  const refused = denied(other)
  await untilWaiting(b)
  await a.query('commit')
  await refused
  // 3. Ebenso beim Ergänzen eines Eintrags
  await join(H.anna, u)
  const [mine] = await log(u, [P.anna])
  await a.query('begin')
  await a.query('delete from hans.household_members where household_id = $1 and user_id = $2', [H.anna, u])
  const late = denied(as(b, u, f => f('select hans.update_log($1,$2)', [mine, { note: 'zu spät' }])))
  await untilWaiting(b)
  await a.query('commit')
  await late
  assert.equal((await entryOf(mine)).note, null)
  await db.query('delete from auth.users where id = $1', [u])
})

test('der Letzte geht: Haushalt, Pflanzen, Logbuch, Gießtage und Erinnerungen sind weg', async () => {
  for (const end of ['select hans.leave_household($1)', 'select hans.delete_my_account() where $1::uuid is not null']) {
    const u = await addUser('letzter@example.com')
    const h = await val(u, 'select hans.create_household($1)', ['Kurz'])
    const p = await add(u, h)
    await log(u, [p])
    await db.query('insert into hans.plant_reminders (household_id, day) values ($1, current_date)', [h])
    await reg(u, 'letzter')
    await val(u, end, [h])
    for (const t of ['plants', 'plant_settings', 'plant_reminders'])
      assert.equal(await q(`select count(*) from hans.${t} where household_id = $1`, [h]), 0, t)
    assert.equal(await q('select count(*) from hans.plant_log where plant_id = $1', [p]), 0)
    assert.equal(await owner('letzter'), undefined)
    await db.query('delete from auth.users where id = $1', [u])
  }
})

// Einspielen --------------------------------------------------------------------------------------------
test('Prüfabfrage aus der Anleitung stimmt', async () => {
  const doc = read('../../docs/DATENBANK-EINSPIELEN.md').split('## 15. Pflanzen')[1]
  const { rows: [r] } = await db.query(doc.match(/```sql\n([\s\S]*?)```/)[1])
  assert.deepEqual(r, { app: true, offen: false, speicher_privat: true, giesstage: true, regel: true, fotogrenze: true,
    speicher_regeln: 'hans_pflanzen_delete, hans_pflanzen_insert, hans_pflanzen_read' })
})

test('zweimal einspielen bricht ab und ändert nichts', async () => {
  const n = await q('select count(*) from hans.plants')
  await assert.rejects(up(), /Migration 13 ist schon eingespielt/)
  await db.query('rollback')
  assert.equal(await q('select count(*) from hans.plants'), n)
})

test('Rückweg: alles Neue weg, Haushalte und Namen bleiben, Fotos sind zu, danach wieder einspielbar', async () => {
  const snapshot = () => q(`select jsonb_build_object(
    'rel', (select jsonb_agg(relname order by relname) from pg_class where relnamespace = 'hans'::regnamespace),
    'fn', (select jsonb_agg(oid::regprocedure::text order by oid::regprocedure::text) from pg_proc where pronamespace = 'hans'::regnamespace),
    'trg', (select jsonb_agg(tgname order by tgname) from pg_trigger where not tgisinternal),
    'pol', (select jsonb_agg(policyname order by policyname) from pg_policies))`)
  const members = () => db.query('select * from hans.household_members order by user_id').then(r => r.rows)
  const kept = await members(), withPlants = await snapshot()
  await as(db, U.anna, f => f(`insert into storage.objects (bucket_id, name) values ('hans-pflanzen', $1)`, [photoPath(H.anna, P.anna)]))
  await down()
  const without = await snapshot()
  assert.doesNotMatch(JSON.stringify(without), /plant|push|pflanzen|require_member|clean_text|clean_photo|identify|set_my_name/)
  assert.deepEqual(await members(), kept)
  assert.deepEqual(await rows(U.anna, 'select * from storage.objects'), [])
  await val(U.neu, 'select hans.leave_household($1)', [await val(U.neu, 'select hans.create_household($1)', ['Alt'])])
  await up()
  assert.deepEqual(await snapshot(), withPlants)
  assert.equal(await val(U.carl, 'select count(*) from hans.plant_settings'), 1)
  await add(U.ben, H.anna)
  await down()
  assert.deepEqual(await snapshot(), without)
  await up()
})
