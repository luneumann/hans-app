import { berlinHour } from './common'

/**
 * How long a paired panel should sleep after this image, sent as `x-hans-sleep`
 * in seconds. Decided here so the hours can change without new firmware. The
 * firmware only accepts 15 minutes to 2 hours and otherwise uses 15 minutes.
 */
export const SLEEP_HEADER = 'x-hans-sleep'

const DAY_S = 15 * 60
const HOUR_S = 60 * 60
/** Berlin hour in which the night ends. It starts at midnight. */
const NIGHT_ENDS = 6

/**
 * Every 15 minutes, from midnight to 6 only at the next full hour. Closer than
 * 15 minutes to it, the one after. No night sleep runs past 6. Berlin is always
 * whole hours away from UTC, so counting in UTC survives both clock changes.
 */
export function sleepSeconds(now: Date): number {
  if (berlinHour(now) >= NIGHT_ENDS) return DAY_S
  const s = now.getTime() / 1000
  const next = (Math.floor(s / HOUR_S) + 1) * HOUR_S
  if (next - s >= DAY_S) return Math.floor(next - s)
  if (berlinHour(new Date(next * 1000)) >= NIGHT_ENDS) return DAY_S
  return Math.floor(next + HOUR_S - s)
}
