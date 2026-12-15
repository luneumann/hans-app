import type { PaletteName } from './palette'
import { SCREEN_W } from './render'
import { battery, INK, label, makeCtx, MONO_FONT, svgDocument } from './common'

/** „K7MXP2QD" → „K7MX P2QD", so it can be read off across the room. */
export const spacedCode = (code: string): string => code.replace(/(.{4})(?=.)/g, '$1 ')

/** Shown until the panel belongs to a household. */
export function buildCodeSvg(code: string, palette: PaletteName = 'spectra6', batteryPct: number | null = null): string {
  const { ctx, parts } = makeCtx(palette)
  const mid = SCREEN_W / 2
  ctx.push(`<text x="32" y="46" font-size="30" font-weight="600" letter-spacing="6" fill="${INK}">HANS</text>`)
  if (batteryPct !== null) ctx.push(battery(batteryPct, SCREEN_W - 32 - 72 - 20, 46, ctx.mono))
  ctx.push(`<rect x="32" y="64" width="${SCREEN_W - 64}" height="3" fill="${INK}"/>`)
  ctx.push(label('Code für dieses Panel', mid, 136, INK, 'middle', true))
  ctx.push(`<rect x="110" y="164" width="${SCREEN_W - 220}" height="132" rx="12"
    fill="#FFFFFF" stroke="${INK}" stroke-width="4"/>`)
  ctx.push(`<text x="${mid}" y="256" font-size="76" font-family="${MONO_FONT}" font-weight="500"
    text-anchor="middle" letter-spacing="4" fill="${INK}">${spacedCode(code)}</text>`)
  ctx.push(`<text x="${mid}" y="356" font-size="28" text-anchor="middle" fill="${INK}">Tippe diesen Code in der Hans-App ein.</text>`)
  ctx.push(`<text x="${mid}" y="396" font-size="20" text-anchor="middle" fill="${INK}">Danach zeigt das Panel die Werte deines Haushalts.</text>`)
  return svgDocument(parts)
}
