// Ohne Deno-Abhängigkeiten, damit die Tests dieselbe Datei unter Node prüfen.

export type Report = (device: string, secret: string, body: unknown) => Promise<{ http: number; body: unknown }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SECRET = /^[0-9a-f]{64}$/;
const MAX_BYTES = 64 * 1024;

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export async function handle(req: Request, report: Report): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const device = req.headers.get("x-device-id") ?? "";
  const secret = req.headers.get("x-device-secret") ?? "";
  if (!UUID.test(device) || !SECRET.test(secret)) return json({ error: "unauthorized" }, 401);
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
    return json(res.body, res.http);
  } catch (e) {
    console.error(e);
    return json({ error: "server_error" }, 500);
  }
}
