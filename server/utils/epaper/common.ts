import { comfortLabel, type ComfortTone } from '../../../app/composables/useComfort'
import type { PaletteName } from './palette'
import { SCREEN_W, SCREEN_H } from './render'

/**
 * Shared by every panel image: text helpers, German wording, number and date
 * formats. Everything on the panel is German and runs on Berlin time.
 */

export const TZ = 'Europe/Berlin'
export const FONT = 'Geist, Helvetica Neue, Helvetica, Arial, sans-serif'
export const MONO_FONT = 'Geist Mono, Menlo, Courier New, monospace'
export const INK = '#000000'

export interface Ctx {
  mono: boolean
  accent: string
  push: (s: string) => void
}

export function esc(s: string): string {
  return s.replace(/[<>&'"]/g, c => (
    { '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]!
  ))
}

/** German number: decimal comma, "--" when there is no value. */
export const num = (v: number | null | undefined, d = 1): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '--' : v.toFixed(d).replace('.', ',').replace(/^-/, '−')

/** Small caps label. Deliberately tiny, the number is the content. */
export function label(text: string, x: number, y: number, fill = INK, anchor = 'start', mono = false): string {
  const font = mono ? ` font-family="${MONO_FONT}" font-weight="500"` : ''
  return `<text x="${x}" y="${y}" font-size="${mono ? 15 : 13}" letter-spacing="${mono ? 1.5 : 2}" text-anchor="${anchor}"
    fill="${fill}"${font}>${esc(text.toUpperCase())}</text>`
}

/** Battery pill. Only the panel knows its charge, so it sends the value in the URL. */
export function battery(pct: number, x: number, y: number, mono: boolean): string {
  const w = 34, h = 16
  const fill = pct <= 15 && !mono ? '#FF0000' : INK
  const inner = Math.max(1, Math.round((w - 6) * Math.min(100, Math.max(0, pct)) / 100))
  return [
    `<rect x="${x}" y="${y - h + 3}" width="${w}" height="${h}" rx="3"
      fill="#FFFFFF" stroke="${INK}" stroke-width="2"/>`,
    `<rect x="${x + w + 1}" y="${y - h + 8}" width="3" height="6" fill="${INK}"/>`,
    `<rect x="${x + 3}" y="${y - h + 6}" width="${inner}" height="${h - 6}" fill="${fill}"/>`,
    `<text x="${x + w + 12}" y="${y}" font-size="18" fill="${INK}">${pct} %</text>`,
  ].join('')
}

const FLAG_DE: Record<string, string> = {
  comfortable: 'ideal', cold: 'kalt', warm: 'warm', dry: 'trocken', humid: 'feucht', 'no data': 'keine Daten',
}

/** The shared comfort verdict in German, e.g. "ideal", "warm & feucht". */
export function comfortDe(temp: number | null, humidity: number | null): { text: string; tone: ComfortTone } {
  const { text, tone } = comfortLabel(temp, humidity)
  return { text: text.split(' & ').map(f => FLAG_DE[f] ?? f).join(' & '), tone }
}

/** „Di, 15. Dez." */
export function dayDe(d: Date, timeZone = TZ): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('de-DE', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone,
  }).formatToParts(d).map(x => [x.type, x.value]))
  // "Mai", "Juni" and "Juli" come without a full stop from Intl, the rest with one.
  return `${(p.weekday ?? '').replace('.', '')}, ${p.day}. ${p.month}`
}

/** A calendar day like 2026-12-16, without any time zone shift. */
export const isoDayDe = (iso: string): string => dayDe(new Date(`${iso}T12:00:00Z`), 'UTC')

export function timeDe(d: Date): string {
  return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ })
}

export const berlinHour = (d: Date): number => Number(new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hour: '2-digit', hourCycle: 'h23',
}).format(d))

export function makeCtx(palette: PaletteName): { ctx: Ctx; parts: string[] } {
  const parts: string[] = [`<rect width="${SCREEN_W}" height="${SCREEN_H}" fill="#FFFFFF"/>`]
  return {
    parts,
    ctx: {
      mono: palette === 'mono',
      accent: palette === 'mono' ? INK : '#0000FF',
      push: (s: string) => { parts.push(s) },
    },
  }
}

export function svgDocument(parts: string[]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SCREEN_W}" height="${SCREEN_H}"
    viewBox="0 0 ${SCREEN_W} ${SCREEN_H}" font-family="${FONT}">${parts.join('')}</svg>`
}
