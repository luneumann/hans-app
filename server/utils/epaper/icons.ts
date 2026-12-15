import { INK } from './common'

export type Sky = 'sun' | 'partly' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm'

/** WMO weather code to one of seven drawings. Unknown codes get no drawing. */
export function skyOf(code: number | null): Sky | null {
  if (code === null) return null
  if (code <= 1) return 'sun'
  if (code === 2) return 'partly'
  if (code === 3) return 'cloud'
  if (code === 45 || code === 48) return 'fog'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 95) return 'storm'
  if (code >= 51 && code <= 82) return 'rain'
  return null
}

const CLOUD = '<path d="M20 48 a12 12 0 0 1 0 -24 a17 17 0 0 1 32 -4 a14 14 0 0 1 4 28 Z" fill="#FFFFFF"/>'

function sun(cx: number, cy: number, r: number): string {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4
    const at = (d: number) => `${(cx + Math.cos(a) * d).toFixed(1)} ${(cy + Math.sin(a) * d).toFixed(1)}`
    return `M${at(r + 6)} L${at(r + 13)}`
  }).join(' ')
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#FFFFFF"/><path d="${rays}"/>`
}

const DRAWING: Record<Sky, string> = {
  sun: sun(36, 36, 15),
  partly: sun(48, 22, 10) + `<g transform="translate(0 12)">${CLOUD}</g>`,
  cloud: `<g transform="translate(0 6)">${CLOUD}</g>`,
  fog: `${CLOUD}<path d="M10 58 H62 M18 68 H54"/>`,
  rain: `${CLOUD}<path d="M22 56 L17 69 M38 56 L33 69 M54 56 L49 69"/>`,
  snow: `${CLOUD}${[20, 38, 56].map(x => `<path d="M${x} 56 v12 M${x - 5} 59 l10 6 M${x + 5} 59 l-10 6" stroke-width="2"/>`).join('')}`,
  storm: `${CLOUD}<path d="M40 50 L30 62 H40 L32 74"/>`,
}

/** Line drawing, about 72 × 72 px, top left corner at x/y. */
export function weatherIcon(code: number | null, x: number, y: number): string {
  const sky = skyOf(code)
  return sky
    ? `<g data-sky="${sky}" transform="translate(${x} ${y})" fill="none" stroke="${INK}" stroke-width="3"
        stroke-linecap="round" stroke-linejoin="round">${DRAWING[sky]}</g>`
    : ''
}
