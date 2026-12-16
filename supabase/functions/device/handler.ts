// Ohne Deno-Abhängigkeiten, damit die Tests dieselbe Datei unter Node prüfen.

/** device ist null bei einem Display: Es kennt seine ID nicht und weist sich nur mit dem Schlüssel aus */
export type Report = (device: string | null, secret: string, body: unknown) => Promise<{ http: number; body: unknown }>;
/** Signierte Download-URL für einen Pfad im privaten Bucket, oder null */
export type Sign = (path: string) => Promise<string | null>;

/** Laufzeit der Download-URL im Angebot (docs/UPDATES.md) */
export const DOWNLOAD_SECONDS = 15 * 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SECRET = /^[0-9a-f]{64}$/;
const MAX_BYTES = 64 * 1024;

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export async function handle(req: Request, report: Report, sign?: Sign): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const device = req.headers.get("x-device-id");
  const secret = req.headers.get("x-device-secret") ?? "";
  if ((device !== null && !UUID.test(device)) || !SECRET.test(secret)) return json({ error: "unauthorized" }, 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return json({ error: "too_large" }, 413);

  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BYTES) return json({ error: "too_large" }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  try {
    const res = await report(device, secret, body);
    return json(res.http === 200 && sign ? await withDownload(res.body, sign) : res.body, res.http);
  } catch (e) {
    console.error(e);
    return json({ error: "server_error" }, 500);
  }
}

/**
 * Ersetzt im Angebot den Pfad durch die signierte URL, Felder wie in docs/UPDATES.md.
 * Lässt sich keine URL erzeugen, fällt das Angebot weg. Der Pfad geht nie ans Gerät.
 */
export async function withDownload(body: unknown, sign: Sign): Promise<unknown> {
  if (!body || typeof body !== "object" || !("update" in body)) return body;
  const { update, ...rest } = body as { update: Record<string, unknown> } & Record<string, unknown>;
  const path = update && typeof update.path === "string" ? update.path : "";
  let url: string | null = null;
  try {
    url = path ? await sign(path) : null;
  } catch (e) {
    console.error(e);
  }
  if (!url) return rest;
  const { version, hw, size, sha256, sig } = update;
  return { ...rest, update: { version, hw, url, size, sha256, sig } };
}
