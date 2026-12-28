// Ohne Deno-Abhängigkeiten, damit die Tests dieselbe Datei unter Node prüfen.
// Ablauf, Einrichtung und Fehlercodes: README.md in diesem Ordner.

import { type Message, type Net, receipts, send } from "./push.ts";

/** Ein Haushalt, der jetzt erinnert wird. names: höchstens drei, count: alle fälligen */
export type Home = { household: string; names: string[]; count: number; again: boolean; tokens: string[] };

export type Deps = {
  /** hans.take_plant_reminders: vermerkt jeden Haushalt im selben Schritt als erinnert */
  take(): Promise<{ at: string; homes: Home[] }>;
  notePush(accepted: Record<string, string>, gone: string[], since: string): Promise<void>;
  openTickets(): Promise<string[]>;
  settleTickets(done: string[], gone: string[]): Promise<void>;
  /** Fotos ohne Pflanze, älter als 24 Stunden */
  orphans(max: number): Promise<string[]>;
  /** Löscht über die Storage-API, nur in hans-pflanzen. Antwort: wie viele weg sind */
  removePhotos(paths: string[]): Promise<number>;
  net: Net;
};
export type Config = {
  /** sha256 (hex) des Geheimnisses aus dem Vault. Fehlt er, nimmt die Funktion nichts an. */
  secretSha256?: string;
};

/** Obergrenze je Lauf. Ein voller Haushalt (300 Fotos, 600 Dateien) ist damit nach zwei Tagen weg */
export const MAX_FILES = 500;
const FILES_PER_CALL = 100;
/** Nach zwölf Stunden ist „heute gießen“ überholt */
const TTL_SECONDS = 12 * 3600;
/** So heißt der Kanal auf Android auch in mobile/src/lib/push/phone.ts. Ohne ihn zeigt Android nichts an. */
export const CHANNEL = "pflanzen";
/** Wie hans.is_plant_file, zweite Sicherung vor dem Löschen */
const PLANT_FILE = /^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\/){2}[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(_klein)?\.jpg$/;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function sha256Hex(text: string) {
  const sum = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(sum), (x) => x.toString(16).padStart(2, "0")).join("");
}
function equalConstantTime(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Nur Ort und Art des Fehlers. Texte der Datenbank können Namen oder Empfänger enthalten und bleiben draußen */
function log(where: string, e: unknown) {
  const code = (e as { code?: unknown } | null)?.code;
  console.error(`plants-cron ${where}: ${e instanceof Error ? e.name : typeof e}${typeof code === "string" ? ` ${code}` : ""}`);
}

/** „Fred“, „Fred und Olga“, „Fred, Olga und Efi“, „Fred, Olga und 3 weitere“. Wie listNames in der App */
export function listNames(names: string[], count: number): string {
  if (count > 3) return `${names.slice(0, 2).join(", ")} und ${count - 2} weitere`;
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} und ${names[names.length - 1]}`;
}

export function messagesFor(h: Home): Message[] {
  // Eine neue Erinnerung ersetzt die vom Vortag, statt sich darunter zu stapeln
  const id = `pflanzen-${h.household}`;
  return h.tokens.map((to) => ({
    to,
    title: h.again ? "Noch nicht gegossen" : "Heute gießen",
    body: listNames(h.names, h.count),
    sound: "default",
    priority: "high",
    ttl: TTL_SECONDS,
    channelId: CHANNEL,
    collapseId: id,
    tag: id,
    data: { open: "plants", household: h.household },
  }));
}

async function remind(deps: Deps) {
  const { at, homes } = await deps.take();
  const messages = homes.flatMap(messagesFor);
  if (!messages.length) return { homes: 0, sent: 0, gone: 0, errors: {} };
  const r = await send(messages, deps.net);
  // Wer in zwei Haushalten ist, steht zweimal in der Liste
  await deps.notePush(r.accepted, [...new Set(r.gone)], at);
  return { homes: homes.length, sent: Object.keys(r.accepted).length, gone: r.gone.length, errors: r.errors };
}

async function checkReceipts(deps: Deps) {
  const ids = await deps.openTickets();
  if (!ids.length) return { checked: 0, gone: 0, errors: {} };
  const r = await receipts(ids, deps.net);
  if (r.done.length) await deps.settleTickets(r.done, r.gone);
  return { checked: r.done.length, gone: r.gone.length, errors: r.errors };
}

/** Bricht beim ersten Fehler ab. Der nächste Tag fängt mit einer frischen Liste an. */
async function cleanUp(deps: Deps) {
  const found = await deps.orphans(MAX_FILES);
  if (!Array.isArray(found) || found.length > MAX_FILES || !found.every((p) => typeof p === "string" && PLANT_FILE.test(p))) {
    throw new Error("unexpected list");
  }
  let removed = 0;
  for (let i = 0; i < found.length; i += FILES_PER_CALL) removed += await deps.removePhotos(found.slice(i, i + FILES_PER_CALL));
  return { found: found.length, removed };
}

export async function handle(req: Request, cfg: Config, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const expected = cfg.secretSha256?.trim().toLowerCase() ?? "";
  if (!/^[0-9a-f]{64}$/.test(expected)) return json({ error: "not_configured" }, 503);
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32 || secret.length > 200 || !equalConstantTime(await sha256Hex(secret), expected)) {
    return json({ error: "unauthorized" }, 401);
  }
  const job = (await req.json().catch(() => null))?.job;
  const steps: Record<string, (d: Deps) => Promise<{ errors?: Record<string, number> }>> =
    job === "reminders" ? { reminders: remind, receipts: checkReceipts } : job === "photos" ? { photos: cleanUp } : {};
  if (!Object.keys(steps).length) return json({ error: "bad_request" }, 400);

  // Scheitert ein Schritt, läuft der andere trotzdem. Die Antwort steht sechs Stunden in net._http_response
  const result: Record<string, unknown> = {};
  let failed = false;
  for (const [name, step] of Object.entries(steps)) {
    try {
      const r = await step(deps);
      result[name] = r;
      if (r.errors && Object.keys(r.errors).length) console.error(`plants-cron ${name}: ${JSON.stringify(r.errors)}`);
    } catch (e) {
      log(name, e);
      result[name] = "failed";
      failed = true;
    }
  }
  return json(result, failed ? 500 : 200);
}
