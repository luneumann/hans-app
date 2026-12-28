// Versand über den Expo-Push-Dienst. Ohne Deno-Abhängigkeiten, damit die Tests dieselbe Datei unter Node prüfen.
// Doku: https://docs.expo.dev/push-notifications/sending-notifications/ (nachgesehen am 28. Dezember 2026)

const SEND = "https://exp.host/--/api/v2/push/send";
const RECEIPTS = "https://exp.host/--/api/v2/push/getReceipts";
/** Mehr nimmt Expo je Anfrage nicht an */
export const MAX_MESSAGES = 100;
const TIMEOUT_MS = 15_000;
/** Pausen nach „zu viele Anfragen“ */
const PAUSES_MS = [1000, 4000];

export type Message = {
  to: string;
  title: string;
  body: string;
  sound: "default";
  priority: "high";
  /** Sekunden. Danach stellt niemand mehr zu */
  ttl: number;
  channelId: string;
  collapseId: string;
  tag: string;
  data: Record<string, string>;
};
export type Net = { fetch: typeof fetch; sleep: (ms: number) => Promise<void> };
/** errors: wie oft welcher Fehlercode vorkam. Nie Empfänger oder Texte */
export type Sent = { accepted: Record<string, string>; gone: string[]; errors: Record<string, number> };

type Reply = { ok: true; data: unknown } | { ok: false; status: number; code: string };

const CODE = /^[A-Za-z_]{1,60}$/;
const codeOf = (v: unknown, instead: string) => (typeof v === "string" && CODE.test(v) ? v : instead);
const count = (errors: Record<string, number>, code: string, n = 1) => { errors[code] = (errors[code] ?? 0) + n; };

/** status 0: Es kam keine brauchbare Antwort. Ob Expo die Anfrage angenommen hat, ist dann offen */
async function post(url: string, body: unknown, net: Net): Promise<Reply> {
  try {
    const res = await net.fetch(url, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const reply = await res.json().catch(() => null);
    if (res.ok && reply?.data) return { ok: true, data: reply.data };
    return { ok: false, status: res.ok ? 0 : res.status, code: codeOf(reply?.errors?.[0]?.code, `http_${res.status}`) };
  } catch {
    return { ok: false, status: 0, code: "no_answer" };
  }
}

/**
 * Verschickt jede Nachricht höchstens einmal. Wiederholt wird nur, was Expo sicher abgelehnt hat:
 * - 429: dieselbe Anfrage nach einer Pause
 * - andere 4xx: in Hälften, damit ein einzelner unzulässiger Empfänger nicht alle anderen aussperrt
 * Nach 5xx oder ohne Antwort ist offen, ob etwas ankam. Dann bleibt es dabei.
 */
export async function send(messages: Message[], net: Net): Promise<Sent> {
  const out: Sent = { accepted: {}, gone: [], errors: {} };
  async function part(list: Message[]): Promise<void> {
    let r = await post(SEND, list, net);
    for (const ms of PAUSES_MS) {
      if (r.ok || r.status !== 429) break;
      await net.sleep(ms);
      r = await post(SEND, list, net);
    }
    if (!r.ok) {
      if (r.status >= 400 && r.status < 500 && r.status !== 429 && list.length > 1) {
        const half = Math.ceil(list.length / 2);
        await part(list.slice(0, half));
        await part(list.slice(half));
        return;
      }
      return count(out.errors, r.code, list.length);
    }
    const tickets = Array.isArray(r.data) ? r.data : [];
    list.forEach((m, i) => {
      const t = tickets[i];
      if (t?.status === "ok" && typeof t.id === "string") out.accepted[t.id] = m.to;
      else if (t?.details?.error === "DeviceNotRegistered") out.gone.push(m.to);
      else count(out.errors, codeOf(t?.details?.error, "bad_ticket"));
    });
  }
  for (let i = 0; i < messages.length; i += MAX_MESSAGES) await part(messages.slice(i, i + MAX_MESSAGES));
  return out;
}

/** done: beantwortet · gone: Quittungen, laut denen es das Handy nicht mehr gibt. Fehlende kommen beim nächsten Lauf dran */
export async function receipts(ids: string[], net: Net): Promise<{ done: string[]; gone: string[]; errors: Record<string, number> }> {
  const r = await post(RECEIPTS, { ids }, net);
  if (!r.ok) return { done: [], gone: [], errors: { [r.code]: 1 } };
  const out = { done: [] as string[], gone: [] as string[], errors: {} as Record<string, number> };
  const data = r.data as Record<string, { status?: unknown; details?: { error?: unknown } } | undefined>;
  for (const id of ids) {
    const answer = Object.hasOwn(data, id) ? data[id] : undefined;
    if (!answer) continue;
    out.done.push(id);
    if (answer.status === "ok") continue;
    if (answer.details?.error === "DeviceNotRegistered") out.gone.push(id);
    else count(out.errors, codeOf(answer.details?.error, "bad_receipt"));
  }
  return out;
}
