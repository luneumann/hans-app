// Erzeugt das Übergabeblatt neu: QR-Code, PDF, Vorschaubilder, und scannt den QR-Code
// aus jedem erzeugten Bild und PDF zurück.
//
//   node docs/uebergabe/erzeugen.mjs            nur die Dateien im Repo (mit [Mail-Adresse])
//   HANS_BLATT_MAIL=... node docs/uebergabe/erzeugen.mjs
//                                               zusätzlich die Druck-PDFs mit echter Mail
//   node docs/uebergabe/erzeugen.mjs --creme    Druck-PDFs mit Creme-Grund statt Weiß
//
// Die Mail kommt aus HANS_BLATT_MAIL oder aus docs/uebergabe/.lokal.json ({ "mail": "..." }).
// Druck-PDFs samt PNG-Vorschau landen in docs/uebergabe/druck/ (mit und ohne Panel). .lokal.json und druck/
// stehen in .gitignore: die echte Adresse kommt nie ins Repo.
//
// Braucht: Google Chrome unter /Applications (oder CHROME=/pfad), node_modules
// (uqr kommt über Nuxt mit), für den Rückscan macOS mit swift und sips.
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { encode } from 'uqr'

const ADRESSE = 'https://hans-app-nine.vercel.app/app'
const hier = dirname(fileURLToPath(import.meta.url))
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if (!existsSync(chrome)) throw new Error(`Chrome nicht gefunden: ${chrome} (CHROME=... setzen)`)
const druckCreme = process.argv.includes('--creme')

let mail = process.env.HANS_BLATT_MAIL || ''
const lokal = join(hier, '.lokal.json')
if (!mail && existsSync(lokal)) mail = JSON.parse(readFileSync(lokal, 'utf8')).mail || ''

// 1. QR-Code als SVG, Fehlerkorrektur M, vier Module Ruhezone, ein Pfad ohne Kantenglättung
const { data, size } = encode(ADRESSE, { ecc: 'M', border: 4 })
let pfad = ''
data.forEach((zeile, y) => zeile.forEach((an, x) => { if (an) pfad += `M${x} ${y}h1v1h-1z` }))
writeFileSync(join(hier, 'qr-app.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
  `<rect width="${size}" height="${size}" fill="#fff"/><path d="${pfad}" fill="#000"/></svg>\n`)
console.log(`QR-Code: ${size - 8} Module plus Rand, ${ADRESSE}`)

// 2. Chrome headless. 794 x 1123 px sind A4 bei 96 dpi.
const seite = pathToFileURL(join(hier, 'blatt.html')).href
const url = (schalter) => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(schalter)) if (v) q.set(k, v === true ? '' : v)
  const s = q.toString().replace(/=(&|$)/g, '$1')
  return s ? `${seite}?${s}` : seite
}
const basis = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
  '--virtual-time-budget=3000']
const lauf = (args) => execFileSync(chrome, [...basis, ...args], { stdio: 'pipe' })
const pdf = (ziel, schalter) => lauf([`--print-to-pdf=${ziel}`, '--no-pdf-header-footer', url(schalter)])
const png = (ziel, schalter) => lauf(['--window-size=794,1123', '--force-device-scale-factor=2', `--screenshot=${ziel}`, url(schalter)])

// Rückscan: Bild direkt, PDF über sips bei 72 dpi (strenger als jeder Druck)
const tmp = mkdtempSync(join(tmpdir(), 'hans-blatt-'))
let ok = true
const pruefe = (datei, anzeige) => {
  let bild = datei
  if (datei.endsWith('.pdf')) {
    bild = join(tmp, 'seite.png')
    execFileSync('sips', ['-s', 'format', 'png', datei, '--out', bild], { stdio: 'pipe' })
  }
  const gelesen = execFileSync('swift', [join(hier, 'qr-pruefen.swift'), bild], { encoding: 'utf8' }).trim()
  const passt = gelesen === ADRESSE
  ok &&= passt
  console.log(`Rückscan ${anzeige}: ${gelesen || '(nichts erkannt)'} ${passt ? 'OK' : 'FALSCH'}`)
}

// 3. Dateien im Repo, immer mit [Mail-Adresse]
const repo = [
  ['blatt.pdf', pdf, {}],
  ['blatt.png', png, {}],
  ['blatt-ohne-panel.png', png, { 'ohne-panel': true }],
  ['blatt-sw.png', png, { sw: true }],
  ['blatt-creme.png', png, { creme: true }],
]
for (const [name, mach, schalter] of repo) { mach(join(hier, name), schalter); pruefe(join(hier, name), name) }

// 4. Druck-PDFs mit echter Mail, nur lokal
if (mail) {
  const druck = join(hier, 'druck')
  mkdirSync(druck, { recursive: true })
  for (const [name, schalter] of [['blatt-mit-panel', {}], ['blatt-ohne-panel', { 'ohne-panel': true }]]) {
    const voll = { ...schalter, creme: druckCreme, mail }
    pdf(join(druck, `${name}.pdf`), voll)
    pruefe(join(druck, `${name}.pdf`), `druck/${name}.pdf`)
    png(join(druck, `${name}.png`), voll)
    pruefe(join(druck, `${name}.png`), `druck/${name}.png`)
  }
  console.log(`Druck-PDFs mit Mail in docs/uebergabe/druck/ (${druckCreme ? 'Creme' : 'weiß'})`)
} else {
  console.log('Keine Mail gesetzt (HANS_BLATT_MAIL oder .lokal.json): keine Druck-PDFs')
}
rmSync(tmp, { recursive: true, force: true })
if (!ok) process.exit(1)
