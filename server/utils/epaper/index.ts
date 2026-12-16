import type { H3Event } from 'h3'
import { berlinHour } from './common'
import { fetchEpaperData, fetchWeatherPlace, hansClient } from './data'
import { resolveDisplay } from './display'
import { buildLayout1Svg } from './layout1'
import { buildLayout2Svg, FORECAST_FROM_HOUR } from './layout2'
import { buildCodeSvg } from './pairing'
import { fetchForecast, fetchForecastDays } from './weather'
import { isPaletteName, type PaletteName } from './palette'

export { svgToPng } from './render'
export { SLEEP_HEADER, sleepSeconds } from './sleep'

/** From this hour the three days of layout 1 start tomorrow. */
const TOMORROW_FROM_HOUR = 18

/** A forecast outage must not take the panel down, the rooms are the part nobody else has. */
async function orNull<T>(what: string, p: Promise<T>): Promise<T | null> {
  try {
    return await p
  } catch (err) {
    console.warn(`[epaper] ${what} unavailable:`, err instanceof Error ? err.message : err)
    return null
  }
}

export async function epaperPayload(event: H3Event): Promise<{ svg: string; palette: PaletteName; paired: boolean }> {
  const query = getQuery(event)
  const requested = String(query.palette ?? 'spectra6')
  const palette: PaletteName = isPaletteName(requested) ? requested : 'spectra6'

  // Reported by the panel itself, nothing else can measure it. An empty value
  // means "not reported", not zero.
  const rawBattery = query.battery ? Number(query.battery) : NaN
  const battery = Number.isFinite(rawBattery)
    ? Math.round(Math.min(100, Math.max(0, rawBattery)))
    : null

  // The panel still appends `&page=N` from its button counter. There is one
  // page per display, so it is ignored rather than removed from the firmware.

  const supabase = hansClient()
  const display = await resolveDisplay(query.token, battery, process.env.EPAPER_TOKEN, async (args) => {
    const { data, error } = await supabase.rpc('display_hello', args)
    if (error) throw error
    return data
  })
  if (display.kind === 'denied') {
    throw createError({ statusCode: 401, statusMessage: 'bad or missing token' })
  }
  if (display.kind === 'busy') {
    throw createError({ statusCode: 503, statusMessage: 'too many new displays, try again later' })
  }
  if (display.kind === 'unpaired') {
    return { svg: buildCodeSvg(display.code, palette, battery), palette, paired: false }
  }

  const { config } = display
  const now = new Date()
  const hour = berlinHour(now)
  const dataP = fetchEpaperData(supabase, config.householdId, config.legacyHome && config.layout === 2)
  const placeP = orNull('weather place', fetchWeatherPlace(supabase, config.householdId))

  if (config.layout === 1) {
    const [data, place, days] = await Promise.all([dataP, placeP, placeP.then(p =>
      p && orNull('forecast', fetchForecastDays(p, hour >= TOMORROW_FROM_HOUR ? 1 : 0)))])
    return { svg: buildLayout1Svg(data, config.rooms, palette, battery, days, place, now), palette, paired: true }
  }

  // Evening and night look at tomorrow. `?forecastDay` and `?hour` override it
  // so either half of the day can be previewed at any time.
  const dayOffset = query.forecastDay !== undefined
    ? Math.max(0, Math.min(1, Number(query.forecastDay) || 0))
    : (hour >= FORECAST_FROM_HOUR ? 1 : 0)
  const [data, place, forecast] = await Promise.all([dataP, placeP, placeP.then(p =>
    p && orNull('forecast', fetchForecast(p, dayOffset)))])
  const shownHour = query.hour !== undefined ? Number(query.hour) : hour
  return { svg: buildLayout2Svg(data, palette, battery, forecast, place, shownHour), palette, paired: true }
}
