// Erzeugt das Übergabeblatt neu: QR-Code, PDF, Vorschau in Farbe und in Schwarzweiß,
// und scannt den QR-Code aus beiden Vorschaubildern zurück.
//
//   node docs/uebergabe/erzeugen.mjs
//
// Braucht: Google Chrome unter /Applications (oder CHROME=/pfad), node_modules
// (uqr kommt über Nuxt mit), für den Rückscan macOS mit swift (Vision-Framework).
import { execFileSync } from 'node:child_process'
import { writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { encode } from 'uqr'

const ADRESSE = 'https://hans-app-nine.vercel.app/app'
const hier = dirname(fileURLToPath(import.meta.url))
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if (!existsSync(chrome)) throw new Error(`Chrome nicht gefunden: ${chrome} (CHROME=... setzen)`)

// 1. QR-Code als SVG, Fehlerkorrektur M, vier Module Ruhezone, ein Pfad ohne Kantenglättung
const { data, size } = encode(ADRESSE, { ecc: 'M', border: 4 })
let pfad = ''
data.forEach((zeile, y) => zeile.forEach((an, x) => { if (an) pfad += `M${x} ${y}h1v1h-1z` }))
writeFileSync(join(hier, 'qr-app.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
  `<rect width="${size}" height="${size}" fill="#fff"/><path d="${pfad}" fill="#000"/></svg>\n`)
console.log(`QR-Code: ${size - 8} Module plus Rand, ${ADRESSE}`)

// 2. PDF und Vorschaubilder per Headless-Chrome. 794 x 1123 px sind A4 bei 96 dpi.
const url = pathToFileURL(join(hier, 'blatt.html')).href
const basis = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
  '--virtual-time-budget=3000']
const lauf = (args) => execFileSync(chrome, [...basis, ...args], { stdio: 'pipe' })
lauf([`--print-to-pdf=${join(hier, 'blatt.pdf')}`, '--no-pdf-header-footer', url])
for (const [datei, anker] of [['blatt.png', ''], ['blatt-sw.png', '#sw']]) {
  lauf(['--window-size=794,1123', '--force-device-scale-factor=2', `--screenshot=${join(hier, datei)}`, url + anker])
}
console.log('Erzeugt: blatt.pdf, blatt.png, blatt-sw.png')

// 3. Rückscan: beide Bilder müssen genau die Adresse liefern
let ok = true
for (const datei of ['blatt.png', 'blatt-sw.png']) {
  const gelesen = execFileSync('swift', [join(hier, 'qr-pruefen.swift'), join(hier, datei)], { encoding: 'utf8' }).trim()
  const passt = gelesen === ADRESSE
  ok &&= passt
  console.log(`Rückscan ${datei}: ${gelesen || '(nichts erkannt)'} ${passt ? 'OK' : 'FALSCH'}`)
}
if (!ok) process.exit(1)
