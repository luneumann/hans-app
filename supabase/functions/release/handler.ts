// Ohne Deno-Abhängigkeiten, damit die Tests dieselbe Datei unter Node prüfen.
// Format und Ablauf: docs/UPDATES.md, Abschnitte „Angebot“ und „Releases und Kanäle“.

/**
 * Je Gerätetyp: erste Zeile des signierten Textes, Größe eines App-Slots (partitions.csv der
 * jeweiligen Firmware) und Ordner im Bucket. Die Namen sind die aus hans.firmware_releases.kind.
 */
export const KINDS = {
  sparrow: { firstLine: "hans-sparrow-fw", maxSize: 0x1e0000, folder: "sparrow" },
  display: { firstLine: "hans-panel-fw", maxSize: 0x400000, folder: "panel" },
} as const;
export type Kind = keyof typeof KINDS;
const isKind = (k: unknown): k is Kind => typeof k === "string" && Object.hasOwn(KINDS, k);
const BIGGEST = Math.max(...Object.values(KINDS).map((k) => k.maxSize));

const VERSION = /^[0-9]{1,9}(\.[0-9]{1,9}){0,3}$/;
const HW = /^[A-Za-z0-9._-]{1,20}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const SIG = /^[A-Za-z0-9+/]{40,200}={0,2}$/;

export type Release = { kind: Kind; version: string; hw: string; size: number; sha256: string; sig: string; path: string };
export type Store = {
  /** Gibt es dieses Release (gleicher Gerätetyp, gleiche Revision, numerisch gleiche Version) schon? */
  exists(kind: Kind, hw: string, version: string): Promise<boolean>;
  upload(path: string, image: Uint8Array): Promise<void>;
  remove(path: string): Promise<void>;
  /** Neue Zeile, freigegeben nur für den Kanal „luki“ */
  insert(release: Release): Promise<void>;
  /** Freigabe für „stable“ */
  promote(kind: Kind, hw: string, version: string): Promise<"ok" | "missing" | "already">;
};
export type Config = {
  /** sha256 (hex) des Release-Tokens. Fehlt er, nimmt die Funktion nichts an. */
  tokenSha256?: string;
  /** Die zwei zentralen öffentlichen Schlüssel (Haupt- und Ersatzschlüssel) */
  keys: CryptoKey[];
};

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const hex = (b: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return hex(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}

function equalConstantTime(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function fromBase64(s: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Die Zeilen, über die signiert wird: Zeilenende \n, kein \n am Schluss */
export function signedText(r: { version: string; hw: string; size: number; sha256: string }, first: string) {
  return [first, r.version, r.hw, String(r.size), r.sha256].join("\n");
}

/** ECDSA-Signatur von DER (wie im Angebot) in r‖s (wie WebCrypto sie will). Ungültig: null */
export function derToRaw(der: Uint8Array): Uint8Array | null {
  if (der.length < 8 || der[0] !== 0x30 || der[1] !== der.length - 2) return null;
  const out = new Uint8Array(64);
  let at = 2;
  for (let part = 0; part < 2; part++) {
    if (der[at] !== 0x02) return null;
    const len = der[at + 1];
    if (len < 1 || len > 33 || at + 2 + len > der.length) return null;
    let int = der.subarray(at + 2, at + 2 + len);
    while (int.length > 32 && int[0] === 0) int = int.subarray(1);
    if (int.length > 32) return null;
    out.set(int, part * 32 + 32 - int.length);
    at += 2 + len;
  }
  return at === der.length ? out : null;
}

/** Öffentlicher Schlüssel P-256: PEM, Base64 von SPKI-DER oder Base64 des rohen Punkts (65 Byte) */
export async function importPublicKey(text: string | undefined): Promise<CryptoKey | null> {
  if (!text?.trim()) return null;
  const bytes = fromBase64(text.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, ""));
  if (!bytes) return null;
  const alg = { name: "ECDSA", namedCurve: "P-256" };
  try {
    const raw = bytes.length === 65 && bytes[0] === 4;
    return await crypto.subtle.importKey(raw ? "raw" : "spki", bytes as BufferSource, alg, false, ["verify"]);
  } catch {
    return null;
  }
}

export async function verifySignature(keys: CryptoKey[], text: string, sigBase64: string): Promise<boolean> {
  const der = fromBase64(sigBase64);
  const raw = der && derToRaw(der);
  if (!raw) return false;
  const data = new TextEncoder().encode(text);
  for (const key of keys) {
    const ok = await crypto.subtle
      .verify({ name: "ECDSA", hash: "SHA-256" }, key, raw as BufferSource, data)
      .catch(() => false);
    if (ok) return true;
  }
  return false;
}

/**
 * Version aus esp_app_desc_t eines ESP32-Images (nach 24 Byte Image- und 8 Byte Segmentkopf),
 * oder null, wenn es keins ist. Das Gerät vergleicht sie vor dem Umschalten ebenso.
 */
export function appVersion(image: Uint8Array): string | null {
  if (image.length < 80 || image[0] !== 0xe9) return null;
  const v = new DataView(image.buffer, image.byteOffset, image.byteLength);
  if (v.getUint32(32, true) !== 0xabcd5432) return null;
  const field = image.subarray(48, 80);
  const end = field.indexOf(0);
  return new TextDecoder().decode(end < 0 ? field : field.subarray(0, end));
}

export function releasePath(kind: Kind, hw: string, version: string) {
  return `${KINDS[kind].folder}/${hw}/${version}.bin`;
}

/** Prüft den Token aus x-release-token gegen den Hash. Antwort bei Fehler, sonst null. */
async function guard(req: Request, cfg: Config): Promise<Response | null> {
  const expected = cfg.tokenSha256?.trim().toLowerCase() ?? "";
  if (!SHA256.test(expected)) return json({ error: "not_configured" }, 503);
  const token = req.headers.get("x-release-token") ?? "";
  if (token.length < 32 || token.length > 200 || !equalConstantTime(await sha256Hex(token), expected)) {
    return json({ error: "unauthorized" }, 401);
  }
  return null;
}

export async function handle(req: Request, cfg: Config, store: Store): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const denied = await guard(req, cfg);
  if (denied) return denied;
  if (Number(req.headers.get("content-length") ?? 0) > BIGGEST + 64 * 1024) return json({ error: "too_large" }, 413);
  try {
    return new URL(req.url).pathname.replace(/\/+$/, "").endsWith("/stable")
      ? await promote(req, store)
      : await create(req, cfg, store);
  } catch (e) {
    console.error(e);
    return json({ error: "server_error" }, 500);
  }
}

/** multipart/form-data: image (Datei), version, hw, size, sha256, sig, kind (fehlt beim Sparrow) */
async function create(req: Request, cfg: Config, store: Store): Promise<Response> {
  if (cfg.keys.length === 0) return json({ error: "not_configured" }, 503);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const field = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  const image = form.get("image");
  const version = field("version"), hw = field("hw"), sha256 = field("sha256").toLowerCase(), sig = field("sig");
  const size = Number(field("size"));
  const kind = form.has("kind") ? field("kind") : "sparrow";
  if (!isKind(kind) || !image || typeof image === "string" || !VERSION.test(version) || !HW.test(hw) || !SHA256.test(sha256)
      || !SIG.test(sig) || !Number.isInteger(size) || size < 1) {
    return json({ error: "bad_request" }, 400);
  }
  if (size > KINDS[kind].maxSize) return json({ error: "too_large" }, 413);

  const bytes = new Uint8Array(await image.arrayBuffer());
  if (bytes.length !== size) return json({ error: "size_mismatch" }, 422);
  if ((await sha256Hex(bytes)) !== sha256) return json({ error: "sha256_mismatch" }, 422);
  if (appVersion(bytes) !== version) return json({ error: "version_mismatch" }, 422);
  if (!(await verifySignature(cfg.keys, signedText({ version, hw, size, sha256 }, KINDS[kind].firstLine), sig))) {
    return json({ error: "bad_signature" }, 422);
  }
  if (await store.exists(kind, hw, version)) return json({ error: "exists" }, 409);

  const path = releasePath(kind, hw, version);
  await store.upload(path, bytes);
  try {
    await store.insert({ kind, version, hw, size, sha256, sig, path });
  } catch (e) {
    await store.remove(path).catch(() => {});
    throw e;
  }
  return json({ ok: true, version, hw, channel: "luki" }, 201);
}

/** JSON {version, hw, kind?}: gibt ein vorhandenes Release für „stable“ frei */
async function promote(req: Request, store: Store): Promise<Response> {
  let body: { version?: unknown; hw?: unknown; kind?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const { version, hw, kind = "sparrow" } = body ?? {};
  if (!isKind(kind) || typeof version !== "string" || typeof hw !== "string" || !VERSION.test(version) || !HW.test(hw)) {
    return json({ error: "bad_request" }, 400);
  }
  const res = await store.promote(kind, hw, version);
  if (res === "missing") return json({ error: "not_found" }, 404);
  return json({ ok: true, version, hw, channel: "stable", already: res === "already" }, 200);
}
