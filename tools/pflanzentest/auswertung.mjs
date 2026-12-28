// Liste lesen, Namen vergleichen, zählen, Kosten rechnen. Ohne Dateien und ohne Netz.

/** $ je 1 Mio. Tokens, Anthropic-Preisseite am 28. Dezember 2026. Haiku: Preis bis 100 000 Tokens je Anfrage */
export const MODELS = {
  'claude-haiku-5-5': { input: 0.10, output: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-sonnet-5-6': { input: 2, output: 10, cacheRead: 0.10, cacheWrite: 2.50 },
  'claude-opus-5-6': { input: 4, output: 20, cacheRead: 0.20, cacheWrite: 5 },
}

export function cost(model, usage) {
  const p = MODELS[model]
  if (!usage) return 0
  return (usage.input_tokens * p.input + usage.output_tokens * p.output
    + (usage.cache_read_input_tokens ?? 0) * p.cacheRead
    + (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite) / 1e6
}

/** Bild genau nach Doku (28-Pixel-Kacheln), Text grob mit 3 Zeichen je Token */
export const imageTokens = (width, height) => Math.ceil(width / 28) * Math.ceil(height / 28)
export const textTokens = text => Math.ceil(text.length / 3)

/** Ausgabe samt Nachdenken: Schätzung aus docs/PFLANZEN.md, der echte Lauf misst sie */
export const OUTPUT_GUESS = [1500, 3000]
export function estimate(model, inputTokens) {
  return OUTPUT_GUESS.map(output_tokens => cost(model, { input_tokens: inputTokens, output_tokens }))
}

// Namen ---------------------------------------------------------------------------------------

// Umbenannte Arten: Beide Namen sind in Büchern und Läden üblich und zählen als dieselbe Pflanze
const RENAMED = {
  'sansevieria trifasciata': 'dracaena trifasciata',
  'sansevieria cylindrica': 'dracaena angolensis',
  'calathea orbifolia': 'goeppertia orbifolia',
  'calathea makoyana': 'goeppertia makoyana',
  'calathea zebrina': 'goeppertia zebrina',
  'calathea lancifolia': 'goeppertia insignis',
  'senecio rowleyanus': 'curio rowleyanus',
  'schefflera arboricola': 'heptapleurum arboricola',
  'aloe barbadensis': 'aloe vera',
  'scindapsus aureus': 'epipremnum aureum',
  'rosmarinus officinalis': 'salvia rosmarinus',
}
const NO_SPECIES = new Set(['sp', 'spp', 'spec', 'species', 'hybrid', 'hybride', 'hybriden', 'hybrida', 'cv'])

/** „Monstera deliciosa 'Thai'“ → {genus: "monstera", species: "monstera deliciosa"} */
export function parseName(name) {
  const words = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/['‘’"„“].*$/u, '') // Sorte
    .replace(/[×(),]/g, ' ').replace(/-(?=hybrid)/g, ' ')
    .split(/[\s.]+/).filter(w => w && w !== 'x')
  const [genus, epithet] = words
  if (!genus) return null
  if (!epithet || NO_SPECIES.has(epithet)) return { genus, species: null }
  const species = RENAMED[`${genus} ${epithet}`] ?? `${genus} ${epithet}`
  return { genus: species.split(' ')[0], species }
}

// Liste ---------------------------------------------------------------------------------------

/**
 * Eine Zeile je Foto: `datei;botanischer Name;Gießabstand`. Mehrere gültige Namen mit | trennen,
 * Gießabstand („7-14“) ist freiwillig. Leerzeilen und Zeilen mit # zählen nicht.
 */
export function parseList(text) {
  const entries = [], errors = []
  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.trim().startsWith('#')) return
    const [file = '', art = '', water = ''] = line.split(';').map(s => s.trim())
    if (file.toLowerCase() === 'datei') return
    const names = art.split('|').map(parseName).filter(Boolean)
    const range = /^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?$/.exec(water)
    const problem = !file || /[\\/]/.test(file) ? 'Dateiname fehlt oder enthält einen Pfad'
      : !names.length ? 'Name fehlt'
        : water && !range ? `Gießabstand „${water}“ nicht verstanden, richtig wäre 7-14`
          : entries.some(e => e.file === file) ? `${file} steht doppelt in der Liste` : null
    if (problem) return errors.push(`Zeile ${i + 1}: ${problem}`)
    entries.push({ file, art, names, water: range ? [+range[1], +(range[2] ?? range[1])] : null })
  })
  return { entries, errors }
}

// Zählen --------------------------------------------------------------------------------------

/** null heißt: Die Liste gibt dafür nichts vor, das Foto zählt an dieser Stelle nicht mit */
export function score(entry, outcome) {
  const wanted = entry.names.map(n => n.species).filter(Boolean)
  const genera = entry.names.map(n => n.genus)
  const found = outcome.ok ? outcome.result.candidates.map(c => parseName(c.name_botanical)) : []
  const hit = n => !!n?.species && wanted.includes(n.species)
  const water = outcome.ok ? outcome.result.candidates[0]?.care.water_days ?? null : null
  return {
    top1: wanted.length ? hit(found[0]) : null,
    top3: wanted.length ? found.some(hit) : null,
    genus: !!found[0] && genera.includes(found[0].genus),
    water: entry.water ? water !== null && water >= entry.water[0] && water <= entry.water[1] : null,
  }
}

export function median(list) {
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1
  return !s.length ? 0 : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** runs: [{model, entry, outcome, ms}] */
export function summarize(runs, model) {
  const mine = runs.filter(r => r.model === model)
  const scores = mine.map(r => score(r.entry, r.outcome))
  const count = key => {
    const relevant = scores.map(s => s[key]).filter(v => v !== null)
    return relevant.length ? `${relevant.filter(Boolean).length}/${relevant.length}` : '–'
  }
  const sum = key => mine.reduce((n, r) => n + (r.outcome.usage?.[key] ?? 0), 0)
  const answered = mine.filter(r => r.outcome.usage).length
  const total = mine.reduce((n, r) => n + cost(model, r.outcome.usage), 0)
  return {
    model, photos: mine.length, failed: mine.filter(r => !r.outcome.ok).length,
    top1: count('top1'), top3: count('top3'), genus: count('genus'), water: count('water'),
    medianMs: median(mine.map(r => r.ms)), maxMs: Math.max(0, ...mine.map(r => r.ms)),
    inputTokens: sum('input_tokens') + sum('cache_read_input_tokens') + sum('cache_creation_input_tokens'),
    outputTokens: sum('output_tokens'),
    cost: total, per100: answered ? total / answered * 100 : 0,
  }
}

const usd = n => `${n.toFixed(n < 0.1 ? 4 : 2).replace('.', ',')} $`
const sec = ms => `${(ms / 1000).toFixed(1).replace('.', ',')} s`

export function table(runs, models) {
  const head = ['Modell', 'Art Platz 1', 'Art unter 3', 'Gattung Platz 1', 'water_days passt', 'Fehler',
    'Dauer Mitte / längste', 'Tokens ein / aus', 'Kosten', 'je 100']
  const rows = models.map(m => summarize(runs, m)).map(s => [s.model, s.top1, s.top3, s.genus, s.water, s.failed,
    `${sec(s.medianMs)} / ${sec(s.maxMs)}`, `${s.inputTokens} / ${s.outputTokens}`, usd(s.cost), usd(s.per100)])
  return [head, head.map(() => '---'), ...rows].map(r => `| ${r.join(' | ')} |`).join('\n')
}

export function details(runs) {
  const rows = runs.map(({ model, entry, outcome, ms }) => {
    const names = outcome.ok
      ? outcome.result.is_plant ? outcome.result.candidates.map(c => c.name_botanical).join(', ') || 'kein Vorschlag' : 'keine Pflanze'
      : `Fehler: ${outcome.code} (${outcome.detail})`
    const water = outcome.ok ? outcome.result.candidates[0]?.care.water_days ?? '–' : '–'
    const wanted = entry.water ? entry.water.join('-') : '–'
    return `| ${entry.file} | ${entry.art.replaceAll('|', ' oder ')} | ${model} | ${names} | ${water} | ${wanted} | ${sec(ms)} |`
  })
  return ['| Foto | Richtig | Modell | Vorschläge | water_days | Erwartet | Dauer |', '|---|---|---|---|---|---|---|', ...rows].join('\n')
}
export { usd }
