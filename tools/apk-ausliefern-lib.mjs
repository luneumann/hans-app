// Reine Teile von tools/apk-ausliefern.mjs: keine Netz- und keine Dateizugriffe, damit vitest sie
// prüfen kann (server/tests/apk-ausliefern.test.ts).

export const APK_CONTENT_TYPE = 'application/vnd.android.package-archive'
export const APK_PREFIX = 'hans-hauswart-'

/** Dateiname im Speicher, z. B. hans-hauswart-1.0.0-4.apk. */
export function apkDateiname(version, buildNummer) {
  const v = String(version ?? '').trim()
  const b = String(buildNummer ?? '').trim()
  if (!/^\d+(\.\d+){0,3}$/.test(v)) throw new Error(`App-Version „${v}“ ist keine Versionsnummer wie 1.0.0.`)
  if (!/^\d+$/.test(b)) throw new Error(`Build-Nummer „${b}“ ist keine ganze Zahl.`)
  return `${APK_PREFIX}${v}-${b}.apk`
}

function parseJson(text, wer) {
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`${wer} hat kein lesbares JSON geliefert.`)
  }
}

/** Ausgabe von `eas build:list --json`: der neueste fertige Android-Build mit Profil apk. */
export function easBuildAuswerten(text) {
  const liste = parseJson(text, 'eas build:list')
  if (!Array.isArray(liste)) throw new Error('eas build:list hat keine Liste geliefert.')
  const build = liste[0]
  if (!build) throw new Error('Kein fertiger EAS-Build mit Profil apk für Android gefunden.')
  if (build.platform !== 'ANDROID') throw new Error(`Neuester Build ist für ${build.platform}, nicht für Android.`)
  if (build.status !== 'FINISHED') throw new Error(`Neuester Build hat den Stand ${build.status}, nicht FINISHED.`)
  if (build.buildProfile !== 'apk') throw new Error(`Neuester Build hat Profil ${build.buildProfile}, nicht apk.`)
  const url = build.artifacts?.applicationArchiveUrl ?? build.artifacts?.buildUrl
  if (typeof url !== 'string' || !url.startsWith('https://') || !/\.apk(\?|$)/.test(url)) {
    throw new Error('Der Build hat keine .apk zum Herunterladen (Artefakt fehlt oder ist abgelaufen).')
  }
  return {
    id: build.id,
    url,
    version: build.appVersion,
    buildNummer: build.appBuildVersion,
    commit: build.gitCommitHash ?? null,
    fertigAm: build.completedAt ?? null,
    dateiname: apkDateiname(build.appVersion, build.appBuildVersion),
  }
}

/** Ausgabe von `vercel blob list --json`: nur Name, Adresse und Größe. */
export function blobListeAuswerten(text) {
  const daten = parseJson(text, 'vercel blob list')
  if (!daten || !Array.isArray(daten.blobs)) throw new Error('vercel blob list hat keine Liste „blobs“ geliefert.')
  if (daten.pagination?.next) throw new Error('vercel blob list hat mehr als eine Seite geliefert. Bitte alte APKs aufräumen.')
  return daten.blobs.map((b) => ({ pathname: b.pathname, url: b.url, size: b.size }))
}

/** Liegt die Datei mit diesem Namen schon im Speicher? */
export function schonImSpeicher(blobs, dateiname) {
  return blobs.find((b) => b.pathname === dateiname) ?? null
}

/** Ausgabe von `vercel list --environment production --json`: das laufende Production-Deployment. */
export function productionDeploymentAuswerten(text) {
  const daten = parseJson(text, 'vercel list')
  const liste = Array.isArray(daten?.deployments) ? daten.deployments : null
  if (!liste) throw new Error('vercel list hat keine Liste „deployments“ geliefert.')
  // Die Liste ist neueste zuerst. Das Feld „current“ taugt nicht als Merkmal, die CLI setzt es oft auf false.
  const d = liste.find((x) => x.target === 'production' && x.state === 'READY') ?? null
  if (!d) throw new Error('Kein fertiges Production-Deployment gefunden.')
  const ref = d.meta?.githubCommitRef ?? null
  if (ref !== 'main') throw new Error(`Das Production-Deployment stammt nicht von main (Branch: ${ref ?? 'unbekannt'}). Nichts ausgerollt.`)
  return { id: d.id, url: d.url, commit: d.meta?.githubCommitSha ?? null }
}

/** Nur eine öffentliche https-Adresse aus Vercel Blob gilt als neue APK-Adresse. */
export function istBlobAdresse(url, dateiname) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && u.hostname.endsWith('.public.blob.vercel-storage.com') && u.pathname === `/${dateiname}`
  } catch {
    return false
  }
}

/** Entfernt Schlüssel und Tokens aus Fehlertexten, bevor sie ins Terminal gehen. */
export function schwaerzen(text) {
  return String(text ?? '')
    .replace(/vercel_blob_rw_[A-Za-z0-9_]+/g, '[geschwärzt]')
    .replace(/\b(Bearer)\s+\S+/gi, '$1 [geschwärzt]')
    .replace(/((?:token|secret|key)[^\s=:]*\s*[=:]\s*)(?!\[geschwärzt\])\S+/gi, '$1[geschwärzt]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[geschwärzt]')
}

export function groesse(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB (${bytes} Bytes)`
}
