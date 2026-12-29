// Ohne Deno-Abhängigkeiten, damit die Tests dieselbe Datei unter Node prüfen.
// Schnittstelle und Fehlercodes: README.md in diesem Ordner.

import { checkInput, type Failure, type Input, MAX_IMAGE_BYTES, type Outcome } from "./identify.ts";

export type Allowance = "ok" | "limit_user" | "limit_total";

export type Deps = {
  /** Kennung des Nutzers zum Token, geprüft bei Supabase. null: ungültig oder abgelaufen */
  userId: (token: string) => Promise<string | null>;
  /** Gehört der Haushalt zu den eigenen? */
  isMember: (token: string, household: string) => Promise<boolean>;
  /** Prüft die Mengengrenze und zählt die Bestimmung. Wirft, wenn das nicht geht */
  useAllowance: (user: string) => Promise<Allowance>;
  /** null, solange kein API-Schlüssel hinterlegt ist */
  identify: ((input: Input) => Promise<Outcome>) | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** base64 braucht ein Drittel mehr, dazu etwas Platz für das JSON */
const MAX_BODY = Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 1024;

const FAILURE_STATUS: Record<Failure, number> = {
  refused: 422,
  schema_failed: 502,
  truncated: 502,
  invalid_result: 502,
  overloaded: 503,
  timeout: 504,
  unavailable: 503,
};

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const fail = (error: string, status: number) => json({ error }, status);

/** Nur Ort und Art des Fehlers. Texte können Eingaben oder Antworten enthalten und bleiben draußen */
function log(where: string, e: unknown) {
  const code = (e as { code?: unknown } | null)?.code;
  console.error(`plants-identify ${where}: ${e instanceof Error ? e.name : typeof e}${typeof code === "string" ? ` ${code}` : ""}`);
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return fail("method_not_allowed", 405);
  const token = /^Bearer (\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return fail("unauthorized", 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return fail("too_large", 413);

  let user: string | null;
  try {
    // Vor dem Lesen: Ohne Konto wird kein Foto angenommen
    user = await deps.userId(token);
  } catch (e) {
    log("auth", e);
    return fail("server_error", 500);
  }

  if (!user) return fail("unauthorized", 401);

  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) return fail("too_large", 413);
    body = JSON.parse(text);
  } catch {
    return fail("bad_request", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return fail("bad_request", 400);
  const { household, ...rest } = body as Record<string, unknown>;
  if (typeof household !== "string" || !UUID.test(household)) return fail("bad_request", 400);
  const checked = checkInput(rest);
  if ("error" in checked) {
    return fail(checked.error, { bad_request: 400, unsupported_image: 415, too_large: 413 }[checked.error]);
  }

  try {
    if (!(await deps.isMember(token, household))) return fail("forbidden", 403);
  } catch (e) {
    log("household", e);
    return fail("server_error", 500);
  }
  // Vor dem Zählen, sonst kostet ein fehlender Schlüssel Versuche
  if (!deps.identify) return fail("not_configured", 503);

  let allowance: Allowance;
  try {
    allowance = await deps.useAllowance(user);
  } catch (e) {
    log("allowance", e);
    return fail("limit_unavailable", 503);
  }
  if (allowance === "limit_user" || allowance === "limit_total") return fail(allowance, 429);
  if (allowance !== "ok") return fail("limit_unavailable", 503);

  try {
    const outcome = await deps.identify(checked.input);
    if (outcome.ok) return json(outcome.result, 200);
    console.error(`plants-identify ${outcome.code}: ${outcome.detail}`);
    return fail(outcome.code, FAILURE_STATUS[outcome.code]);
  } catch (e) {
    log("identify", e);
    return fail("server_error", 500);
  }
}
