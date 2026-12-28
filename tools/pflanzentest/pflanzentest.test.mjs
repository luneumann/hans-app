// Testskript ohne Netz: Namensvergleich, Zählung, Kosten, Fotos, Trockenlauf.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { cost, estimate, imageTokens, median, MODELS, parseList, parseName, score, summarize } from './auswertung.mjs'
import { apiError, candidate, fakeClient, gps, jpeg, message, result } from './beispiel.mjs'
import { compare, load, plan, report } from './pflanzentest.mjs'

const models = Object.keys(MODELS)
async function folder(list, files = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'pflanzentest-test-'))
  if (list !== null) await writeFile(join(dir, 'liste.csv'), list)
  for (const [name, data] of Object.entries(files)) await writeFile(join(dir, name), data)
  return { dir, [Symbol.asyncDispose]: () => rm(dir, { recursive: true }) }
}

test('Namen: Sorte, Hybride, Umbenanntes', () => {
  assert.deepEqual(parseName("Monstera deliciosa 'Thai Constellation'"), { genus: 'monstera', species: 'monstera deliciosa' })
  assert.deepEqual(parseName('MONSTERA Deliciosa Liebm.'), parseName('Monstera deliciosa'))
  assert.deepEqual(parseName('Sansevieria trifasciata'), parseName('Dracaena trifasciata'))
  for (const s of ['Phalaenopsis', 'Phalaenopsis sp.', 'Phalaenopsis-Hybride', 'Phalaenopsis × hybrida']) assert.deepEqual(parseName(s), { genus: 'phalaenopsis', species: null }, s)
  assert.deepEqual(parseName('Citrus × limon'), { genus: 'citrus', species: 'citrus limon' })
  assert.equal(parseName(' '), null)
})

test('Liste: Kopfzeile, Bereiche, Fehler mit Zeilennummer', () => {
  const { entries, errors } = parseList('\uFEFFdatei;name;tage\r\n# Kommentar\na.jpg;Monstera deliciosa;7-10\nb.jpg;Epipremnum aureum|Epipremnum pinnatum\nc.jpg;Aloe vera;14\n')
  assert.deepEqual(errors, [])
  assert.deepEqual(entries.map(e => [e.file, e.names.length, e.water]), [['a.jpg', 1, [7, 10]], ['b.jpg', 2, null], ['c.jpg', 1, [14, 14]]])
  assert.equal(parseList('a.jpg;\n../x.jpg;Aloe vera\nb.jpg;Aloe vera;oft\nc.jpg;Aloe vera\nc.jpg;Aloe vera').errors.length, 4)
})

test('Zählung: Platz 1, unter 3, Gattung, Gießabstand', () => {
  const ok = (...names) => ({ ok: true, result: result({ candidates: names.map(n => candidate(n)) }) })
  const [entry] = parseList('a.jpg;Monstera deliciosa;7-10').entries
  assert.deepEqual(score(entry, ok('Monstera deliciosa')), { top1: true, top3: true, genus: true, water: true })
  assert.deepEqual(score(entry, ok('Monstera adansonii', 'Aloe vera', 'Monstera deliciosa')), { top1: false, top3: true, genus: true, water: true })
  assert.deepEqual(score(entry, { ok: false, code: 'timeout' }), { top1: false, top3: false, genus: false, water: false })
  const [genusOnly] = parseList('a.jpg;Phalaenopsis').entries
  assert.deepEqual(score(genusOnly, ok('Phalaenopsis amabilis')), { top1: null, top3: null, genus: true, water: null })
})

test('Kosten: Preise, Schätzung, Mitte', () => {
  assert.equal(cost('claude-opus-5-6', { input_tokens: 1e6, output_tokens: 1e6 }), 24)
  assert.equal(cost('claude-haiku-5-5', undefined), 0)
  assert.equal(imageTokens(1092, 1092), 1521) // Beispiel aus der Doku
  // Tabelle in docs/PFLANZEN.md: 100 Bestimmungen mit Sonnet 2 bis 3,50 $
  const [low, high] = estimate('claude-sonnet-5-6', 2600).map(x => x * 100)
  assert.ok(low > 1.9 && high < 3.6)
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([4, 1, 2, 3]), 2.5)
})

test('Fotos: gedreht, verkleinert, ohne Standort', async () => {
  const big = await jpeg(3000, 2000).withExif(gps).withMetadata({ orientation: 6 }).toBuffer()
  await using f = await folder('a.jpg;Monstera deliciosa', { 'a.jpg': big })
  const [p] = await load(f.dir)
  assert.deepEqual([p.width, p.height], [728, 1092])
  assert.ok(!Buffer.from(p.input.image, 'base64').includes('Exif'))
  assert.deepEqual(plan([p], models).map(x => x.low < x.high), [true, true, true])
})

test('Alle Probleme der Liste auf einmal', async () => {
  await using f = await folder('weg.jpg;Aloe vera\nkaputt.jpg;Aloe vera', { 'kaputt.jpg': 'kein Bild' })
  await assert.rejects(load(f.dir), e => /weg\.jpg: Datei fehlt/.test(e.message) && /kaputt\.jpg: nicht lesbar/.test(e.message))
  await using empty = await folder(null)
  await assert.rejects(load(empty.dir), /Es fehlt/)
})

async function photos(n) {
  const list = Array.from({ length: n }, (_, i) => `${i}.jpg;Monstera deliciosa;7-10`).join('\n')
  const data = await jpeg().toBuffer()
  await using f = await folder(list, Object.fromEntries(Array.from({ length: n }, (_, i) => [`${i}.jpg`, data])))
  return await load(f.dir)
}

test('Lauf: dieselbe Anfrage an alle, echte Tokens gezählt', async () => {
  const { client, sdk, requests } = fakeClient(({ body }) => body.model.includes('haiku')
    ? { body: message(result({ candidates: [candidate('Aloe vera')] })) } : { body: message() })
  const list = await photos(2)
  const r = await compare({ photos: list, models, client, sdk, maxDollar: 5 })
  assert.equal(requests.length, 6)
  const [a, b] = requests.map(({ body: { model, ...rest } }) => rest)
  assert.deepEqual(a, b)
  const [haiku, sonnet] = models.map(m => summarize(r.runs, m))
  assert.deepEqual([haiku.top3, sonnet.top1, sonnet.water], ['0/2', '2/2', '2/2'])
  assert.deepEqual([sonnet.inputTokens, sonnet.outputTokens], [4000, 2000])
  assert.ok(Math.abs(sonnet.cost - 0.028) < 1e-9 && Math.abs(sonnet.per100 - 1.4) < 1e-9)
  const text = report({ ...r, photos: list, models, date: 'heute' })
  assert.match(text, /2 von 2 Fotos/)
  assert.match(text, /claude-opus-5-6 \| 2\/2/)
})

test('Lauf hält an: Kostengrenze und abgelehnter Zugang', async () => {
  const paid = fakeClient({ body: message() })
  const r = await compare({ photos: await photos(3), models, ...paid, maxDollar: 0.01 })
  assert.match(r.stopped, /Kostengrenze/)
  assert.equal(paid.requests.length, 3)
  const denied = fakeClient(apiError(401, 'authentication_error'))
  const d = await compare({ photos: await photos(3), models, ...denied, maxDollar: 5 })
  assert.match(d.stopped, /Anmeldung/)
  assert.equal(denied.requests.length, 3)
  assert.equal(d.spent, 0)
})

test('Aufruf: Vorgabe ist der Trockenlauf, ohne „ja“ startet nichts', async () => {
  await using f = await folder('a.jpg;Monstera deliciosa', { 'a.jpg': await jpeg().toBuffer() })
  const script = new URL('./pflanzentest.mjs', import.meta.url).pathname
  const env = { PATH: process.env.PATH, HOME: f.dir }
  const go = (args, input) => {
    const p = promisify(execFile)(process.execPath, [script, '--ordner', f.dir, ...args], { env })
    p.child.stdin.end(input)
    return p
  }
  assert.match((await go([], '')).stdout, /zusammen[\s\S]*Trockenlauf: nichts verschickt/)
  assert.match((await go(['--echt'], 'nein\n')).stdout, /Nicht gestartet/)
  await assert.rejects(go(['--modelle', 'gpt'], ''), e => /unbekannt/.test(e.stderr))
})
