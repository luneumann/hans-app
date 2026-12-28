// Gemeinsames für die Tests: gültige Antwort, SDK mit erfundenem Netz, kleine Fotos.
import Anthropic from '@anthropic-ai/sdk'
import sharp from 'sharp'

export const candidate = (name = 'Monstera deliciosa', care = {}) => ({
  name_de: 'Fensterblatt', name_botanical: name, confidence: 'high',
  care: { water_days: 8, light: 'bright', place: 'Hell am Ostfenster', temp_min: 16, temp_max: 28, tips: ['Blätter abstauben.'], toxicity: 'toxic', ...care },
})
export const result = (extra = {}) => ({ is_plant: true, candidates: [candidate()], name_ideas: ['Momo', 'Fred'], ...extra })
export const message = (body = result(), extra = {}) => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'test', stop_reason: 'end_turn', stop_sequence: null,
  content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: typeof body === 'string' ? body : JSON.stringify(body) }],
  usage: { input_tokens: 2000, output_tokens: 1000 }, ...extra,
})

/** Das echte SDK, nur fetch ist ersetzt. answer: Funktion oder feste Antwort {status, body} */
export function fakeClient(answer) {
  const requests = []
  const fetch = async (url, init) => {
    requests.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) })
    const { status = 200, body } = typeof answer === 'function' ? await answer(requests.at(-1), init) : answer
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'retry-after-ms': '1' } })
  }
  return { client: new Anthropic({ apiKey: 'test', fetch, logLevel: 'off' }), sdk: Anthropic, requests }
}
export const apiError = (status, type, details) =>
  ({ status, body: { type: 'error', error: { type, message: 'GEHEIM', ...details && { details } }, request_id: 'req_1' } })

export const jpeg = (width = 60, height = 40, options = {}) =>
  sharp({ create: { width, height, channels: 3, background: '#3a7' } }).jpeg(options)
export const gps = { IFD0: { Make: 'Testkamera' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '1/1 2/1 3/1' } }
