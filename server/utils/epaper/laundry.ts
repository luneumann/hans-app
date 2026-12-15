/**
 * Does laundry dry outside right now? A simple rule, meant to be read:
 *
 *   rain chance from 50 %, or 2 °C and colder   → 0 bars, "drinnen"
 *   otherwise points:
 *     warm air      from 20 °C: 2,  from 12 °C: 1
 *     dry air       up to 55 %: 2,  up to 75 %: 1
 *     rain chance   from 25 %: −1
 *   4 points → 3 bars "gut",  2–3 → 2 bars "mittel",  less → 1 bar "schlecht"
 *
 * Temperature and humidity come from the outdoor Sparrow, the rain chance from
 * the first forecast day shown. Without a forecast the rain is left out.
 */
export interface Laundry {
  bars: 0 | 1 | 2 | 3
  word: string
}

export function laundryVerdict(
  temp: number | null, humidity: number | null, rainChance: number | null,
): Laundry | null {
  if (temp === null || humidity === null) return null
  if (temp <= 2 || (rainChance !== null && rainChance >= 50)) return { bars: 0, word: 'drinnen' }

  let points = 0
  if (temp >= 20) points += 2
  else if (temp >= 12) points += 1
  if (humidity <= 55) points += 2
  else if (humidity <= 75) points += 1
  if (rainChance !== null && rainChance >= 25) points -= 1

  if (points >= 4) return { bars: 3, word: 'gut' }
  if (points >= 2) return { bars: 2, word: 'mittel' }
  return { bars: 1, word: 'schlecht' }
}
