// Schreibt die Vorschaubilder nach docs/panel/ und für die App nach mobile/assets/panel/,
// mit erfundenen Werten: npm run panel:vorschau
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildLayout1Svg } from '../server/utils/epaper/layout1'
import { buildLayout2Svg } from '../server/utils/epaper/layout2'
import { buildCodeSvg } from '../server/utils/epaper/pairing'
import { svgToPng } from '../server/utils/epaper/render'
import { data, DAYS, FONTS, FORECAST, NOW, PLACE } from '../server/tests/beispiel'

const birds = { ...data(), birdVisits: { day: '2026-06-16', yesterday: false, count: 12, weekSum: 74 } }
const pictures = {
  'layout-1': buildLayout1Svg(data(), ['wohnen', 'schlafen'], 'spectra6', 87, DAYS, PLACE, NOW),
  'layout-2-tag': buildLayout2Svg(birds, 'spectra6', 87, FORECAST, PLACE, 12),
  'layout-2-abend': buildLayout2Svg(birds, 'spectra6', 87, FORECAST, PLACE, 22),
  'code': buildCodeSvg('K7MXP2QD', 'spectra6', 87),
}
// Für die Auswahl in der App. Ohne Vögel, die sieht nur Lukis Haushalt.
const app = {
  'layout-1': pictures['layout-1'],
  'layout-2': buildLayout2Svg(data(), 'spectra6', 87, FORECAST, PLACE, 12),
}
async function main() {
  for (const [name, svg] of Object.entries(pictures)) {
    writeFileSync(join(import.meta.dirname, '../docs/panel', `${name}.png`), await svgToPng(svg, 'spectra6', FONTS))
  }
  const dir = join(import.meta.dirname, '../mobile/assets/panel')
  mkdirSync(dir, { recursive: true })
  for (const [name, svg] of Object.entries(app)) writeFileSync(join(dir, `${name}.png`), await svgToPng(svg, 'spectra6', FONTS))
}
main()
