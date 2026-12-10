// Startet ein echtes Postgres mit nachgebautem altem Stand.
import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const here = import.meta.dirname
export const read = (...p) => readFileSync(join(here, ...p), 'utf8')
export const migrations = readdirSync(join(here, '../migrations')).filter(f => f.endsWith('.sql')).sort()
export const migration = n => read('../migrations', migrations[n - 1])
export const rollback = n => read('../rollback', migrations[n - 1])

pg.types.setTypeParser(20, Number) // bigint

export async function startDb() {
  const dir = mkdtempSync(join(tmpdir(), 'hans-pg-'))
  const port = 40000 + Math.floor(Math.random() * 20000)
  const server = new EmbeddedPostgres({
    databaseDir: dir, user: 'supabase_admin', password: 'test', port, persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {},
  })
  await server.initialise()
  await server.start()
  const open = async (user) => {
    const c = new pg.Client({ host: '127.0.0.1', port, user, password: 'test', database: 'postgres' })
    await c.connect()
    return c
  }
  const root = await open('supabase_admin')
  await root.query(read('legacy.sql'))
  const db = await open('postgres')
  const extra = []
  return {
    root, db,
    connect: async () => { const c = await open('postgres'); extra.push(c); return c },
    async stop() {
      for (const c of [...extra, db, root]) await c.end()
      await server.stop()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

/** Führt Abfragen so aus wie die Supabase-API: mit Rolle und angemeldetem Nutzer. */
export async function as(client, who, fn) {
  const role = who === 'anon' || who === 'service_role' ? who : 'authenticated'
  const claims = role === 'authenticated' ? JSON.stringify({ sub: who }) : '{}'
  await client.query('begin')
  try {
    await client.query(`set local role ${role}`)
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [claims])
    const res = await fn((sql, args) => client.query(sql, args).then(r => r))
    await client.query('commit')
    return res
  } catch (e) {
    await client.query('rollback')
    throw e
  }
}
export const one = r => Object.values(r.rows[0])[0]
