import { join } from 'node:path'
import { readdirSync } from 'node:fs'
import { deriveEpaperData, type DeviceRow, type MeasurementRow } from '../utils/epaper/data'
import type { Forecast, ForecastDay, WeatherPlace } from '../utils/epaper/weather'

/** Invented household for tests and the preview images. */
export const NOW = new Date('2026-06-16T10:40:00Z') // 12:40 in Berlin
export const PLACE: WeatherPlace = { name: 'Musterstadt', lat: 50, lon: 10 }

export const DEVICES: DeviceRow[] = [
  { id: 'wohnen', room_name: 'Wohnzimmer', is_outdoor: false },
  { id: 'schlafen', room_name: 'Schlafzimmer', is_outdoor: false },
  { id: 'kueche', room_name: 'Küche', is_outdoor: false },
  { id: 'balkon', room_name: 'Balkon', is_outdoor: true },
]

const LEVEL: Record<string, [number, number]> = {
  wohnen: [25.4, 48], schlafen: [21.6, 46], kueche: [23.1, 55], balkon: [18.7, 62],
}

/** 24 hours, one reading every 15 minutes, oldest first; the last one is the level above. */
export const ROWS: MeasurementRow[] = Array.from({ length: 96 }, (_, i) => 95 - i).flatMap(ago =>
  DEVICES.map(({ id }) => ({
    device_id: id,
    measured_at: new Date(NOW.getTime() - ago * 15 * 60000).toISOString(),
    temperature: LEVEL[id]![0] - Math.sin((ago / 96) * Math.PI * 2) * 0.9,
    humidity: LEVEL[id]![1],
  })))

export const data = () => deriveEpaperData(DEVICES, ROWS, NOW)

export const DAYS: ForecastDay[] = [
  { date: '2026-06-16', high: 23, low: 12, rainChance: 10, code: 2 },
  { date: '2026-06-17', high: 19, low: 11, rainChance: 80, code: 61 },
  { date: '2026-06-18', high: 26, low: 14, rainChance: 0, code: 0 },
]

export const FORECAST: Forecast = {
  date: '2026-06-17',
  low: 11,
  high: 19,
  rainTotal: 6.3,
  hourly: Array.from({ length: 24 }, (_, hour) => ({
    hour,
    mm: ({ 12: 0.3, 13: 1.1, 14: 2.2, 15: 1.6, 16: 0.8, 17: 0.3 } as Record<number, number>)[hour] ?? 0,
    chance: hour >= 12 && hour < 18 ? 80 : 10,
    temp: 15,
  })),
  winter: { frost: null, slippery: null },
}

const fontDir = join(import.meta.dirname, '../assets/fonts')
export const FONTS = readdirSync(fontDir).filter(f => f.endsWith('.ttf')).map(f => join(fontDir, f))
