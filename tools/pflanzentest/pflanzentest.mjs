#!/usr/bin/env node
// Modellvergleich für die Pflanzenbestimmung. Schickt jedes Foto mit genau der Anfrage der Edge Function
// `plants-identify` an Haiku, Sonnet und Opus und zählt, wer wie oft richtig liegt.
//
//   npm start               Trockenlauf: prüft Liste und Fotos, schätzt Kosten. Kein Netz, kein Schlüssel
//   npm start -- --echt     echter Lauf, kostet Geld. Zeigt vorher die Schätzung und fragt nach
//
// Weitere Angaben: --ordner <pfad> (sonst fotos/), --modelle haiku,sonnet,opus, --max-dollar 5
// Anleitung: README.md in diesem Ordner.

import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import sharp from 'sharp'
import {
  buildRequest, checkInput, identify, MAX_EDGE, SCHEMA, SYSTEM, TIMEOUT_MS, toBase64,
} from '../../supabase/functions/plants-identify/identify.ts'
import { cost, details, estimate, imageTokens, MODELS, parseList, table, textTokens, usd } from './auswertung.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
/** Länger als in der App, damit auch zu langsame Antworten gemessen werden */
const TEST_TIMEOUT_MS = 180_000
const run = promisify(execFile)

class Abbruch extends Error {}

/** Wie später die App: richtig herum drehen, verkleinern, JPEG ohne Zusatzdaten */
export async function prepare(path) {
  let source = path, temp
  try {
    if (['.heic', '.heif'].includes(extname(path).toLowerCase())) {
      if (process.platform !== 'darwin') throw new Abbruch('HEIC geht nur auf dem Mac, bitte als JPEG speichern')
      temp = await mkdtemp(join(tmpdir(), 'pflanzentest-'))
      source = join(temp, 'foto.jpg')
      await run('sips', ['-s', 'format', 'jpeg', path, '--out', source])
    }
    const { data, info } = await sharp(source).rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 }).toBuffer({ resolveWithObject: true })
    const checked = checkInput({ image: toBase64(data) })
    if ('error' in checked) throw new Abbruch(`Prüfung der Function lehnt ab: ${checked.error}`)
    return { input: checked.input, width: info.width, height: info.height, bytes: data.length }
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true })
  }
}

export async function load(folder) {
  const listPath = join(folder, 'liste.csv')
  if (!existsSync(listPath)) throw new Abbruch(`Es fehlt ${listPath}. Vorlage: liste.beispiel.csv`)
  const { entries, errors } = parseList(await readFile(listPath, 'utf8'))
  const photos = []
  for (const entry of entries) {
    const path = join(folder, entry.file)
    if (!existsSync(path)) {
      errors.push(`${entry.file}: Datei fehlt`)
      continue
    }
    try {
      photos.push({ entry, ...await prepare(path) })
    } catch (e) {
      errors.push(`${entry.file}: ${e instanceof Abbruch ? e.message : 'nicht lesbar'}`)
    }
  }
  if (!entries.length && !errors.length) errors.push('Die Liste ist leer')
  if (errors.length) throw new Abbruch(`Bitte erst beheben:\n  ${errors.join('\n  ')}`)
  return photos
}

export function plan(photos, models) {
  const request = buildRequest({ image: '' })
  const fixed = textTokens(SYSTEM + JSON.stringify(SCHEMA) + request.messages[0].content[1].text)
  return models.map(model => {
    const each = photos.map(p => estimate(model, fixed + imageTokens(p.width, p.height)))
    return { model, low: each.reduce((n, e) => n + e[0], 0), high: each.reduce((n, e) => n + e[1], 0) }
  })
}

/** Foto für Foto, die Modelle nebeneinander. Hält an, sobald die gemessenen Kosten die Grenze erreichen */
export async function compare({ photos, models, client, sdk, maxDollar, onPhoto = () => {} }) {
  const runs = []
  let spent = 0, stopped = null
  for (const [i, { entry, input }] of photos.entries()) {
    const batch = await Promise.all(models.map(async model => {
      const start = performance.now()
      const outcome = await identify(client, sdk, input, { model, timeoutMs: TEST_TIMEOUT_MS })
      return { model, entry, outcome, ms: performance.now() - start }
    }))
    runs.push(...batch)
    spent += batch.reduce((n, r) => n + cost(r.model, r.outcome.usage), 0)
    onPhoto(i, batch, spent)
    // Schlüssel oder Guthaben: Alle weiteren Fotos liefen in denselben Fehler
    if (batch.every(r => !r.outcome.ok && r.outcome.code === 'unavailable')) {
      stopped = `Die API lehnt ab (${batch[0].outcome.detail}). Anmeldung, Guthaben und Ausgabenlimit prüfen`
    } else if (spent >= maxDollar && i + 1 < photos.length) {
      stopped = `Kostengrenze von ${usd(maxDollar)} erreicht`
    }
    if (stopped) break
  }
  return { runs, spent, stopped }
}

export function report({ runs, spent, stopped, photos, models, date }) {
  const slow = runs.filter(r => r.ms > TIMEOUT_MS).length
  return [
    `# Pflanzentest ${date}`, '',
    `${runs.length / models.length} von ${photos.length} Fotos, Kosten zusammen ${usd(spent)}.`,
    ...stopped ? ['', `**Abgebrochen:** ${stopped}.`] : [],
    '', table(runs, models), '',
    'Vorgabe für „reicht“: Art unter den ersten 3 bei 16 von 20 Fotos. Es gewinnt das günstigste Modell, das reicht.',
    `Länger als das Zeitlimit der App (${TIMEOUT_MS / 1000} s) dauerten ${slow} Anfragen.`,
    'Bei Zeitüberschreitung oder Verbindungsfehler fehlen Tokens und Kosten, die Console zeigt den genauen Betrag.',
    '', '## Einzeln', '', details(runs), '',
  ].join('\n')
}

async function main() {
  const { values } = parseArgs({
    options: {
      echt: { type: 'boolean', default: false },
      ordner: { type: 'string', default: join(HERE, 'fotos') },
      modelle: { type: 'string', default: 'haiku,sonnet,opus' },
      'max-dollar': { type: 'string', default: '5' },
    },
  })
  const models = values.modelle.split(',').map(short => {
    const id = Object.keys(MODELS).find(m => m === short.trim() || m.split('-')[1] === short.trim())
    if (!id) throw new Abbruch(`Modell „${short}“ unbekannt. Möglich: haiku, sonnet, opus`)
    return id
  })
  const maxDollar = Number(values['max-dollar'].replace(',', '.'))
  if (!(maxDollar > 0)) throw new Abbruch('--max-dollar braucht eine Zahl über 0')

  const photos = await load(resolve(values.ordner))
  const size = photos.reduce((n, p) => n + p.bytes, 0) / photos.length / 1024
  console.log(`${photos.length} Fotos bereit, verkleinert im Schnitt ${Math.round(size)} KB.\n\nGeschätzte Kosten:`)
  const costs = plan(photos, models)
  for (const c of costs) console.log(`  ${c.model.padEnd(18)} ${usd(c.low)} bis ${usd(c.high)}`)
  console.log(`  ${'zusammen'.padEnd(18)} ${usd(costs.reduce((n, c) => n + c.low, 0))} bis ${usd(costs.reduce((n, c) => n + c.high, 0))}`)
  if (!values.echt) return console.log('\nTrockenlauf: nichts verschickt. Echter Lauf: npm start -- --echt')

  console.log(`\nDie Fotos gehen an Anthropic (USA). Abbruch, sobald ${usd(maxDollar)} ausgegeben sind.`)
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question('Jetzt starten? Dann „ja“ eingeben: ')
  rl.close()
  if (answer.trim().toLowerCase() !== 'ja') return console.log('Nicht gestartet, keine Kosten.')

  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  // Nimmt ANTHROPIC_API_KEY oder die Anmeldung mit `ant auth login`
  const result = await compare({
    photos, models, maxDollar, client: new Anthropic({ logLevel: 'off' }), sdk: Anthropic,
    onPhoto: (i, batch, spent) =>
      console.log(`  ${i + 1}/${photos.length} ${batch.map(r => r.outcome.ok ? 'ok' : r.outcome.code).join(' ')}  bisher ${usd(spent)}`),
  })
  const date = new Date().toISOString().slice(0, 16).replace('T', ' ')
  const out = join(HERE, 'ergebnisse', `${date.replace(/[ :]/g, '-')}.md`)
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, report({ ...result, photos, models, date }))
  console.log(`\n${table(result.runs, models)}\n${result.stopped ? `\nAbgebrochen: ${result.stopped}.\n` : ''}\nMit allen Einzelheiten: ${out}`)
  if (result.stopped) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => {
    // Nur eigene Meldungen im Wortlaut. Fremde Fehler ohne Inhalt, sie könnten Zugangsdaten nennen
    console.error(e instanceof Abbruch ? e.message : `Unerwarteter Fehler: ${e?.name}. Ist die Anmeldung eingerichtet? Siehe README.md`)
    process.exitCode = 1
  })
}
