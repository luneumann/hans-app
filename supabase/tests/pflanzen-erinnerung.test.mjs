// Gieß-Erinnerungen und Aufräumen (Migration 14) samt Edge Function plants-cron gegen ein echtes Postgres.
// Nichts geht ins Netz: Expo ist hier nachgebaut.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { startDb, as, one, migration, read } from './db.mjs'
import { handle, listNames, messagesFor, MAX_FILES } from '../functions/plants-cron/handler.ts'
import { send, receipts } from '../functions/plants-cron/push.ts'

const M13 = '20261228001300_pflanzen.sql', M14 = '20261228001400_pflanzen_erinnerung.sql'
const up = () => db.query(read('../migrations', M14))
const down = () => db.query(read('../rollback', M14))
const SECRET = 'g'.repeat(64), HASH = createHash('sha256').update(SECRET).digest('hex')

let s, db
const U = {}, H = {}
const q = async (sql, args) => one(await db.query(sql, args))
const val = (who, sql, args) => as(db, who, f => f(sql, args)).then(one)
const svc = (sql, args, c = db) => as(c, 'service_role', f => f(sql, args)).then(one)
const addUser = email => q('insert into auth.users (email) values ($1) returning id', [email])
const token = n => `ExponentPushToken[${n}]`
const register = (who, n) => val(who, 'select hans.register_push($1,$2)', [token(n), 'ios'])
const take = (at, c) => svc('select hans.take_plant_reminders($1)', [at], c).then(r => r.homes)
const settings = (h, main, second, hour = 10) => db.query('update hans.plant_settings set main_day=$2, second_day=$3, remind_hour=$4 where household_id=$1', [h, main, second, hour])
let second = 0
/** Pflanze, zuletzt gegossen am Mittag dieses Tages. Jede ist eine Sekunde jünger als die davor */
async function plant(h, name, days, watered, extra = {}) {
  const id = await q('insert into hans.plants (household_id, name, water_days, created_at, remind) values ($1,$2,$3,$4,$5) returning id',
    [h, name, days, new Date(Date.parse('2026-12-01T11:00:00Z') + second++ * 1000).toISOString(), extra.remind ?? true])
  if (watered) await water(id, `${watered}T11:00:00Z`)
  return id
}
const water = (id, at) => db.query(`insert into hans.plant_log (plant_id, kind, logged_at) values ($1,'watered',$2)`, [id, at])
/** Läuft jede volle Stunde wie der Zeitplan. Antwort: „03. 10h Fred“ je Mitteilung, deutsche Zeit */
async function run(from, days, each = async () => {}) {
  const out = []
  for (let t = Date.parse(from), i = 0; i < days * 24; i++, t += 3600e3) {
    await each(new Date(t))
    for (const h of await take(new Date(t).toISOString())) {
      const [d, hour] = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', hour: '2-digit' }).format(new Date(t)).split(', ')
      out.push(`${d.slice(0, 2)}. ${parseInt(hour)}h ${h.names.join('+')}${h.again ? ' nochmal' : ''}`)
    }
  }
  return out
}

before(async () => {
  s = await startDb()
  db = s.db
  await s.root.query(`create role supabase_storage_admin; create schema storage authorization supabase_storage_admin;
    set role supabase_storage_admin;
    create table storage.buckets (id text primary key, name text not null, public boolean default false,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text,
      created_at timestamptz default now(), updated_at timestamptz default now(), unique (bucket_id, name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to postgres, anon, authenticated, service_role;
    grant all on storage.buckets, storage.objects to postgres, service_role;
    reset role; grant supabase_storage_admin to postgres;
    insert into storage.buckets (id, name) values ('hans-firmware', 'hans-firmware')`)
  for (const n of ['anna', 'ben', 'carl']) U[n] = await addUser(`${n}@example.com`)
  for (const n of [1, 2]) await db.query(migration(n))
  const refused = async why => { await assert.rejects(up(), why); await db.query('rollback') }
  await refused(/Zuerst 20261228001300/)
  await db.query(read('../migrations', M13))
  // Nachgebaut: pg_cron, pg_net und Vault, so weit die Migration sie benutzt
  await refused(/pg_cron einschalten/)
  await s.root.query(`create schema cron; create table cron.job (jobid bigserial, jobname text unique, schedule text, command text);
    create function cron.schedule(text, text, text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command)
      values ($1,$2,$3) on conflict (jobname) do update set schedule = $2, command = $3 returning jobid $$;
    create function cron.unschedule(job_name text) returns boolean language sql as $$ delete from cron.job where jobname = $1 returning true $$;
    grant usage on schema cron to postgres; grant all on all tables in schema cron to postgres; grant all on all sequences in schema cron to postgres`)
  await refused(/pg_net einschalten/)
  await s.root.query(`create schema net; create table net.calls (url text, body jsonb, headers jsonb, ms int);
    create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000)
      returns bigint language sql as $$ insert into net.calls values (url, body, headers, timeout_milliseconds); select 1::bigint $$;
    grant usage on schema net to public; grant all on net.calls to postgres`)
  await refused(/Vault fehlt/)
  await s.root.query(`create schema vault; create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
    grant usage on schema vault to postgres; grant all on vault.decrypted_secrets to postgres`)
  await refused(/hans_project_url/)
  await db.query(`insert into vault.decrypted_secrets values ('hans_project_url', 'https://beispiel.test/')`)
  await refused(/ohne Schrägstrich/)
  await db.query(`update vault.decrypted_secrets set decrypted_secret = 'https://beispiel.test'`)
  await refused(/hans_plants_cron_secret/)
  await db.query(`insert into vault.decrypted_secrets values ('hans_plants_cron_secret', $1)`, [SECRET])
  await up()
  H.anna = await val(U.anna, 'select hans.create_household($1)', ['Anna'])
  H.carl = await val(U.carl, 'select hans.create_household($1)', ['Carl'])
  await db.query(`insert into hans.household_members (household_id, user_id, role) values ($1,$2,'member')`, [H.anna, U.ben])
})
after(() => s?.stop())
beforeEach(async () => {
  await db.query('delete from hans.plants; delete from hans.plant_reminders; delete from hans.push_devices; delete from storage.objects')
  for (const h of [H.anna, H.carl]) await settings(h, 7, 3)
  await register(U.anna, 'anna')
})

// Wann --------------------------------------------------------------------------------------------------
// 3. Januar 2027 ist ein Sonntag. Drei Wochen, jede Stunde ein Lauf, niemand gießt.
test('Gießtag und einmal am Tag danach, dann erst wieder am nächsten Gießtag', async () => {
  await plant(H.anna, 'Fred', 7, '2026-12-27')
  assert.deepEqual(await run('2026-12-28T00:00:00Z', 21), ['03. 10h Fred', '04. 10h Fred nochmal', '10. 10h Fred', '11. 10h Fred nochmal', '17. 10h Fred'])
})

test('der zweite Gießtag zählt nur für durstige Pflanzen, genannt werden dann alle fälligen', async () => {
  await plant(H.anna, 'Fred', 7, '2026-12-27')
  await plant(H.anna, 'Olga', 4, '2026-12-30')
  assert.deepEqual(await run('2026-12-31T00:00:00Z', 9), ['03. 10h Fred+Olga', '04. 10h Fred+Olga nochmal', '06. 10h Fred+Olga', '07. 10h Fred+Olga nochmal'])
})

test('ohne zweiten Tag bleibt es beim Haupttag, auch für durstige', async () => {
  await settings(H.anna, 7, null)
  await plant(H.anna, 'Olga', 2, '2026-12-27')
  assert.deepEqual(await run('2026-12-28T00:00:00Z', 14), ['03. 10h Olga', '04. 10h Olga nochmal', '10. 10h Olga'])
})

test('zwei Gießtage hintereinander: eine Mitteilung am Tag, und nur durstige bekommen den dritten', async () => {
  await settings(H.anna, 7, 1)
  await plant(H.anna, 'Fred', 7, '2026-12-27')
  assert.deepEqual(await run('2026-12-29T00:00:00Z', 9), ['03. 10h Fred', '04. 10h Fred nochmal'])
  await db.query('delete from hans.plant_reminders')
  await plant(H.anna, 'Olga', 3, '2026-12-31')
  assert.deepEqual(await run('2027-01-01T00:00:00Z', 6), ['03. 10h Fred+Olga', '04. 10h Fred+Olga', '05. 10h Fred+Olga nochmal'])
})

test('hat jemand gegossen, entfällt sie. Teilweise gegossen: nur der Rest', async () => {
  const fred = await plant(H.anna, 'Fred', 7, '2026-12-27'), efi = await plant(H.anna, 'Efi', 6, '2026-12-27')
  const at = (iso, f) => async t => { if (t.toISOString().startsWith(iso)) await f() }
  assert.deepEqual(await run('2027-01-02T00:00:00Z', 4, at('2027-01-03T12', () => water(efi, '2027-01-03T12:00:00Z'))), ['03. 10h Fred+Efi', '04. 10h Fred nochmal'])
  await db.query('delete from hans.plant_reminders')
  await water(fred, '2027-01-03T08:00:00Z')
  assert.deepEqual(await run('2027-01-03T00:00:00Z', 5), [])
})

test('ausgeschaltete Erinnerung: die Pflanze kommt nie vor', async () => {
  await plant(H.anna, 'Still', 7, '2026-12-27', { remind: false })
  assert.deepEqual(await run('2027-01-02T00:00:00Z', 4), [])
  await plant(H.anna, 'Fred', 7, '2026-12-27')
  assert.deepEqual(await run('2027-01-03T00:00:00Z', 1), ['03. 10h Fred'])
})

test('Fenster: ein ausgefallener Lauf wird bis zu zwei Stunden später nachgeholt, nicht mehr abends', async () => {
  await plant(H.anna, 'Fred', 7, '2026-12-27')
  for (const [at, n] of [['2027-01-03T08:59:59Z', 0], ['2027-01-03T12:00:00Z', 0], ['2027-01-03T11:59:00Z', 1], ['2027-01-03T11:59:30Z', 0]]) assert.equal((await take(at)).length, n, at)
  await settings(H.anna, 7, 3, 23)
  assert.equal((await take('2027-01-03T23:00:00Z')).length, 0) // schon Montag, 0 Uhr
  assert.equal((await take('2027-01-04T22:00:00Z')).length, 1)
})

test('Zeitumstellung: genau eine Mitteilung, auch wenn es die Stunde nicht oder zweimal gibt', async () => {
  await settings(H.anna, 7, 3, 2)
  await plant(H.anna, 'Fred', 7, '2027-03-21')
  assert.deepEqual(await run('2027-03-27T12:00:00Z', 1), ['28. 3h Fred'])
  await plant(H.anna, 'Olga', 60, '2027-09-01')
  assert.deepEqual(await run('2027-10-30T12:00:00Z', 1), ['31. 2h Fred+Olga'])
})

// Wer ------------------------------------------------------------------------------------------------------
test('alle Handys des Haushalts, sonst niemand. Ohne Empfänger wird nichts vermerkt', async () => {
  await plant(H.anna, 'Fred', 7, '2026-12-27')
  await plant(H.carl, 'Olga', 7, '2026-12-27')
  await register(U.ben, 'ben')
  const homes = await take('2027-01-03T09:00:00Z')
  assert.deepEqual(homes, [{ household: H.anna, names: ['Fred'], count: 1, again: false, tokens: [token('anna'), token('ben')] }])
  assert.equal(await q('select count(*) from hans.plant_reminders where household_id = $1', [H.carl]), 0)
  await register(U.carl, 'carl') // schaltet um 10:30 ein
  assert.deepEqual((await take('2027-01-03T10:00:00Z')).map(h => h.tokens), [[token('carl')]])
})

test('gleichzeitige Läufe: jeder Haushalt genau einmal', async () => {
  await plant(H.anna, 'Fred', 7, '2026-12-27')
  const all = await Promise.all(Array.from({ length: 8 }, async () => take('2027-01-03T09:00:00Z', await s.connect())))
  assert.equal(all.flat().length, 1)
})

test('alte Vermerke verschwinden nach einem Monat', async () => {
  await db.query(`insert into hans.plant_reminders (household_id, day) values ($1,'2026-12-02'),($1,'2026-12-03')`, [H.anna])
  await take('2027-01-03T03:00:00Z')
  assert.equal(await q('select string_agg(day::text, \',\') from hans.plant_reminders'), '2026-12-03')
})

test('Rechte: nur die Service-Rolle, den Aufruf des Zeitplans niemand', async () => {
  const { rows } = await db.query(`select p.proname as f, array(select r from unnest(array['anon','authenticated','service_role']) r
      where has_function_privilege(r, p.oid, 'execute')) as who from pg_proc p where pronamespace = 'hans'::regnamespace
      and position('create function hans.' || p.proname || '(' in $1) > 0 order by 1`, [read('../migrations', M14)])
  assert.deepEqual(Object.fromEntries(rows.map(r => [r.f, r.who])), { call_plants_cron: [], note_push: ['service_role'], open_push_tickets: ['service_role'],
    orphan_plant_photos: ['service_role'], settle_push_tickets: ['service_role'], take_plant_reminders: ['service_role'] })
  for (const r of ['anon', 'authenticated']) assert.equal(await q(`select has_table_privilege($1,'hans.push_tickets','select')`, [r]), false)
})

// Quittungen --------------------------------------------------------------------------------------------------
const tokens = () => q(`select coalesce(string_agg(token, ',' order by token), '') from hans.push_devices`)
const age = min => new Date(Date.now() - min * 60e3).toISOString()
const refreshed = (n, min) => db.query('update hans.push_devices set updated_at = $2 where token = $1', [token(n), age(min)])
const note = (accepted, gone, since) => svc('select hans.note_push($1,$2,$3)', [accepted, gone, since])

test('unbekannte Empfänger verschwinden, neu angemeldete bleiben', async () => {
  await register(U.ben, 'ben')
  await refreshed('ben', 60)
  await note({}, [token('anna'), token('ben')], age(30)) // anna hat sich eben erst angemeldet
  assert.equal(await tokens(), token('anna'))
})

test('Quittungen: erst nach 15 Minuten, höchstens einen Tag, weg mit dem Empfänger', async () => {
  await register(U.ben, 'ben')
  await refreshed('anna', 3000); await refreshed('ben', 3000)
  await note({ frisch: token('anna'), fremd: token('weg') }, [], age(5))
  await note({ alt: token('anna'), ben: token('ben') }, [], age(60))
  await note({ uralt: token('anna') }, [], age(60 * 25))
  assert.deepEqual(await svc('select hans.open_push_tickets()'), ['alt', 'ben'])
  await svc('select hans.settle_push_tickets($1,$2)', [['alt', 'ben'], ['ben']])
  assert.equal(await tokens(), token('anna'))
  assert.equal(await q(`select string_agg(ticket, ',') from hans.push_tickets`), 'frisch')
  await val(U.anna, 'select hans.unregister_push($1)', [token('anna')])
  assert.equal(await q('select count(*) from hans.push_tickets'), 0)
})

// Fotos ------------------------------------------------------------------------------------------------------------
const file = (h, p = randomUUID()) => `${h}/${p}/${randomUUID()}.jpg`
const small = f => f.replace('.jpg', '_klein.jpg')
const store = async (name, hours, bucket = 'hans-pflanzen') => (await db.query(`insert into storage.objects (bucket_id, name, created_at, updated_at)
  values ($1,$2, now() - $3 * interval '1 hour', now() - $3 * interval '1 hour')`, [bucket, name, hours]), name)
const orphans = (max = 500) => svc('select hans.orphan_plant_photos($1)', [max])

test('verwaist ist nur, worauf nichts zeigt, was alt genug ist und wie ein Pflanzenfoto heißt', async () => {
  const p = await plant(H.anna, 'Fred', 7)
  const hero = file(H.anna, p), logged = file(H.anna, p), old = file(H.anna, p), fresh = file(H.anna, p), foreign = file(randomUUID())
  for (const f of [hero, logged, old]) { await store(f, 48); await store(small(f), 48) }
  await store(fresh, 23.9); await store(foreign, 72)
  for (const odd of ['notiz.jpg', `${H.anna}/x.jpg`, old.toUpperCase()]) await store(odd, 99)
  await store(file(H.anna, p), 99, 'hans-firmware')
  await db.query('update hans.plants set photo = $2 where id = $1', [p, hero])
  await db.query(`insert into hans.plant_log (plant_id, kind, photo) values ($1,'note',$2)`, [p, logged])
  assert.deepEqual(await orphans(), [foreign, old, small(old)].sort((a, b) => (b === foreign) - (a === foreign) || (a < b ? -1 : 1)))
  assert.equal((await orphans(1)).length, 1)
  assert.equal((await orphans(-1)).length, 0)
  await val(U.anna, 'select hans.remove_plant($1)', [p]) // gelöschte Pflanze: jetzt auch ihre Bilder
  assert.equal((await orphans()).length, 7)
})

test('verdeckte Zeilen ergeben einen Fehler, nie ein verwaistes Foto', async () => {
  const p = await plant(H.anna, 'Fred', 7), f = await store(file(H.anna, p), 48)
  await db.query('update hans.plants set photo = $2 where id = $1', [p, f])
  await db.query('alter table hans.plants force row level security')
  await s.root.query('alter role postgres nobypassrls')
  try { await assert.rejects(orphans(), /row-level security/) } finally {
    await s.root.query('alter role postgres bypassrls')
    await db.query('alter table hans.plants no force row level security')
  }
})

// Function gegen die Datenbank ------------------------------------------------------------------------------------------
const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
/** Nachgebautes Expo. answer(Nachricht) → Ticket */
function expo(answer = (m, i) => ({ status: 'ok', id: `t-${i}-${m.to}` })) {
  const sent = []
  return { sent, fetch: async (url, init) => { const list = JSON.parse(init.body); sent.push(...list); return json({ data: list.map(answer) }) } }
}
const deps = (c, fetch, extra = {}) => ({
  take: () => svc('select hans.take_plant_reminders($1)', ['2027-01-03T09:00:00Z'], c),
  notePush: (...a) => svc('select hans.note_push($1,$2,$3)', a, c),
  openTickets: () => svc('select hans.open_push_tickets()', [], c),
  settleTickets: (...a) => svc('select hans.settle_push_tickets($1,$2)', a, c),
  orphans: m => svc('select hans.orphan_plant_photos($1)', [m], c),
  removePhotos: async paths => paths.length,
  net: { fetch, sleep: async () => {} }, ...extra,
})
async function call(job, d, { secret = SECRET, cfg = { secretSha256: HASH }, ...init } = {}) {
  const lines = [], old = console.error
  console.error = (...a) => lines.push(a.map(String).join(' '))
  try {
    const res = await handle(new Request('https://x.test', { method: 'POST', headers: { 'x-cron-secret': secret }, body: JSON.stringify({ job }), ...init }), cfg, d)
    return { status: res.status, body: await res.json(), log: lines.join('\n') }
  } finally { console.error = old }
}

test('zwei Läufe zugleich und einer danach: jedes Handy bekommt genau eine Mitteilung', async () => {
  await plant(H.anna, 'Fred', 7, '2026-12-27')
  await register(U.ben, 'ben')
  const e = expo()
  const rs = await Promise.all([1, 2].map(async () => call('reminders', deps(await s.connect(), e.fetch))))
  await call('reminders', deps(db, e.fetch))
  assert.deepEqual(rs.map(r => r.status), [200, 200])
  assert.deepEqual(e.sent.map(m => [m.to, m.title, m.body]).sort(), [[token('anna'), 'Heute gießen', 'Fred'], [token('ben'), 'Heute gießen', 'Fred']])
  assert.equal(await q('select count(*) from hans.push_tickets'), 2)
})

test('scheitert der Versand, kommt an diesem Tag nichts mehr. Kein Name und kein Empfänger im Protokoll', async () => {
  await plant(H.anna, 'Geheimfred', 7, '2026-12-27')
  let n = 0
  const r = await call('reminders', deps(db, async () => { n++; throw new Error(`Geheimfred ${token('anna')}`) }))
  assert.equal(n, 1)
  assert.deepEqual(r.body.reminders, { homes: 1, sent: 0, gone: 0, errors: { no_answer: 1 } })
  assert.doesNotMatch(r.log + JSON.stringify(r.body), /Geheimfred|PushToken/)
  const e = expo()
  await call('reminders', deps(db, e.fetch))
  assert.equal(e.sent.length, 0)
})

test('DeviceNotRegistered löscht den Empfänger, gleich beim Versand und später über die Quittung', async () => {
  await plant(H.anna, 'Fred', 7, '2026-12-27')
  await register(U.ben, 'ben')
  await refreshed('anna', 120); await refreshed('ben', 120)
  const e = expo(m => m.to === token('ben') ? { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: 'spaeter' })
  assert.equal((await call('reminders', deps(db, e.fetch))).body.reminders.gone, 1)
  assert.equal(await tokens(), token('anna'))
  await db.query('update hans.push_tickets set sent_at = $1', [age(60)])
  const r = await call('reminders', deps(db, async (url, init) => {
    assert.match(url, /getReceipts$/)
    assert.deepEqual(JSON.parse(init.body), { ids: ['spaeter'] })
    return json({ data: { spaeter: { status: 'error', details: { error: 'DeviceNotRegistered' } } } })
  }))
  assert.deepEqual(r.body.receipts, { checked: 1, gone: 1, errors: {} })
  assert.equal(await tokens(), '')
})

test('Aufräumen: in Paketen und mit Obergrenze, beim ersten Fehler ist Schluss', async () => {
  const names = Array.from({ length: 510 }, () => file(randomUUID()))
  await db.query(`insert into storage.objects (bucket_id, name, created_at, updated_at) select 'hans-pflanzen', n, now() - interval '2 days', now() - interval '2 days' from unnest($1::text[]) n`, [names])
  const parts = []
  const ok = await call('photos', deps(db, null, { removePhotos: async p => (parts.push(p.length), p.length) }))
  assert.deepEqual([ok.status, ok.body, parts], [200, { photos: { found: MAX_FILES, removed: 500 } }, [100, 100, 100, 100, 100]])
  let n = 0
  const bad = await call('photos', deps(db, null, { removePhotos: async () => { if (++n === 2) throw new Error('geheim'); return 100 } }))
  assert.deepEqual([bad.status, n], [500, 2])
  assert.doesNotMatch(bad.log, /geheim/)
})

test('Aufräumen: scheitert die Abfrage oder ist die Liste seltsam, wird nichts gelöscht', async () => {
  const never = { removePhotos: async () => assert.fail('gelöscht') }
  const good = file(H.anna)
  for (const orphans of [async () => { throw new Error('x') }, async () => null, async () => [good, '../andere.jpg'], async () => [good, null], async () => Array(501).fill(good)])
    assert.equal((await call('photos', deps(db, null, { ...never, orphans }))).status, 500)
  assert.deepEqual((await call('photos', deps(db, null, { ...never, orphans: async () => [] }))).body, { photos: { found: 0, removed: 0 } })
})

test('ohne richtiges Geheimnis passiert nichts', async () => {
  const none = new Proxy({}, { get: () => assert.fail('benutzt') })
  for (const [init, status] of [[{ secret: 'x'.repeat(64) }, 401], [{ secret: '' }, 401], [{ secret: HASH }, 401], [{ cfg: {} }, 503], [{ cfg: { secretSha256: SECRET } }, 503], [{ method: 'GET', body: undefined }, 405], [{ body: 'kaputt' }, 400]])
    assert.equal((await call('photos', none, init)).status, status)
  assert.equal((await call('alles', none)).status, 400)
})

// Versand, ohne Datenbank ------------------------------------------------------------------------------------------------
const msgs = n => Array.from({ length: n }, (_, i) => ({ to: token(i) }))
const net = f => ({ fetch: f, sleep: async () => {} })

test('Pakete zu höchstens 100', async () => {
  const sizes = []
  const r = await send(msgs(230), net(async (u, i) => { const l = JSON.parse(i.body); sizes.push(l.length); return json({ data: l.map(m => ({ status: 'ok', id: m.to })) }) }))
  assert.deepEqual([sizes, Object.keys(r.accepted).length], [[100, 100, 30], 230])
})

test('ein unzulässiger Empfänger sperrt die anderen nicht aus', async () => {
  const got = []
  const r = await send(msgs(100), net(async (u, i) => {
    const l = JSON.parse(i.body)
    if (l.some(m => m.to === token(37))) return json({ errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS', message: token(37) }] }, 400)
    got.push(...l.map(m => m.to))
    return json({ data: l.map(m => ({ status: 'ok', id: m.to })) })
  }))
  assert.equal(got.length, 99)
  assert.equal(new Set(got).size, 99)
  assert.deepEqual(r.errors, { PUSH_TOO_MANY_EXPERIENCE_IDS: 1 })
})

test('zu viele Anfragen: später noch einmal. Fehler beim Dienst: nicht noch einmal, es könnte angekommen sein', async () => {
  let n = 0
  const later = await send(msgs(2), net(async (u, i) => ++n < 3 ? json({ errors: [{ code: 'TOO_MANY_REQUESTS' }] }, 429) : json({ data: JSON.parse(i.body).map(m => ({ status: 'ok', id: m.to })) })))
  assert.deepEqual([n, Object.keys(later.accepted).length], [3, 2])
  for (const [answer, code] of [[() => json({}, 503), 'http_503'], [() => new Response('<html>'), 'http_200'], [() => json({ errors: [{ code: 'TOO_MANY_REQUESTS' }] }, 429), 'TOO_MANY_REQUESTS']]) {
    n = 0
    const r = await send(msgs(2), net(async () => (n++, answer())))
    assert.deepEqual([r.errors, n], [{ [code]: 2 }, code === 'TOO_MANY_REQUESTS' ? 3 : 1])
  }
})

test('Quittungen: fehlende bleiben offen, andere Fehler löschen niemanden', async () => {
  const r = await receipts(['a', 'b', 'c', 'toString'], net(async () => json({ data: { a: { status: 'ok' }, b: { status: 'error', details: { error: 'InvalidCredentials' } } } })))
  assert.deepEqual(r, { done: ['a', 'b'], gone: [], errors: { InvalidCredentials: 1 } })
  assert.deepEqual((await receipts(['a'], net(async () => json({}, 500)))).done, [])
})

test('Text und Aufbau der Mitteilung', () => {
  assert.deepEqual([[['Fred'], 1], [['Fred', 'Olga'], 2], [['Fred', 'Olga', 'Efi'], 3], [['Fred', 'Olga', 'Efi'], 5]].map(a => listNames(...a)), ['Fred', 'Fred und Olga', 'Fred, Olga und Efi', 'Fred, Olga und 3 weitere'])
  const [m] = messagesFor({ household: H.anna, names: ['Fred'], count: 1, again: true, tokens: [token('a')] })
  assert.equal(m.title, 'Noch nicht gegossen')
  assert.deepEqual(m.data, { open: 'plants', household: H.anna })
  assert.ok(m.collapseId.length <= 64) // mehr nimmt Apple nicht an
  assert.match(read('../../mobile/src/lib/push/phone.ts'), new RegExp(`CHANNEL = "${m.channelId}"`))
})

// Zeitplan und Einspielen ----------------------------------------------------------------------------------------------------
test('Zeitplan ruft die Function mit dem Geheimnis aus dem Vault auf', async () => {
  const { rows } = await db.query('select jobname, schedule, command from cron.job order by jobname')
  assert.deepEqual(rows.map(r => [r.jobname, r.schedule]), [['hans-pflanzen-erinnerung', '0 * * * *'], ['hans-pflanzen-fotos', '40 3 * * *']])
  for (const r of rows) await db.query(r.command)
  const calls = (await db.query('select * from net.calls')).rows
  assert.deepEqual(calls.map(c => c.body.job), ['reminders', 'photos'])
  assert.equal(calls[0].url, 'https://beispiel.test/functions/v1/plants-cron')
  assert.equal(calls[0].headers['x-cron-secret'], SECRET)
  assert.doesNotMatch(JSON.stringify(rows), /beispiel|ggg/) // weder Adresse noch Geheimnis im Zeitplan
})

test('Anleitung: Geheimnis und Prüfabfrage stimmen', async () => {
  const doc = read('../../docs/DATENBANK-EINSPIELEN.md').split('## 16.')[1].split('\n## ')[0]
  const sql = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)].map(m => m[1])
  assert.equal(one(await db.query(sql.find(x => x.includes('sha256')))), HASH)
  const { rows: [r] } = await db.query(sql.find(x => x.includes('as offen')))
  assert.deepEqual(r, { zeitplan: 2, annahme: true, offen: false, vault: true })
})

test('zweimal einspielen bricht ab, Rückweg nimmt nur das Neue weg, danach wieder einspielbar', async () => {
  await assert.rejects(up(), /Migration 14 ist schon eingespielt/)
  await db.query('rollback')
  const p = await plant(H.anna, 'Fred', 7)
  const all = () => q(`select jsonb_build_object('r', (select jsonb_agg(relname order by relname) from pg_class where relnamespace = 'hans'::regnamespace),
    'f', (select jsonb_agg(oid::regprocedure::text order by oid::regprocedure::text) from pg_proc where pronamespace = 'hans'::regnamespace), 'j', (select jsonb_agg(jobname order by jobname) from cron.job))`)
  const full = await all()
  await down()
  const less = await all()
  assert.doesNotMatch(JSON.stringify(less), /ticket|cron|orphan|note_push|take_plant|hans-pflanzen/)
  assert.equal(await q('select count(*) from hans.plants where id = $1', [p]), 1)
  assert.equal(await tokens(), token('anna'))
  await up()
  assert.deepEqual(await all(), full)
})
