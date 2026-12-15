import { createClient } from '@supabase/supabase-js'
import { comfortScore, dewPoint, feelsLike, type ComfortTone } from '../../../app/composables/useComfort'
import { comfortDe } from './common'
import { fetchBirdVisits, type BirdVisits } from './birds'
import type { WeatherPlace } from './weather'

/** A Sparrow as the database knows it. Displays also measure, but never count as a room. */
export interface DeviceRow {
  id: string
  room_name: string | null
  is_outdoor: boolean | null
}

export interface MeasurementRow {
  device_id: string
  measured_at: string
  temperature: number | null
  humidity: number | null
}

export interface Room {
  id: string
  name: string
  outdoor: boolean
  temp: number | null
  humidity: number | null
  score: number | null
  /** German verdict, e.g. "ideal" or "warm & feucht". */
  label: string
  tone: ComfortTone
  updatedAt: Date | null
  /** Nothing measured in the last hour. */
  stale: boolean
}

export interface EpaperData {
  /** Every Sparrow of the household, sorted by name, outdoor ones included. */
  rooms: Room[]
  outdoor: { name: string; temp: number | null; humidity: number | null; feels: number | null } | null
  house: {
    temp: number | null
    humidity: number | null
    dew: number | null
    score: number | null
    label: string
    tone: ComfortTone
  }
  /** Indoor average temperature over the window, oldest first. */
  series: number[]
  /** Wall-clock span the series covers, so a chart can label real hours. */
  seriesStart: Date | null
  seriesEnd: Date | null
  updatedAt: Date | null
  /** No reading in the last hour — the panel should say so rather than lie. */
  stale: boolean
  /** Birdhouse visits as counted by the camera Pi; null when unavailable. */
  birdVisits?: BirdVisits | null
}

const WINDOW_HOURS = 24
const STALE_MS = 60 * 60 * 1000

/**
 * PostgREST caps a single response regardless of the `limit` asked for, and it
 * truncates silently — no error, just a short array. So the window is walked in
 * pages, by what actually came back rather than by the size asked for.
 */
const PAGE_SIZE = 1000
const MAX_ROWS = 30000

function mean(vals: number[]): number | null {
  if (!vals.length) return null
  return vals.reduce((a, b) => a + b, 0) / vals.length
}

/**
 * The key these routes read with.
 *
 * The anon key is INSERT-only under RLS (see firmware/sparrow_sensor) — the
 * browser app reads through a logged-in session, which the panel has no way to
 * hold. So a service role key is required, and both spellings in circulation
 * are accepted: Supabase's dashboard calls it `service_role`, and this project
 * shortened it at first.
 *
 * Falling back to the anon key keeps the route answering, but PostgREST will
 * return an empty set rather than an error — data that looks merely missing.
 * The warning is the only place that distinction surfaces.
 */
function serviceKey(): string | undefined {
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY
  if (service) return service
  if (process.env.SUPABASE_KEY) {
    console.warn(
      '[epaper] no service role key set — falling back to the anon key, which ' +
      'RLS restricts to INSERT. Readings will come back empty.',
    )
  }
  return process.env.SUPABASE_KEY
}

/** Server-side client for the `hans` schema. Never reaches a browser. */
export function hansClient() {
  const url = process.env.SUPABASE_URL
  const key = serviceKey()
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set')
  return createClient(url, key, { auth: { persistSession: false }, db: { schema: 'hans' } })
}
export type HansClient = ReturnType<typeof hansClient>

async function fetchMeasurements(supabase: HansClient, ids: string[], sinceIso: string): Promise<MeasurementRow[]> {
  const out: MeasurementRow[] = []
  while (ids.length && out.length < MAX_ROWS) {
    const { data, error } = await supabase
      .from('measurements')
      .select('device_id, measured_at, temperature, humidity')
      .in('device_id', ids)
      .gte('measured_at', sinceIso)
      // Newest first so the row limit trims the far end of the window, never
      // the present. Reversed once the whole range is in hand.
      .order('measured_at', { ascending: false })
      .order('device_id')
      .range(out.length, out.length + PAGE_SIZE - 1)
    if (error) throw error
    if (!data?.length) break
    out.push(...data as MeasurementRow[])
  }
  return out.reverse()
}

export async function fetchEpaperData(
  supabase: HansClient, householdId: string, withBirds: boolean,
): Promise<EpaperData> {
  const since = new Date(Date.now() - WINDOW_HOURS * 60 * 60 * 1000).toISOString()
  const devices = supabase
    .from('household_devices')
    .select('id, room_name, is_outdoor')
    .eq('household_id', householdId)
    .eq('kind', 'sparrow')
    .then(({ data, error }) => {
      if (error) throw error
      return (data ?? []) as DeviceRow[]
    })

  const [rows, birdVisits] = await Promise.all([
    devices.then(d => fetchMeasurements(supabase, d.map(x => x.id), since)),
    // The birdhouse is a side note; its outage must not take the panel down.
    withBirds
      ? fetchBirdVisits(supabase).catch((err): null => {
          console.warn('[epaper] bird visits unavailable:', err instanceof Error ? err.message : err)
          return null
        })
      : null,
  ])
  return { ...deriveEpaperData(await devices, rows), birdVisits }
}

/** Where the household wants its forecast for; null until it is set in the app. */
export async function fetchWeatherPlace(supabase: HansClient, householdId: string): Promise<WeatherPlace | null> {
  const { data, error } = await supabase
    .from('household_settings')
    .select('weather_place, weather_lat, weather_lon')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw error
  if (!data || data.weather_lat === null || data.weather_lon === null) return null
  return { name: data.weather_place ?? '', lat: data.weather_lat, lon: data.weather_lon }
}

/** Pure shaping step, split out so it can be exercised without a database. Rows oldest first. */
export function deriveEpaperData(devices: DeviceRow[], rows: MeasurementRow[], now = new Date()): EpaperData {
  const latest = (id: string, metric: 'temperature' | 'humidity'): number | null =>
    rows.findLast(r => r.device_id === id && r[metric] !== null)?.[metric] ?? null

  const rooms: Room[] = devices.map((d) => {
    const temp = latest(d.id, 'temperature')
    const humidity = latest(d.id, 'humidity')
    const last = rows.findLast(r => r.device_id === d.id)
    const updatedAt = last ? new Date(last.measured_at) : null
    const verdict = comfortDe(temp, humidity)
    return {
      id: d.id,
      name: d.room_name ?? 'Ohne Namen',
      outdoor: d.is_outdoor === true,
      temp,
      humidity,
      score: comfortScore(temp, humidity),
      label: verdict.text,
      tone: verdict.tone,
      updatedAt,
      stale: !updatedAt || now.getTime() - updatedAt.getTime() > STALE_MS,
    }
  }).sort((a, b) => a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id))

  const indoor = rooms.filter(r => !r.outdoor)
  const outdoor = rooms.find(r => r.outdoor) ?? null

  const houseTemp = mean(indoor.map(r => r.temp).filter((v): v is number => v !== null))
  const houseHum = mean(indoor.map(r => r.humidity).filter((v): v is number => v !== null))
  const verdict = comfortDe(houseTemp, houseHum)

  // Indoor average temperature bucketed into ~15-minute slots, so the line
  // reflects elapsed time rather than however many rows each sensor happened
  // to produce.
  const indoorIds = new Set(indoor.map(r => r.id))
  const temps = rows.flatMap(r => indoorIds.has(r.device_id) && r.temperature !== null
    ? [{ at: new Date(r.measured_at).getTime(), value: r.temperature }]
    : [])
  const first = temps[0], lastTemp = temps[temps.length - 1]

  const newest = rows[rows.length - 1]
  const updatedAt = newest ? new Date(newest.measured_at) : null

  return {
    rooms,
    outdoor: outdoor && {
      name: outdoor.name,
      temp: outdoor.temp,
      humidity: outdoor.humidity,
      feels: feelsLike(outdoor.temp, outdoor.humidity),
    },
    house: {
      temp: houseTemp,
      humidity: houseHum,
      dew: dewPoint(houseTemp, houseHum),
      score: comfortScore(houseTemp, houseHum),
      label: verdict.text,
      tone: verdict.tone,
    },
    series: buildSeries(temps),
    seriesStart: first ? new Date(first.at) : null,
    seriesEnd: lastTemp ? new Date(lastTemp.at) : null,
    updatedAt,
    stale: !updatedAt || now.getTime() - updatedAt.getTime() > STALE_MS,
  }
}

function buildSeries(rows: { at: number; value: number }[], buckets = 96): number[] {
  if (!rows.length) return []
  const start = rows[0]!.at
  const end = rows[rows.length - 1]!.at
  const span = Math.max(1, end - start)

  const sums = new Array(buckets).fill(0)
  const counts = new Array(buckets).fill(0)
  for (const r of rows) {
    const b = Math.min(buckets - 1, Math.floor(((r.at - start) / span) * buckets))
    sums[b] += r.value
    counts[b]++
  }

  // Carry the last known value across empty buckets so a sensor gap reads as a
  // flat line rather than a drop to zero.
  const out: number[] = []
  let last: number | null = null
  for (let i = 0; i < buckets; i++) {
    if (counts[i]) last = sums[i] / counts[i]
    if (last !== null) out.push(last)
  }
  return out
}
