import { describe, expect, test, vi } from 'vitest'
import { PNG } from 'pngjs'
import { resolveDisplay } from '../utils/epaper/display'
import { deriveEpaperData } from '../utils/epaper/data'
import { buildLayout1Svg, pickRooms } from '../utils/epaper/layout1'
import { buildLayout2Svg } from '../utils/epaper/layout2'
import { buildCodeSvg } from '../utils/epaper/pairing'
import { laundryVerdict } from '../utils/epaper/laundry'
import { skyOf } from '../utils/epaper/icons'
import { svgToPng } from '../utils/epaper/render'
import { SPECTRA6 } from '../utils/epaper/palette'
import { comfortDe, dayDe, num } from '../utils/epaper/common'
import { sleepSeconds } from '../utils/epaper/sleep'
import { fetchForecastDays } from '../utils/epaper/weather'
import { data, DAYS, DEVICES, FONTS, FORECAST, NOW, PLACE, ROWS } from './beispiel'

const KEY = 'ab'.repeat(32)
const paired = (extra = {}) => ({
  status: 'paired', device_id: 'd', household_id: 'h', layout: 1, rooms: ['a'], legacy_home: false, ...extra,
})

describe('Token', () => {
  test('eigener Schlüssel: die Datenbank entscheidet über Haushalt, Layout und Räume', async () => {
    const hello = vi.fn(async () => paired())
    expect(await resolveDisplay(KEY, 80, 'alt', hello)).toEqual({
      kind: 'paired', config: { deviceId: 'd', householdId: 'h', layout: 1, rooms: ['a'], legacyHome: false },
    })
    expect(hello).toHaveBeenCalledWith({ secret: KEY, battery: 80, legacy: false })
  })

  test('der alte EPAPER_TOKEN gilt weiter, sein Wert geht nicht an die Datenbank', async () => {
    const hello = vi.fn(async () => paired({ layout: 2, legacy_home: true }))
    const r = await resolveDisplay('alt', null, 'alt', hello)
    expect(r).toMatchObject({ kind: 'paired', config: { layout: 2, legacyHome: true } })
    expect(hello).toHaveBeenCalledWith({ secret: null, battery: null, legacy: true })
  })

  test('alles andere wird abgewiesen, ohne die Datenbank zu fragen', async () => {
    const hello = vi.fn(async () => paired())
    for (const t of [undefined, '', 'falsch', KEY.toUpperCase(), KEY + '0', [KEY]])
      expect(await resolveDisplay(t, null, 'alt', hello)).toEqual({ kind: 'denied' })
    // Ohne gesetzten EPAPER_TOKEN gibt es den alten Weg nicht
    for (const off of [undefined, ''])
      expect(await resolveDisplay('alt', null, off, hello)).toEqual({ kind: 'denied' })
    expect(hello).not.toHaveBeenCalled()
  })

  test('nicht zugeordnet, überlastet, unbekannt', async () => {
    const ask = (answer: unknown) => resolveDisplay(KEY, null, undefined, async () => answer)
    expect(await ask({ status: 'unpaired', code: 'K7MXP2QD' })).toEqual({ kind: 'unpaired', code: 'K7MXP2QD' })
    expect(await ask({ status: 'busy' })).toEqual({ kind: 'busy' })
    expect(await ask({ status: 'unknown' })).toEqual({ kind: 'denied' })
    expect(await ask(null)).toEqual({ kind: 'denied' })
  })
})

describe('Layoutwahl und Räume', () => {
  test('nur Layout 2 ist Layout 2, alles andere fällt auf 1 zurück', async () => {
    for (const [from, to] of [[1, 1], [2, 2], [3, 1], [undefined, 1]])
      expect(await resolveDisplay(KEY, null, undefined, async () => paired({ layout: from })))
        .toMatchObject({ config: { layout: to } })
  })

  const pick = (chosen: string[], rooms = data().rooms) => pickRooms(rooms, chosen).map(r => r.id)

  test('gewählte Räume in ihrer Reihenfolge, draußen ist immer dabei', () => {
    expect(pick(['wohnen', 'kueche'])).toEqual(['wohnen', 'kueche', 'balkon'])
    expect(pick(['wohnen', 'kueche', 'schlafen'])).toEqual(['wohnen', 'kueche', 'balkon'])
    expect(pick(['balkon', 'kueche', 'wohnen'])).toEqual(['balkon', 'kueche', 'wohnen'])
  })

  test('ohne Auswahl oder mit entferntem Sparrow wird aufgefüllt', () => {
    expect(pick([])).toEqual(['kueche', 'schlafen', 'balkon'])
    expect(pick(['weg', 'wohnen', 'wohnen'])).toEqual(['wohnen', 'kueche', 'balkon'])
  })

  test('ohne Draußen-Raum drei Innenräume, ohne Sparrows nichts', () => {
    expect(pick([], data().rooms.filter(r => !r.outdoor))).toEqual(['kueche', 'schlafen', 'wohnen'])
    expect(pick([], [])).toEqual([])
  })
})

describe('Wäsche', () => {
  test.each([
    [24, 50, 0, 3, 'gut'],
    [24, 50, 30, 2, 'mittel'],
    [18.7, 62, 10, 2, 'mittel'],
    [14, 85, 0, 1, 'schlecht'],
    [24, 50, 50, 0, 'drinnen'],
    [2, 40, 0, 0, 'drinnen'],
    [24, 50, null, 3, 'gut'],
  ])('%d °C, %d %%, Regen %s → %d Balken', (t, h, rain, bars, word) => {
    expect(laundryVerdict(t, h, rain)).toEqual({ bars, word })
  })
  test('ohne Messwert keine Aussage', () => {
    expect(laundryVerdict(null, 50, 0)).toBeNull()
    expect(laundryVerdict(20, null, 0)).toBeNull()
  })
})

describe('Messwerte', () => {
  test('neuester Wert je Raum, Haus-Mittel ohne draußen', () => {
    const d = data()
    expect(d.rooms.find(r => r.id === 'wohnen')).toMatchObject({ temp: 25.4, humidity: 48, label: 'warm', stale: false })
    expect(d.house.temp).toBeCloseTo((25.4 + 21.6 + 23.1) / 3)
    expect(d.outdoor).toMatchObject({ name: 'Balkon', temp: 18.7 })
    expect(d.stale).toBe(false)
  })

  test('einzelne Lücken und stumme Sparrows', () => {
    const rows = [
      { device_id: 'wohnen', measured_at: '2026-06-16T09:00:00Z', temperature: 20, humidity: 50 },
      { device_id: 'wohnen', measured_at: '2026-06-16T09:30:00Z', temperature: null, humidity: 51 },
    ]
    const d = deriveEpaperData(DEVICES, rows, NOW)
    expect(d.rooms.find(r => r.id === 'wohnen')).toMatchObject({ temp: 20, humidity: 51, stale: true })
    expect(d.rooms.find(r => r.id === 'kueche')).toMatchObject({ temp: null, label: 'keine Daten', stale: true })
    expect(deriveEpaperData([], [], NOW)).toMatchObject({ rooms: [], outdoor: null, stale: true, series: [] })
  })
})

describe('Bilder', () => {
  const one = (days: typeof DAYS | null = DAYS, place: typeof PLACE | null = PLACE) =>
    buildLayout1Svg(data(), ['wohnen', 'schlafen'], 'spectra6', 87, days, place, NOW)

  test('Layout 1: Kopf, Räume, Wäsche, drei Tage', () => {
    const svg = one()
    for (const t of ['Di, 16. Juni', '12:40', '87 %', 'WOHNZIMMER', '25,4°', 'warm', 'ideal', 'WÄSCHE', 'mittel', 'Regen 80 %'])
      expect(svg).toContain(t)
    expect(svg.match(/#FFFF00/g)).toHaveLength(1) // nur der warme Raum ist gelb
    expect(svg.match(/data-sky/g)).toHaveLength(3)
    expect(svg).not.toContain('Vögel')
  })

  test('Layout 1 ohne Wetter sagt, woran es liegt', () => {
    expect(one(null, null)).toContain('Wetterort fehlt')
    expect(one(null)).toContain('Vorhersage nicht verfügbar')
  })

  test('Raumnamen werden maskiert', () => {
    const d = deriveEpaperData([{ id: 'wohnen', room_name: '<b>&', is_outdoor: false }], ROWS, NOW)
    expect(buildLayout1Svg(d, [], 'spectra6', null, null, null, NOW)).toContain('&lt;B&gt;&amp;')
  })

  test('Layout 2: tags Verlauf, abends Vorhersage, Vögel nur wenn geliefert', () => {
    const two = (hour: number, d = data()) => buildLayout2Svg(d, 'spectra6', 87, FORECAST, PLACE, hour)
    expect(two(12)).toContain('LETZTE 24 H')
    expect(two(22)).toContain('MI, 17. JUNI · MUSTERSTADT')
    expect(two(12)).not.toContain('Vögel')
    expect(two(12, { ...data(), birdVisits: { day: '2026-06-16', yesterday: false, count: 12, weekSum: 74 } }))
      .toContain('Vögel heute · 12 · Woche 74')
    expect(two(12) + two(22)).not.toMatch(/indoor|outdoor|comfort|dew point|forecast|rain\b/i)
  })

  test('Code-Bildschirm: Code in zwei Blöcken und der Satz zur App', () => {
    const svg = buildCodeSvg('K7MXP2QD')
    expect(svg).toContain('>K7MX P2QD<')
    expect(svg).toContain('Tippe diesen Code in der Hans-App ein.')
  })

  test('PNG ist 800 × 480 und enthält nur die sechs Panel-Farben', async () => {
    const png = PNG.sync.read(await svgToPng(one(), 'spectra6', FONTS))
    expect([png.width, png.height]).toEqual([800, 480])
    const allowed = new Set(SPECTRA6.map(c => c.join()))
    const seen = new Set<string>()
    for (let i = 0; i < png.data.length; i += 4) seen.add([...png.data.subarray(i, i + 3)].join())
    expect([...seen].filter(c => !allowed.has(c))).toEqual([])
  })
})

describe('Kleinteile', () => {
  test('deutsche Zahlen, Tage und Worte', () => {
    expect([num(21.44), num(-3.2), num(null), num(7, 0)]).toEqual(['21,4', '−3,2', '--', '7'])
    expect(dayDe(new Date('2026-12-14T23:30:00Z'))).toBe('Di, 15. Dez.')
    expect(comfortDe(27, 70).text).toBe('warm & feucht')
  })
  test('Wettercodes', () => {
    expect([0, 2, 3, 45, 61, 80, 75, 86, 95, null].map(skyOf))
      .toEqual(['sun', 'partly', 'cloud', 'fog', 'rain', 'rain', 'snow', 'snow', 'storm', null])
  })
  test('Vorhersage fragt den Ort des Haushalts ab und beginnt abends morgen', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ daily: {
      time: ['t0', 't1', 't2', 't3'], temperature_2m_max: [1, 2, 3, 4], temperature_2m_min: [0, 0, 0, 0],
      precipitation_probability_max: [5, null, 7, 8], weather_code: [0, 1, 2, 3],
    } }))
    const days = await fetchForecastDays(PLACE, 1)
    const url = fetched.mock.calls[0]![0] as URL
    expect([url.searchParams.get('latitude'), url.searchParams.get('longitude')]).toEqual(['50', '10'])
    expect(days.map(d => d.date)).toEqual(['t1', 't2', 't3'])
    expect(days[0]).toMatchObject({ high: 2, rainChance: null })
    fetched.mockRestore()
  })
})

describe('Schlafzeit', () => {
  // Uhrzeiten mit Abstand zu UTC, also Berliner Ortszeit
  const min = (iso: string) => sleepSeconds(new Date(iso)) / 60

  test('von 6 Uhr bis Mitternacht alle 15 Minuten', () => {
    for (const t of ['06:00', '06:01', '12:40', '20:50', '21:00', '23:00', '23:59']) {
      expect(min(`2026-01-15T${t}:00+01:00`), t).toBe(15)
      expect(min(`2026-07-15T${t}:00+02:00`), t).toBe(15)
    }
  })

  test('nachts zur nächsten vollen Stunde, knapp davor zur übernächsten', () => {
    for (const day of ['2026-01-15T', '2026-07-15T']) {
      const at = (t: string) => min(`${day}${t}:00${day.includes('-01-') ? '+01:00' : '+02:00'}`)
      expect([at('00:00'), at('00:10'), at('00:45'), at('00:46'), at('00:59')]).toEqual([60, 50, 15, 74, 61])
      expect([at('04:50'), at('05:00'), at('05:40')]).toEqual([70, 60, 20])
      expect(at('05:50')).toBe(15) // kein Nachtschlaf mehr, weiter im Tagestakt
    }
  })

  // Rechnet jede Minute einer Nacht durch, auch mit 23 und 25 Stunden
  test.each([
    ['Winter', '2026-01-14T23:00:00Z', 6], ['Sommer', '2026-07-14T22:00:00Z', 6],
    ['Umstellung auf Sommerzeit', '2026-03-28T23:00:00Z', 5], ['Umstellung auf Winterzeit', '2026-10-24T22:00:00Z', 7],
  ])('%s: immer im erlaubten Bereich, kein Nachtschlaf über 6 Uhr hinaus', (_, midnight, hours) => {
    const start = Date.parse(midnight), end = start + hours * 3600_000
    for (let t = start - 7200_000; t < end + 7200_000; t += 60_000) {
      const s = sleepSeconds(new Date(t))
      expect(s).toBeGreaterThanOrEqual(900)
      expect(s).toBeLessThanOrEqual(7200)
      if (t < start || t >= end) expect(s).toBe(900)
      else if (s > 900) expect(t + s * 1000).toBeLessThanOrEqual(end)
    }
    // Im Verlauf: je Stunde einmal wach
    let wakes = 0
    for (let t = start; t < end; t += sleepSeconds(new Date(t)) * 1000) wakes++
    expect(wakes).toBe(hours)
  })
})
