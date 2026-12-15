import type { HansClient } from './data'

export interface BirdVisits {
  /** Berlin calendar day the count belongs to, YYYY-MM-DD. */
  day: string
  yesterday: boolean
  count: number | null
  /**
   * Total visits over the seven days ending with `day`, that day included;
   * null when none of them has a row. Days the Pi sent nothing for add
   * nothing, so an offline stretch shows as a smaller week, not a wrong one.
   */
  weekSum: number | null
}

export const BIRD_WEEK_DAYS = 7

/**
 * Before this Berlin hour the panel shows yesterday's visits: early in the
 * morning today's count is still close to zero and says nothing.
 */
export const BIRD_TODAY_FROM_HOUR = 9

function berlinParts(now: Date): { day: string; hour: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(x => [x.type, x.value]))
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }
}

/** Which Berlin day the panel should count, given the time. Pure, for testing. */
export function birdDay(now: Date): { day: string; yesterday: boolean } {
  const { day, hour } = berlinParts(now)
  if (hour >= BIRD_TODAY_FROM_HOUR) return { day, yesterday: false }
  return { day: shiftDay(day, -1), yesterday: true }
}

function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + by)
  return d.toISOString().slice(0, 10)
}

interface BirdRow { day: string; visits: number }

/**
 * The shown day's count and the week's total, from rows ordered newest first.
 * Pure, for testing: the first row seen for a day is its current count.
 */
export function shapeBirdVisits(day: string, yesterday: boolean, rows: BirdRow[]): BirdVisits {
  const latest = new Map<string, number>()
  for (const r of rows) if (!latest.has(r.day)) latest.set(r.day, r.visits)

  let weekSum: number | null = null
  for (let i = 0; i < BIRD_WEEK_DAYS; i++) {
    const v = latest.get(shiftDay(day, -i))
    if (v !== undefined) weekSum = (weekSum ?? 0) + v
  }
  return { day, yesterday, count: latest.get(day) ?? null, weekSum }
}

/**
 * The birdhouse Pi appends a row to `birdhouse_visits` whenever a day's count
 * changes (today and yesterday, so late deletions land too). The newest row of
 * a day is the current count. The Pi does the counting because grouping clips
 * into visits and discarding false triggers lives there.
 *
 * One query covers the shown day and the six before it, for the week's total.
 */
export async function fetchBirdVisits(supabase: HansClient, now = new Date()): Promise<BirdVisits> {
  const { day, yesterday } = birdDay(now)
  const { data, error } = await supabase
    .schema('public')
    .from('birdhouse_visits')
    .select('day, visits')
    .gte('day', shiftDay(day, -(BIRD_WEEK_DAYS - 1)))
    .lte('day', day)
    .order('recorded_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(5000)
  if (error) throw error
  return shapeBirdVisits(day, yesterday, (data ?? []) as BirdRow[])
}
