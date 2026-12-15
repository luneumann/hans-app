import type { EpaperData, Room } from './data'
import type { ForecastDay, WeatherPlace } from './weather'
import type { PaletteName } from './palette'
import { SCREEN_W, SCREEN_H } from './render'
import {
  battery, dayDe, esc, INK, isoDayDe, label, makeCtx, MONO_FONT, num, svgDocument, timeDe, type Ctx,
} from './common'
import { laundryVerdict } from './laundry'
import { weatherIcon } from './icons'

/**
 * Layout 1, Luki's design: three rooms on top, three days of weather below.
 * Black lines on white. The only colour is the yellow comfort box of a room
 * that is not ideal.
 */

const COLS = 3
const HEAD_H = 56
const ROOMS_BOTTOM = 312
const PAD = 22
const colX = (i: number) => Math.round((SCREEN_W / COLS) * i)
const COL_W = Math.round(SCREEN_W / COLS)

/**
 * Which rooms get a column. The rooms chosen in the app come first, in that
 * order. An outdoor room is always there if the household has one: if none was
 * chosen, it takes the last column. Free columns are filled with the other
 * rooms, so a panel shows something before anyone has chosen.
 */
export function pickRooms(all: Room[], chosen: string[]): Room[] {
  const picked = [...new Set(chosen)]
    .flatMap(id => all.find(r => r.id === id) ?? [])
    .slice(0, COLS)
  const outdoor = picked.some(r => r.outdoor) ? undefined : all.find(r => r.outdoor)
  const indoor = [...picked, ...all.filter(r => !r.outdoor && !picked.includes(r))]
    .slice(0, outdoor ? COLS - 1 : COLS)
  return outdoor ? [...indoor, outdoor] : indoor
}

/** Room names are free text of up to 40 characters; a column fits about 18. */
const short = (s: string, max: number) => ([...s].length > max ? `${[...s].slice(0, max - 1).join('').trimEnd()}…` : s)

const line = (x: number, y: number, w: number, h: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${INK}"/>`

function shirt(x: number, y: number): string {
  return `<path transform="translate(${x} ${y})" d="M15 3 L3 10 L8 21 L13 18 L13 43 L35 43 L35 18 L40 21 L45 10 L33 3
    C31 10 17 10 15 3 Z" fill="#FFFFFF" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`
}

function room(r: Room, i: number, rainChance: number | null, ctx: Ctx): void {
  const { push } = ctx
  const x = colX(i) + PAD
  const boxW = COL_W - PAD * 2
  push(label(short(r.name, r.stale ? 11 : 18), x, 92, INK, 'start', true))
  if (r.stale) push(label('veraltet', x + boxW, 92, INK, 'end', true))
  push(`<text x="${x - 3}" y="166" font-size="72" font-weight="300" fill="${INK}">${num(r.temp)}°</text>`)
  push(`<text x="${x}" y="200" font-size="20" fill="${INK}">${num(r.humidity, 0)} % Luftfeuchte</text>`)

  const y = 220, h = 72
  const ideal = r.outdoor || r.tone === 'good' || r.tone === 'neutral'
  // Yellow would dither to noise on a black-and-white panel; there it stays white.
  push(`<rect x="${x}" y="${y}" width="${boxW}" height="${h}" rx="8"
    fill="${ideal || ctx.mono ? '#FFFFFF' : '#FFFF00'}" stroke="${INK}" stroke-width="3"/>`)

  if (r.outdoor) {
    const l = laundryVerdict(r.temp, r.humidity, rainChance)
    push(shirt(x + 14, y + 13))
    push(label('Wäsche', x + 74, y + 29, INK, 'start', true))
    push(`<text x="${x + 74}" y="${y + 56}" font-size="23" fill="${INK}">${l?.word ?? 'keine Daten'}</text>`)
    if (l) for (let b = 0; b < 3; b++) {
      const bh = 14 + b * 11
      push(`<rect x="${x + boxW - 52 + b * 14}" y="${y + h - 16 - bh}" width="9" height="${bh}"
        fill="${b < l.bars ? INK : '#FFFFFF'}" stroke="${INK}" stroke-width="2"/>`)
    }
    return
  }
  push(`<text x="${x + 14}" y="${y + 51}" font-size="42" font-weight="600" fill="${INK}">${r.score ?? '--'}</text>`)
  push(label('Komfort', x + 92, y + 29, INK, 'start', true))
  push(`<text x="${x + 92}" y="${y + 56}" font-size="${r.label.length > 10 ? 17 : 23}" fill="${INK}">${esc(r.label)}</text>`)
}

function day(f: ForecastDay, i: number, ctx: Ctx): void {
  const { push } = ctx
  const x = colX(i) + PAD
  push(label(isoDayDe(f.date), x, ROOMS_BOTTOM + 34, INK, 'start', true))
  push(weatherIcon(f.code, x, ROOMS_BOTTOM + 52))
  push(`<text x="${x + 92}" y="${ROOMS_BOTTOM + 96}" font-size="44" font-weight="300" fill="${INK}">${num(f.high, 0)}°</text>`)
  push(`<text x="${x + COL_W - PAD * 2}" y="${ROOMS_BOTTOM + 96}" font-size="26" text-anchor="end" fill="${INK}">${num(f.low, 0)}°</text>`)
  push(`<text x="${x + 92}" y="${ROOMS_BOTTOM + 132}" font-size="20" fill="${INK}">Regen ${num(f.rainChance, 0)} %</text>`)
}

export function buildLayout1Svg(
  d: EpaperData,
  chosen: string[],
  palette: PaletteName,
  batteryPct: number | null,
  days: ForecastDay[] | null,
  place: WeatherPlace | null,
  now: Date,
): string {
  const { ctx, parts } = makeCtx(palette)
  const { push } = ctx

  const head = `font-size="22" font-family="${MONO_FONT}" font-weight="500" fill="${INK}"`
  push(`<text x="${PAD}" y="37" ${head}>${esc(dayDe(now))}</text>`)
  push(`<text x="${SCREEN_W / 2}" y="37" text-anchor="middle" ${head}>${timeDe(now)}</text>`)
  if (batteryPct !== null) push(battery(batteryPct, SCREEN_W - PAD - 98, 36, ctx.mono))
  push(line(0, HEAD_H, SCREEN_W, 3))

  const rooms = pickRooms(d.rooms, chosen)
  const rain = days?.[0]?.rainChance ?? null
  rooms.forEach((r, i) => room(r, i, rain, ctx))
  if (!rooms.length) {
    push(`<text x="${PAD}" y="170" font-size="30" fill="${INK}">Noch kein Sparrow im Haushalt.</text>`)
    push(`<text x="${PAD}" y="206" font-size="20" fill="${INK}">Füge in der Hans-App einen hinzu.</text>`)
  } else {
    for (const i of [1, 2]) push(line(colX(i) - 1, HEAD_H, 3, ROOMS_BOTTOM - HEAD_H))
  }
  push(line(0, ROOMS_BOTTOM, SCREEN_W, 3))

  if (days?.length) {
    days.slice(0, COLS).forEach((f, i) => day(f, i, ctx))
    for (const i of [1, 2]) push(line(colX(i) - 1, ROOMS_BOTTOM, 3, SCREEN_H - ROOMS_BOTTOM))
  } else {
    push(`<text x="${PAD}" y="396" font-size="30" fill="${INK}">${
      place ? 'Vorhersage nicht verfügbar' : 'Wetterort fehlt'}</text>`)
    if (!place) push(`<text x="${PAD}" y="430" font-size="20" fill="${INK}">Lege ihn in der Hans-App fest.</text>`)
  }
  return svgDocument(parts)
}
