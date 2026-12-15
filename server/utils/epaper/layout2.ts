import type { EpaperData } from './data'
import type { Forecast, WeatherPlace } from './weather'
import type { ComfortTone } from '../../../app/composables/useComfort'
import type { PaletteName } from './palette'
import { SCREEN_W, SCREEN_H } from './render'
import { battery, dayDe, esc, isoDayDe, label, makeCtx, num, svgDocument, timeDe, type Ctx } from './common'

/**
 * Layout 2: the original panel, one house average plus forecast or day course.
 *
 * Two constraints shape all of them. There are six colours and no greys, so
 * colour carries meaning (comfort verdict, indoor vs. outdoor) and never
 * decoration — a tint would come out as dither noise. And text is always pure
 * black on pure white: any other pairing halftones, which at 17 px is
 * unreadable from across the room.
 */

const PAD = 32
const RULE = '#000000'

const TONE_FILL: Record<ComfortTone, string> = {
  good: '#00FF00', warn: '#FFFF00', bad: '#FF0000', neutral: '#FFFFFF',
}
// Spectra-6 green and red both render dark enough that black type disappears
// into them; yellow is light enough to carry it.
const TONE_INK: Record<ComfortTone, string> = {
  good: '#FFFFFF', warn: '#000000', bad: '#FFFFFF', neutral: '#000000',
}

/**
 * On a two-colour panel every tint becomes a 50 % dither, which swallows any
 * text sitting on it. Mono therefore drops colour and encodes the verdict as
 * fill weight: bad inverts to solid black, everything else stays paper.
 */
function toneFill(tone: ComfortTone, mono: boolean): string {
  if (!mono) return TONE_FILL[tone]
  return tone === 'bad' ? '#000000' : '#FFFFFF'
}
function toneInk(tone: ComfortTone, mono: boolean): string {
  if (!mono) return TONE_INK[tone]
  return tone === 'bad' ? '#FFFFFF' : '#000000'
}
/** Half-height bar marking `warn` in mono, where yellow is unavailable. */
function toneHatch(tone: ComfortTone, mono: boolean, x: number, y: number, size: number): string {
  if (!mono || tone !== 'warn') return ''
  return `<rect x="${x}" y="${y + size / 2}" width="${size}" height="${size / 2}" fill="#000000"/>`
}

const formatStamp = (d: Date | null): string => d ? `${dayDe(d)} · ${timeDe(d)}` : 'keine Messwerte'

function header(d: EpaperData, batteryPct: number | null, ctx: Ctx): void {
  ctx.push(`<text x="${PAD}" y="46" font-size="30" font-weight="600"
    letter-spacing="6" fill="#000000">HANS</text>`)
  // The battery pill claims the right edge; the timestamp shifts left to clear
  // it rather than measuring text width in a headless renderer.
  const stampRight = batteryPct === null ? SCREEN_W - PAD : SCREEN_W - PAD - 106
  ctx.push(`<text x="${stampRight}" y="46" font-size="17" text-anchor="end"
    fill="${d.stale && !ctx.mono ? '#FF0000' : '#000000'}">${esc(
      d.stale ? `veraltet · ${formatStamp(d.updatedAt)}` : formatStamp(d.updatedAt),
    )}</text>`)
  if (batteryPct !== null) ctx.push(battery(batteryPct, SCREEN_W - PAD - 72, 46, ctx.mono))
  // Birdhouse visits in the free stretch after the wordmark. Before 09:00 it is
  // yesterday's count (see BIRD_TODAY_FROM_HOUR), and the label says so. The
  // total of the last seven days, that one included, trails it.
  if (d.birdVisits) {
    const b = d.birdVisits
    const week = b.weekSum === null ? '' : ` · Woche ${b.weekSum}`
    ctx.push(`<text x="${PAD + 132}" y="46" font-size="17" fill="#000000">${esc(
      `Vögel ${b.yesterday ? 'gestern' : 'heute'} · ${b.count ?? '--'}${week}`,
    )}</text>`)
  }
  ctx.push(`<rect x="${PAD}" y="64" width="${SCREEN_W - PAD * 2}" height="3" fill="${RULE}"/>`)
}

// ─── dashboard ───────────────────────────────────────────────────────────────
// Right half is always the indoor reading. Left half changes with the clock:
// from 18:00 through 10:00 the next morning it carries tomorrow's forecast,
// which is when that is worth knowing; the rest of the day it answers the
// question the forecast cannot — whether opening the windows would help.

/** Vertical rule between the two halves. */
const SPLIT_X = 462

/** The forecast holds the left panel from this hour until that one, next day. */
export const FORECAST_FROM_HOUR = 21
export const FORECAST_UNTIL_HOUR = 10

function panelIndoor(d: EpaperData, ctx: Ctx): void {
  const { push, mono } = ctx
  const x = SPLIT_X + 26

  push(label('drinnen', x, 104))
  push(`<text x="${x}" y="190" font-size="92" font-weight="300"
    fill="#000000">${esc(num(d.house.temp))}°</text>`)
  push(`<text x="${x}" y="226" font-size="22"
    fill="#000000">${esc(`${num(d.house.humidity, 0)} % Luftfeuchte`)}</text>`)
  push(`<text x="${x}" y="254" font-size="18"
    fill="#000000">${esc(`Taupunkt ${num(d.house.dew)}°`)}</text>`)

  const by = 286
  push(`<rect x="${x}" y="${by}" width="${SCREEN_W - PAD - x}" height="84" rx="10"
    fill="${toneFill(d.house.tone, mono)}" stroke="${RULE}" stroke-width="3"/>`)
  push(toneHatch(d.house.tone, mono, x, by, 84))
  push(`<text x="${x + 22}" y="${by + 58}" font-size="46" font-weight="600"
    fill="${toneInk(d.house.tone, mono)}">${d.house.score ?? '--'}</text>`)
  push(label('Komfort', x + 96, by + 34, toneInk(d.house.tone, mono)))
  push(`<text x="${x + 96}" y="${by + 64}" font-size="22"
    fill="${toneInk(d.house.tone, mono)}">${esc(d.house.label)}</text>`)

  // Outdoor sits below the rule on every page and at every hour — the one
  // reading you want without having to think about what the panel is showing.
  // It comes from the balcony sparrow rather than the forecast: a measurement
  // at the window beats a grid point five kilometres away.
  const oy = 404
  push(`<rect x="${x}" y="${oy - 26}" width="${SCREEN_W - PAD - x}" height="2" fill="${RULE}"/>`)
  push(label(d.outdoor ? `draußen · ${d.outdoor.name}` : 'draußen', x, oy, ctx.accent))
  if (d.outdoor) {
    push(`<text x="${x}" y="${oy + 50}" font-size="52" font-weight="300"
      fill="#000000">${esc(num(d.outdoor.temp))}°</text>`)
    push(`<text x="${SCREEN_W - PAD}" y="${oy + 50}" font-size="24" text-anchor="end"
      fill="#000000">${esc(num(d.outdoor.humidity, 0))} %</text>`)
  } else {
    push(`<text x="${x}" y="${oy + 44}" font-size="24"
      fill="#000000">kein Messwert</text>`)
  }
}

const hh = (h: number): string => `${String(h).padStart(2, '0')}:00`

/**
 * Frost or ice for the forecast day, in the free corner beside the low.
 *
 * Only drawn when there is something to say — an empty "no frost" box all
 * summer would train the eye to skip the corner. Slippery roads outrank a
 * frosted windscreen.
 *
 * Black on white with an outline, like the rest of the text. A red or blue
 * fill looked like a warning but read badly: the panel dithers white type on
 * those colours, and at this size the letters broke up from across the room.
 */
function winterBadge(f: Forecast, ctx: Ctx): void {
  const { push } = ctx
  const { frost, slippery } = f.winter
  if (!frost && !slippery) return

  const x = 262, y = 128, w = SPLIT_X - 30 - x, h = 70
  let title: string, line: string
  if (slippery) {
    title = { 'black ice': 'Glatteis', 'freezing rain': 'Eisregen', snow: 'Schnee' }[slippery.kind]
    line = slippery.kind === 'snow' && slippery.snowCm > 0
      ? `${num(slippery.snowCm, slippery.snowCm < 10 ? 1 : 0)} cm · ${hh(slippery.hour)}`
      : `ab ${hh(slippery.hour)}`
  } else {
    title = 'Frost · kratzen'
    line = `ab ${hh(frost!.from)}`
  }
  const ink = '#000000'
  push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"
    fill="#FFFFFF" stroke="${RULE}" stroke-width="3"/>`)
  push(label(title, x + 16, y + 27, ink))
  push(`<text x="${x + 16}" y="${y + 56}" font-size="22" fill="${ink}">${esc(line)}</text>`)
}

function panelForecast(f: Forecast | null, place: WeatherPlace | null, ctx: Ctx): void {
  const { push, accent } = ctx

  if (!f) {
    push(label(['Vorhersage', place?.name].filter(Boolean).join(' · '), PAD, 104))
    push(`<text x="${PAD}" y="180" font-size="30" fill="#000000">${
      place ? 'Vorhersage nicht verfügbar' : 'Wetterort fehlt'}</text>`)
    if (!place) push(`<text x="${PAD}" y="214" font-size="19" fill="#000000">Lege ihn in der Hans-App fest.</text>`)
    return
  }

  push(label([isoDayDe(f.date), place?.name].filter(Boolean).join(' · '), PAD, 104))
  // The high is what a forecast is read for; the low trails it at half the
  // size, the way every weather app sets it.
  push(`<text x="${PAD}" y="192" font-size="86" font-weight="300"
    fill="#000000">${esc(`${num(f.high, 0)}°`)}</text>`)
  push(`<text x="${PAD + 140}" y="192" font-size="44" font-weight="300"
    fill="#000000">${esc(`${num(f.low, 0)}°`)}</text>`)
  winterBadge(f, ctx)

  const peak = Math.max(...f.hourly.map(h => h.mm), 0)
  const bx = PAD, bw = SPLIT_X - 30 - PAD
  const base = 352, maxH = 92
  const colW = bw / 24

  if (peak <= 0) {
    // No bars, no axis, no baseline. An hour axis with nothing on it is what
    // made the message look stranded — the absence of rain is a statement, not
    // a chart that failed to draw.
    push(label('Regen', PAD, 238))
    push(`<text x="${bx}" y="272" font-size="34" fill="#000000">kein Regen erwartet</text>`)
  } else {
    push(label('Regen je Stunde', PAD, 238))
    push(`<rect x="${bx}" y="${base}" width="${bw}" height="2" fill="${RULE}"/>`)
    // Scale to at least 1 mm so a drizzle does not draw like a downpour.
    const scale = Math.max(peak, 1)
    for (const h of f.hourly) {
      if (h.mm <= 0) continue
      const bh = Math.max(3, (h.mm / scale) * maxH)
      push(`<rect x="${(bx + h.hour * colW + 1).toFixed(1)}" y="${(base - bh).toFixed(1)}"
        width="${(colW - 2).toFixed(1)}" height="${bh.toFixed(1)}" fill="${accent}"/>`)
    }
    push(`<text x="${bx + bw}" y="${base - maxH + 4}" font-size="15" text-anchor="end"
      fill="#000000">${esc(`Spitze ${num(peak)} mm`)}</text>`)
    for (const h of [0, 6, 12, 18]) {
      push(label(String(h).padStart(2, '0'), bx + h * colW, base + 24))
    }
    push(label('24', bx + bw, base + 24, '#000000', 'end'))
  }

  const wettest = f.hourly.reduce((a, b) => (b.mm > a.mm ? b : a), { hour: 0, mm: 0 })
  const summary = f.rainTotal > 0
    ? `${num(f.rainTotal)} mm gesamt · am meisten gegen ${hh(wettest.hour)}`
    : `Schauer höchstens ${Math.max(...f.hourly.map(h => h.chance), 0)} % wahrscheinlich`
  push(`<text x="${bx}" y="${peak > 0 ? base + 62 : 302}" font-size="19"
    fill="#000000">${esc(summary)}</text>`)
}

/**
 * The indoor day, at a size worth reading across the room.
 *
 * A stroked line rather than a filled area. Filling made sense while the scale
 * was tight enough for the curve to work the whole height; against a six-degree
 * floor the shape only occupies a third of it, and the fill below turns into a
 * solid block with a faint ripple on top — a lot of ink saying very little.
 */
function panelDayCourse(d: EpaperData, ctx: Ctx): void {
  const { push, accent } = ctx

  push(label('drinnen · letzte 24 h', PAD, 104))

  const x = PAD, w = SPLIT_X - 30 - PAD
  const top = 150, base = 392, h = base - top

  if (d.series.length < 2) {
    push(`<text x="${x}" y="${top + 60}" font-size="30" fill="#000000">noch zu wenig Verlauf</text>`)
    return
  }

  const lo = Math.min(...d.series)
  const hi = Math.max(...d.series)
  // A room moves through maybe two degrees in a day. Scaling to whatever range
  // the data happens to have would stretch that across the full height and
  // draw a mountain out of it; a six-degree floor keeps the shape honest about
  // how small the change actually is.
  const span = Math.max(hi - lo, 6)
  const mid = (hi + lo) / 2
  const yTop = mid + span / 2, yBot = mid - span / 2
  const yOf = (v: number) => base - ((v - yBot) / (yTop - yBot)) * h

  const pts = d.series.map((v, i) =>
    `${(x + (i / (d.series.length - 1)) * w).toFixed(1)},${yOf(v).toFixed(1)}`)

  push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${accent}" stroke-width="4"
    stroke-linejoin="round" stroke-linecap="round"/>`)
  push(`<rect x="${x}" y="${base}" width="${w}" height="2" fill="${RULE}"/>`)

  // Value axis: only the two numbers that matter, sitting on their own lines.
  // Dashed rather than a faint grey — opacity has nowhere to go in a six-colour
  // palette and would dither into noise. The labels get a white plate because
  // the filled area runs underneath them at unpredictable heights.
  for (const v of [hi, lo]) {
    const vy = yOf(v)
    push(`<line x1="${x}" y1="${vy.toFixed(1)}" x2="${x + w}" y2="${vy.toFixed(1)}"
      stroke="#000000" stroke-width="1" stroke-dasharray="4 5"/>`)
    const label = `${num(v)}°`
    const lw = label.length * 9 + 10
    push(`<rect x="${(x + w - lw).toFixed(1)}" y="${(vy - 22).toFixed(1)}"
      width="${lw}" height="20" fill="#FFFFFF"/>`)
    push(`<text x="${x + w - 5}" y="${(vy - 7).toFixed(1)}" font-size="16" text-anchor="end"
      fill="#000000">${esc(label)}</text>`)
  }

  // Time axis from the real window rather than assuming a full 24 hours — a
  // sensor gap would otherwise mislabel the whole chart.
  if (d.seriesStart && d.seriesEnd) {
    const span_ms = d.seriesEnd.getTime() - d.seriesStart.getTime()
    for (const frac of [0, 0.5, 1]) {
      const t = new Date(d.seriesStart.getTime() + span_ms * frac)
      const anchor = frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'
      push(label(timeDe(t), x + frac * w, base + 26, '#000000', anchor))
    }
  }

  const now = d.series[d.series.length - 1]!
  const change = now - d.series[0]!
  push(`<text x="${x}" y="${base + 62}" font-size="20" fill="#000000">${esc(
    `jetzt ${num(now)}° · ${change >= 0 ? '+' : ''}${num(change)}° in dieser Zeit`,
  )}</text>`)
}

function layoutDashboard(d: EpaperData, ctx: Ctx, forecast: Forecast | null, place: WeatherPlace | null, hour: number): void {
  ctx.push(`<rect x="${SPLIT_X}" y="64" width="3" height="${SCREEN_H - 64}" fill="${RULE}"/>`)
  panelIndoor(d, ctx)
  // 21:00 through 10:00: the window where the coming day is the useful
  // question. Outside it, the day the flat has actually had.
  if (hour >= FORECAST_FROM_HOUR || hour < FORECAST_UNTIL_HOUR) panelForecast(forecast, place, ctx)
  else panelDayCourse(d, ctx)
}

export function buildLayout2Svg(
  d: EpaperData,
  palette: PaletteName,
  batteryPct: number | null,
  forecast: Forecast | null,
  place: WeatherPlace | null,
  hour: number,
): string {
  const { ctx, parts } = makeCtx(palette)
  header(d, batteryPct, ctx)
  layoutDashboard(d, ctx, forecast, place, hour)
  return svgDocument(parts)
}
