import { createError, defineEventHandler, getRequestHeader, readRawBody, setResponseHeader, setResponseStatus } from 'h3'

/**
 * Feste Adresse für Sparrows und Panel (docs/UMZUG-HORST.md): reicht an die Edge Function „device“ durch.
 * Zieht Supabase um, ändert sich HANS_DEVICE_UPSTREAM, an den Geräten nichts.
 * Weitergegeben werden nur die Köpfe, die die Function kennt, nichts wird geloggt.
 */
const HEADERS = ['content-type', 'x-device-id', 'x-device-secret']
const MAX_BYTES = 64 * 1024 // wie in supabase/functions/device/handler.ts
const TIMEOUT_MS = 8000 // der Sparrow wartet 10 s

export default defineEventHandler(async (event) => {
  const upstream = (process.env.HANS_DEVICE_UPSTREAM || process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '')
  if (!upstream.startsWith('https://')) throw createError({ statusCode: 503 })

  const headers: Record<string, string> = {}
  for (const name of HEADERS) {
    const value = getRequestHeader(event, name)
    if (value !== undefined) headers[name] = value
  }

  let body: string | undefined
  if (event.method === 'POST') {
    if (Number(getRequestHeader(event, 'content-length') ?? 0) > MAX_BYTES) throw createError({ statusCode: 413 })
    body = await readRawBody(event) ?? ''
    if (body.length > MAX_BYTES) throw createError({ statusCode: 413 })
  }

  let res: Response
  let text: string
  try {
    res = await fetch(`${upstream}/functions/v1/device`, {
      method: event.method,
      headers,
      body,
      redirect: 'manual', // der Geräteschlüssel geht nur an diese Adresse
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    text = await res.text()
  }
  catch {
    throw createError({ statusCode: 502 })
  }

  setResponseStatus(event, res.status)
  setResponseHeader(event, 'Content-Type', res.headers.get('content-type') ?? 'application/json')
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return text
})
