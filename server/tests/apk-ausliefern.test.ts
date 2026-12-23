import { describe, expect, test } from 'vitest'
// @ts-ignore reines JavaScript-Modul ohne Typen (tools/apk-ausliefern.mjs nutzt es)
import * as lib from '../../tools/apk-ausliefern-lib.mjs'

const {
  apkDateiname,
  blobListeAuswerten,
  easBuildAuswerten,
  istBlobAdresse,
  productionDeploymentAuswerten,
  schonImSpeicher,
  schwaerzen,
} = lib as any

// Gekürzt aus `eas build:list --platform android --buildProfile apk --status finished --limit 1 --json`.
const easBuild = {
  id: '6520a41b-5c39-4d4a-abd8-974de9693dea',
  status: 'FINISHED',
  platform: 'ANDROID',
  artifacts: {
    buildUrl: 'https://expo.dev/artifacts/eas/abc.apk',
    applicationArchiveUrl: 'https://expo.dev/artifacts/eas/abc.apk',
  },
  buildProfile: 'apk',
  appIdentifier: 'com.hanssparrow.app',
  appVersion: '1.0.0',
  appBuildVersion: '4',
  gitCommitHash: '05657cbf25783f341766329d0b886ddd665af31b',
  completedAt: '2026-12-23T17:36:54.131Z',
}

const STORE = 'https://tshb0ppofd0v9yru.public.blob.vercel-storage.com'
const blobListe = {
  blobs: [
    {
      url: `${STORE}/hans-hauswart-1.0.0-4.apk`,
      downloadUrl: `${STORE}/hans-hauswart-1.0.0-4.apk?download=1`,
      pathname: 'hans-hauswart-1.0.0-4.apk',
      size: 77018702,
      uploadedAt: '2026-12-23T17:54:50.000Z',
      etag: '"ab6c9ba1b8be61248b1eeef3372ffe7f-10"',
    },
  ],
  pagination: { next: null },
}

const deployments = {
  contextName: 'team',
  deployments: [
    {
      id: 'dpl_1',
      url: 'hans-abc-team.vercel.app',
      name: 'hans-app',
      state: 'READY',
      target: 'production',
      current: false,
      meta: { githubCommitRef: 'main', githubCommitSha: 'bfd1b64ae42c6637a392275f4efc31192f93718c' },
    },
  ],
  pagination: {},
}

describe('apkDateiname', () => {
  test('Version und Build-Nummer', () => {
    expect(apkDateiname('1.0.0', '4')).toBe('hans-hauswart-1.0.0-4.apk')
    expect(apkDateiname(' 1.2.10 ', 12)).toBe('hans-hauswart-1.2.10-12.apk')
  })

  test('lehnt unsaubere Werte ab', () => {
    for (const [v, b] of [['', '4'], ['1.0.0', ''], ['1.0.0/../x', '4'], ['1.0.0', '4a'], [undefined, '4'], ['1.0.0', null]]) {
      expect(() => apkDateiname(v, b)).toThrow()
    }
  })
})

describe('easBuildAuswerten', () => {
  test('liest Adresse, Version, Build-Nummer und Commit', () => {
    expect(easBuildAuswerten(JSON.stringify([easBuild]))).toEqual({
      id: easBuild.id,
      url: 'https://expo.dev/artifacts/eas/abc.apk',
      version: '1.0.0',
      buildNummer: '4',
      commit: '05657cbf25783f341766329d0b886ddd665af31b',
      fertigAm: '2026-12-23T17:36:54.131Z',
      dateiname: 'hans-hauswart-1.0.0-4.apk',
    })
  })

  test('nimmt buildUrl, wenn applicationArchiveUrl fehlt', () => {
    const b = { ...easBuild, artifacts: { buildUrl: 'https://expo.dev/artifacts/eas/x.apk' } }
    expect(easBuildAuswerten(JSON.stringify([b])).url).toBe('https://expo.dev/artifacts/eas/x.apk')
  })

  test('bricht ab bei leerer Liste, kaputtem JSON, falschem Build und fehlendem Artefakt', () => {
    expect(() => easBuildAuswerten('[]')).toThrow(/Kein fertiger/)
    expect(() => easBuildAuswerten('nicht json')).toThrow(/JSON/)
    expect(() => easBuildAuswerten('{}')).toThrow(/Liste/)
    expect(() => easBuildAuswerten(JSON.stringify([{ ...easBuild, platform: 'IOS' }]))).toThrow(/Android/)
    expect(() => easBuildAuswerten(JSON.stringify([{ ...easBuild, status: 'ERRORED' }]))).toThrow(/FINISHED/)
    expect(() => easBuildAuswerten(JSON.stringify([{ ...easBuild, buildProfile: 'production' }]))).toThrow(/Profil/)
    expect(() => easBuildAuswerten(JSON.stringify([{ ...easBuild, artifacts: {} }]))).toThrow(/\.apk/)
    expect(() =>
      easBuildAuswerten(JSON.stringify([{ ...easBuild, artifacts: { applicationArchiveUrl: 'https://expo.dev/x.aab' } }])),
    ).toThrow(/\.apk/)
  })
})

describe('blobListeAuswerten und schonImSpeicher', () => {
  test('findet die vorhandene Datei', () => {
    const blobs = blobListeAuswerten(JSON.stringify(blobListe))
    expect(blobs).toEqual([{ pathname: 'hans-hauswart-1.0.0-4.apk', url: `${STORE}/hans-hauswart-1.0.0-4.apk`, size: 77018702 }])
    expect(schonImSpeicher(blobs, 'hans-hauswart-1.0.0-4.apk')?.size).toBe(77018702)
    expect(schonImSpeicher(blobs, 'hans-hauswart-1.0.0-5.apk')).toBeNull()
  })

  test('leerer Speicher', () => {
    expect(blobListeAuswerten('{"blobs":[],"pagination":{"next":null}}')).toEqual([])
  })

  test('bricht ab bei falscher Form oder weiterer Seite', () => {
    expect(() => blobListeAuswerten('{}')).toThrow(/blobs/)
    expect(() => blobListeAuswerten('x')).toThrow(/JSON/)
    expect(() => blobListeAuswerten(JSON.stringify({ ...blobListe, pagination: { next: 'abc' } }))).toThrow(/Seite/)
  })
})

describe('productionDeploymentAuswerten', () => {
  test('liest das laufende Production-Deployment von main', () => {
    expect(productionDeploymentAuswerten(JSON.stringify(deployments))).toEqual({
      id: 'dpl_1',
      url: 'hans-abc-team.vercel.app',
      commit: 'bfd1b64ae42c6637a392275f4efc31192f93718c',
    })
  })

  test('rollt nichts aus, was nicht von main stammt', () => {
    const fremd = { deployments: [{ ...deployments.deployments[0], meta: { githubCommitRef: 'claude/x' } }] }
    expect(() => productionDeploymentAuswerten(JSON.stringify(fremd))).toThrow(/nicht von main/)
  })

  test('bricht ab ohne fertiges Production-Deployment', () => {
    expect(() => productionDeploymentAuswerten('{"deployments":[]}')).toThrow(/Kein fertiges/)
    const bauend = { deployments: [{ ...deployments.deployments[0], state: 'BUILDING' }] }
    expect(() => productionDeploymentAuswerten(JSON.stringify(bauend))).toThrow(/Kein fertiges/)
    expect(() => productionDeploymentAuswerten('[]')).toThrow(/deployments/)
  })
})

describe('istBlobAdresse', () => {
  test('nur öffentliche Blob-Adressen mit genau diesem Namen', () => {
    expect(istBlobAdresse(`${STORE}/hans-hauswart-1.0.0-4.apk`, 'hans-hauswart-1.0.0-4.apk')).toBe(true)
    expect(istBlobAdresse(`${STORE}/hans-hauswart-1.0.0-4.apk`, 'hans-hauswart-1.0.0-5.apk')).toBe(false)
    expect(istBlobAdresse('http://x.public.blob.vercel-storage.com/a.apk', 'a.apk')).toBe(false)
    expect(istBlobAdresse('https://evil.example/a.apk', 'a.apk')).toBe(false)
    expect(istBlobAdresse('keine adresse', 'a.apk')).toBe(false)
  })
})

describe('schwaerzen', () => {
  test('entfernt Schlüssel und Tokens', () => {
    const text = 'BLOB_READ_WRITE_TOKEN=vercel_blob_rw_AbC123_xyz und token: geheim Authorization: Bearer abc.def'
    const aus = schwaerzen(text)
    expect(aus).not.toMatch(/vercel_blob_rw_AbC123|geheim|abc\.def/)
    expect(aus).toContain('[geschwärzt]')
  })

  test('lässt normale Fehlertexte stehen', () => {
    expect(schwaerzen('Error: file not found')).toBe('Error: file not found')
  })
})
