#!/usr/bin/env node
// Liefert die neueste Android-APK von Hans Hauswart aus: holt den letzten fertigen EAS-Build (Profil
// apk), lädt ihn in Vercel Blob (`hans-downloads`), stellt HANS_ANDROID_APK_URL in Production um,
// rollt Production neu aus und prüft das Ergebnis. Alte APKs löscht es nie.
//
//   npm run apk:ausliefern               echter Lauf
//   npm run apk:ausliefern -- --dry-run  zeigt alles, ändert nichts, lädt nichts hoch
//
// Beschrieben in docs/store/checkliste.md, Abschnitt 7.

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import {
  APK_CONTENT_TYPE,
  blobListeAuswerten,
  easBuildAuswerten,
  groesse,
  istBlobAdresse,
  productionDeploymentAuswerten,
  schonImSpeicher,
  schwaerzen,
} from './apk-ausliefern-lib.mjs'

const SEITE = 'https://hans-app-nine.vercel.app'
const WEITERLEITUNG = `${SEITE}/app/android.apk`
const VARIABLE = 'HANS_ANDROID_APK_URL'
const PROJEKT = 'hans-app'
const VERCEL = ['--yes', 'vercel@latest']
const EAS = ['--yes', 'eas-cli@latest']

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MOBILE = join(ROOT, 'mobile')
const DRY = process.argv.includes('--dry-run')
const unbekannt = process.argv.slice(2).filter((a) => a !== '--dry-run')

class Abbruch extends Error {}

const schritt = (nr, text) => console.log(`\n${nr}. ${text}`)
const info = (text) => console.log(`   ${text}`)
const trocken = (text) => console.log(`   [Trockenlauf] ${text}`)
const abbruch = (text) => {
  throw new Abbruch(text)
}

/** Startet einen Befehl ohne Shell. Ausgaben werden gesammelt, nie ungefiltert gezeigt. */
function ausfuehren(cmd, args, { cwd = ROOT, input } = {}) {
  return new Promise((resolveP) => {
    const kind = spawn(cmd, args, { cwd, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    kind.stdout.on('data', (d) => (out += d))
    kind.stderr.on('data', (d) => (err += d))
    kind.on('error', (e) => resolveP({ code: 127, out, err: String(e) }))
    kind.on('close', (code) => resolveP({ code, out, err }))
    if (input !== undefined) kind.stdin.write(input)
    kind.stdin.end()
  })
}

function fehlerText(r) {
  const text = schwaerzen(`${r.err}\n${r.out}`).trim().split('\n').slice(-8).join('\n   ')
  return text ? `\n   ${text}` : ''
}

const vercel = (args) => ausfuehren('npx', [...VERCEL, ...args])
// Holt den Blob-Schlüssel nur für diesen einen Aufruf aus Vercel (wie in der Checkliste).
const vercelBlob = (args) =>
  ausfuehren('npx', [...VERCEL, 'env', 'run', '-e', 'production', '--', 'env', '-u', 'VERCEL_OIDC_TOKEN', 'npx', ...VERCEL, 'blob', ...args])

async function aktuelleWeiterleitung() {
  const res = await fetch(WEITERLEITUNG, { redirect: 'manual', headers: { 'cache-control': 'no-cache' } })
  return { status: res.status, ziel: res.headers.get('location') }
}

/** Lädt eine Datei und bildet dabei die SHA-256-Prüfsumme. */
async function laden(url, ziel) {
  const res = await fetch(url)
  if (!res.ok || !res.body) abbruch(`Download fehlgeschlagen: ${url} antwortet mit ${res.status}.`)
  const hash = createHash('sha256')
  const mitHash = new Transform({
    transform(chunk, _enc, cb) {
      hash.update(chunk)
      cb(null, chunk)
    },
  })
  await pipeline(Readable.fromWeb(res.body), mitHash, createWriteStream(ziel))
  const { size } = await stat(ziel)
  return { sha256: hash.digest('hex'), size, contentType: res.headers.get('content-type') }
}

async function main() {
  if (unbekannt.length) abbruch(`Unbekannte Angabe: ${unbekannt.join(' ')}. Erlaubt ist nur --dry-run.`)
  console.log(DRY ? 'APK ausliefern, TROCKENLAUF: es wird nichts hochgeladen und nichts umgestellt.' : 'APK ausliefern.')

  schritt(0, 'Voraussetzungen')
  // `vercel link` legt je nach Weg .vercel/project.json oder (über Git verknüpft) .vercel/repo.json an.
  const verknuepft = ['project.json', 'repo.json'].some((f) => existsSync(join(ROOT, '.vercel', f)))
  const perVariablen = Boolean(process.env.VERCEL_ORG_ID && process.env.VERCEL_PROJECT_ID)
  if (!verknuepft && !perVariablen) {
    abbruch(`Der Ordner ${ROOT} ist nicht mit Vercel verknüpft. Einmal ausführen (bei der Frage nach Umgebungsvariablen „no“):\n   cd ${ROOT} && npx vercel@latest link`)
  }
  info(verknuepft ? 'Vercel-Verknüpfung: .vercel/ vorhanden.' : 'Vercel-Verknüpfung: über VERCEL_ORG_ID und VERCEL_PROJECT_ID.')
  const wer = await vercel(['whoami'])
  if (wer.code !== 0) abbruch(`Vercel-CLI ist nicht angemeldet. Einmal ausführen: npx vercel@latest login${fehlerText(wer)}`)
  info('Vercel-CLI angemeldet.')
  if (!existsSync(join(MOBILE, 'node_modules'))) abbruch(`In ${MOBILE} fehlen die Pakete. Einmal ausführen: cd ${MOBILE} && npm install`)

  schritt(1, 'Neuesten fertigen EAS-Build holen (Android, Profil apk)')
  const eas = await ausfuehren(
    'npx',
    [...EAS, 'build:list', '--platform', 'android', '--buildProfile', 'apk', '--status', 'finished', '--limit', '1', '--json', '--non-interactive'],
    { cwd: MOBILE },
  )
  if (eas.code !== 0) abbruch(`eas build:list ist fehlgeschlagen. Angemeldet? (cd mobile && npx eas-cli login)${fehlerText(eas)}`)
  let build
  try {
    build = easBuildAuswerten(eas.out)
  } catch (e) {
    abbruch(e.message)
  }
  info(`Build ${build.id}, Version ${build.version}, Build-Nummer ${build.buildNummer}, fertig ${build.fertigAm ?? '?'}`)
  info(`Commit ${build.commit ?? 'unbekannt'}`)
  info(`Dateiname im Speicher: ${build.dateiname}`)

  const tmp = await mkdtemp(join(tmpdir(), 'hans-apk-'))
  try {
    schritt(2, 'APK laden und Prüfsumme bilden')
    const datei = join(tmp, build.dateiname)
    const lokal = await laden(build.url, datei)
    if (lokal.size < 1024 * 1024) abbruch(`Die geladene Datei ist nur ${lokal.size} Bytes groß, das ist keine APK.`)
    info(`Größe ${groesse(lokal.size)}`)
    info(`SHA-256 ${lokal.sha256}`)

    schritt(3, 'Speicher hans-downloads und aktuelle Adresse prüfen')
    const vorher = await aktuelleWeiterleitung()
    const alteAdresse = vorher.status === 302 ? vorher.ziel : null
    info(`/app/android.apk antwortet ${vorher.status}${alteAdresse ? ` → ${alteAdresse}` : ''}`)
    const liste = await vercelBlob(['list', '--json', '--limit', '1000', '--prefix', 'hans-hauswart-'])
    if (liste.code !== 0) abbruch(`vercel blob list ist fehlgeschlagen.${fehlerText(liste)}`)
    let blobs
    try {
      blobs = blobListeAuswerten(liste.out)
    } catch (e) {
      abbruch(e.message)
    }
    info(`Im Speicher: ${blobs.map((b) => b.pathname).join(', ') || 'keine APK'}`)
    const doppelt = schonImSpeicher(blobs, build.dateiname)
    let nichtsZuTun = false
    if (doppelt) {
      const text =
        doppelt.size === lokal.size
          ? `${build.dateiname} liegt schon im Speicher (${doppelt.url}). Nichts zu tun. Für eine neue Version erst einen neuen EAS-Build machen.`
          : `${build.dateiname} liegt schon im Speicher, aber mit anderer Größe (${doppelt.size} statt ${lokal.size} Bytes). Nichts überschrieben, bitte von Hand prüfen.`
      if (!DRY) abbruch(text)
      trocken(`Ein echter Lauf bricht hier ab: ${text}`)
      nichtsZuTun = true
    } else {
      info('Datei ist neu im Speicher.')
    }

    schritt(4, 'Production-Deployment für das Neu-Ausrollen bestimmen')
    const ls = await vercel(['list', PROJEKT, '--environment', 'production', '--status', 'READY', '--json', '--limit', '1'])
    if (ls.code !== 0) abbruch(`vercel list ist fehlgeschlagen.${fehlerText(ls)}`)
    let prod
    try {
      prod = productionDeploymentAuswerten(ls.out)
    } catch (e) {
      abbruch(e.message)
    }
    info(`Aktuell live: ${prod.url} (Commit ${prod.commit ?? 'unbekannt'}, Branch main)`)
    const remote = await ausfuehren('git', ['ls-remote', 'origin', 'refs/heads/main'])
    const mainSha = remote.code === 0 ? remote.out.split(/\s/)[0] : null
    if (!mainSha) abbruch(`Stand von origin/main nicht lesbar.${fehlerText(remote)}`)
    if (prod.commit && prod.commit !== mainSha) {
      const text = `Production zeigt Commit ${prod.commit}, main steht auf ${mainSha}. Erst warten, bis Vercel main fertig ausgerollt hat, dann neu starten.`
      if (!DRY) abbruch(text)
      trocken(`Ein echter Lauf bricht hier ab: ${text}`)
    } else {
      info(`Das ist der aktuelle Stand von main (${mainSha}).`)
    }

    const zeige = (args) => `npx vercel@latest ${args.join(' ')}`
    const putArgs = ['put', datei, '--access', 'public', '--pathname', build.dateiname, '--content-type', APK_CONTENT_TYPE]

    if (DRY) {
      schritt(5, 'Hochladen (übersprungen)')
      trocken(`würde ausführen: npx vercel@latest env run -e production -- env -u VERCEL_OIDC_TOKEN npx vercel@latest blob ${putArgs.join(' ').replace(datei, `<temp>/${build.dateiname}`)}`)
      const basis = blobs[0]?.url ? new URL(blobs[0].url).origin : 'https://<id>.public.blob.vercel-storage.com'
      const neueAdresse = `${basis}/${build.dateiname}`
      trocken(`neue Adresse wäre: ${neueAdresse}`)
      schritt(6, 'Blob prüfen (übersprungen)')
      trocken('würde prüfen: 200, Content-Type application/vnd.android.package-archive, gleiche SHA-256')
      schritt(7, `${VARIABLE} in Production umstellen (übersprungen)`)
      trocken(`würde ausführen: ${zeige(['env', 'update', VARIABLE, '--environment', 'production', '--yes', '--value', neueAdresse])}`)
      schritt(8, 'Production neu ausrollen (übersprungen)')
      trocken(`würde ausführen: ${zeige(['redeploy', prod.url, '--environment', 'production'])}`)
      schritt(9, 'Ergebnis prüfen (übersprungen)')
      trocken(`würde prüfen: ${WEITERLEITUNG} → 302 auf ${neueAdresse}`)
      console.log('\nZusammenfassung (Trockenlauf)')
      console.log(`   Alte Adresse:  ${alteAdresse ?? 'keine'}`)
      console.log(`   Neue Adresse:  ${neueAdresse}`)
      console.log(`   Größe:         ${groesse(lokal.size)}`)
      console.log(`   SHA-256:       ${lokal.sha256}`)
      console.log(`   Commit:        ${build.commit ?? 'unbekannt'}`)
      console.log(nichtsZuTun ? '\nErgebnis: Diese APK ist schon ausgeliefert, ein echter Lauf hätte nichts geändert.' : '\nErgebnis: Ein echter Lauf würde diese APK ausliefern.')
      console.log('Trockenlauf fertig, nichts geändert.')
      return
    }

    schritt(5, 'Hochladen nach Vercel Blob (hans-downloads)')
    const put = await vercelBlob(putArgs)
    if (put.code !== 0) abbruch(`Hochladen fehlgeschlagen. ${VARIABLE} ist unverändert.${fehlerText(put)}`)
    const nachher = await vercelBlob(['list', '--json', '--limit', '10', '--prefix', build.dateiname])
    let neu = null
    try {
      neu = nachher.code === 0 ? schonImSpeicher(blobListeAuswerten(nachher.out), build.dateiname) : null
    } catch {
      neu = null
    }
    if (!neu || !istBlobAdresse(neu.url, build.dateiname)) {
      abbruch(`Hochgeladen, aber die neue Adresse ist nicht lesbar. ${VARIABLE} ist unverändert. Im Dashboard unter Storage → hans-downloads nachsehen.`)
    }
    const neueAdresse = neu.url
    info(`Neue Adresse: ${neueAdresse}`)

    schritt(6, 'Blob prüfen')
    const kopf = await fetch(neueAdresse, { method: 'HEAD' })
    const typ = kopf.headers.get('content-type')
    if (kopf.status !== 200 || typ !== APK_CONTENT_TYPE) {
      abbruch(`Die neue Adresse liefert ${kopf.status} und ${typ}, erwartet 200 und ${APK_CONTENT_TYPE}. ${VARIABLE} ist unverändert.`)
    }
    const probe = await laden(neueAdresse, join(tmp, 'probe.apk'))
    if (probe.sha256 !== lokal.sha256) abbruch(`Die Datei im Speicher hat eine andere Prüfsumme (${probe.sha256}). ${VARIABLE} ist unverändert.`)
    info(`200, ${typ}, gleiche SHA-256.`)

    schritt(7, `${VARIABLE} in Production umstellen`)
    const setzen = (wert) => vercel(['env', 'update', VARIABLE, '--environment', 'production', '--yes', '--value', wert])
    const upd = await setzen(neueAdresse)
    if (upd.code !== 0) abbruch(`${VARIABLE} ließ sich nicht umstellen, sie zeigt weiter auf die alte Datei. Die neue APK liegt schon im Speicher.${fehlerText(upd)}`)
    info('Umgestellt.')

    schritt(8, 'Production neu ausrollen (dauert etwa zwei Minuten)')
    const red = await vercel(['redeploy', prod.url, '--environment', 'production'])
    if (red.code !== 0) {
      let zurueck = 'Es gab keine alte Adresse zum Zurückstellen, bitte im Dashboard prüfen.'
      if (alteAdresse) {
        const r = await setzen(alteAdresse)
        zurueck = r.code === 0 ? `${VARIABLE} ist wieder auf die alte Adresse gestellt.` : `ACHTUNG: ${VARIABLE} ließ sich nicht zurückstellen, bitte im Dashboard auf ${alteAdresse} setzen.`
      }
      abbruch(`Neu ausrollen ist fehlgeschlagen. ${zurueck}${fehlerText(red)}`)
    }
    info('Ausgerollt.')

    schritt(9, 'Ergebnis prüfen')
    let jetzt = null
    for (let i = 0; i < 30; i++) {
      jetzt = await aktuelleWeiterleitung()
      if (jetzt.status === 302 && jetzt.ziel === neueAdresse) break
      await new Promise((r) => setTimeout(r, 10_000))
    }
    if (!(jetzt?.status === 302 && jetzt.ziel === neueAdresse)) {
      abbruch(`${WEITERLEITUNG} antwortet nach fünf Minuten noch mit ${jetzt?.status} → ${jetzt?.ziel}. Variable und Deployment im Dashboard prüfen.`)
    }
    info(`${WEITERLEITUNG} → 302 → ${neueAdresse}`)
    const ende = await laden(WEITERLEITUNG, join(tmp, 'ende.apk'))
    if (ende.sha256 !== lokal.sha256) abbruch(`Über /app/android.apk kommt eine Datei mit anderer Prüfsumme (${ende.sha256}).`)
    info('Über /app/android.apk kommt dieselbe Datei.')

    console.log('\nFertig.')
    console.log(`   Alte Adresse:  ${alteAdresse ?? 'keine'}`)
    console.log(`   Neue Adresse:  ${neueAdresse}`)
    console.log(`   Größe:         ${groesse(lokal.size)}`)
    console.log(`   SHA-256:       ${lokal.sha256}`)
    console.log(`   Commit:        ${build.commit ?? 'unbekannt'}`)
    console.log('\nJetzt am Android-Handy /app öffnen und die neue Version über die alte installieren.')
    console.log('Läuft sie, die vorige APK von Hand löschen: vercel.com → Storage → hans-downloads.')
    console.log('Das Skript löscht nie alte Dateien.')
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}

main().catch((e) => {
  const text = e instanceof Abbruch ? e.message : `Unerwarteter Fehler: ${schwaerzen(e?.stack ?? e)}`
  console.error(`\nABBRUCH: ${text}`)
  process.exit(1)
})
