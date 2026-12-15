import { createHash, timingSafeEqual } from 'node:crypto'

/**
 * Which display is asking, and what it should show.
 *
 * Every panel has its own key (64 hex characters) and sends it as `token`.
 * The database only holds its hash and answers through `hans.display_hello`
 * (migration 8). A key it has never seen is registered without a household
 * and gets a code to type into the app.
 *
 * The old shared EPAPER_TOKEN still works until Luki's panel has its own key:
 * it stands for that one panel and nothing else.
 */

export interface PanelConfig {
  deviceId: string
  householdId: string
  layout: 1 | 2
  /** Chosen Sparrows for layout 1, in column order. Empty: the server picks. */
  rooms: string[]
  /** Household 1, the only one whose birdhouse reports to Hans. */
  legacyHome: boolean
}

export type Resolution =
  | { kind: 'paired'; config: PanelConfig }
  | { kind: 'unpaired'; code: string }
  | { kind: 'denied' }
  | { kind: 'busy' }

/** Calls `hans.display_hello(secret, battery, legacy)` and returns its JSON. */
export type Hello = (args: { secret: string | null; battery: number | null; legacy: boolean }) => Promise<unknown>

const sha = (s: string) => createHash('sha256').update(s).digest()

/** Constant-time, also for tokens of different length. */
export function isLegacyToken(token: string, expected: string | undefined): boolean {
  return !!expected && timingSafeEqual(sha(token), sha(expected))
}

export async function resolveDisplay(
  token: unknown, battery: number | null, legacyToken: string | undefined, hello: Hello,
): Promise<Resolution> {
  if (typeof token !== 'string' || !token) return { kind: 'denied' }

  const legacy = isLegacyToken(token, legacyToken)
  // Anything else cannot be a device key, so the database is not even asked.
  if (!legacy && !/^[0-9a-f]{64}$/.test(token)) return { kind: 'denied' }

  const r = await hello({ secret: legacy ? null : token, battery, legacy }) as Record<string, unknown> | null
  switch (r?.status) {
    case 'paired':
      return {
        kind: 'paired',
        config: {
          deviceId: String(r.device_id),
          householdId: String(r.household_id),
          layout: r.layout === 2 ? 2 : 1,
          rooms: Array.isArray(r.rooms) ? r.rooms.map(String) : [],
          legacyHome: r.legacy_home === true,
        },
      }
    case 'unpaired':
      return { kind: 'unpaired', code: String(r.code) }
    case 'busy':
      return { kind: 'busy' }
    default:
      return { kind: 'denied' }
  }
}
