/** Fehler mit einem Satz, den man zeigen kann. */
export class ApiError extends Error {
  constructor(public kind: "offline" | "forbidden" | "setup" | "input" | "photo" | "other", message: string) {
    super(message);
  }
}

export const SIGNUP_OFF_TEXT = "Mit dieser Adresse gibt es noch kein Konto, und neue Konten sind gerade ausgeschaltet. Frag Luki.";
export const OFFLINE_TEXT = "Keine Verbindung. Bist du online?";

type Raw = { code?: string | null; message?: string | null; status?: number };

/** Übersetzt Fehler von Supabase (Daten und Funktionen). */
export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const { code, message } = (e ?? {}) as Raw;
  const text = message ?? "";
  if (/network request failed|failed to fetch|fetch failed|abort|timed? ?out|load failed/i.test(text)) return new ApiError("offline", OFFLINE_TEXT);
  if (code === "PGRST106" || code === "PGRST202" || code === "PGRST205" || /permission denied/i.test(text)) {
    return new ApiError("setup", "Hans kommt nicht an die Daten. Die Datenbank ist für die App noch nicht freigegeben.");
  }
  if (code === "42501") return new ApiError("forbidden", "Das darf nur, wem der Haushalt gehört.");
  // 22023 wirft nur die Datenbank von Hans selbst, mit deutschem Text
  if (code === "22023" && text) return new ApiError("input", text);
  return new ApiError("other", "Das hat nicht geklappt. Versuch es gleich noch einmal.");
}

export function errorText(e: unknown): string {
  return toApiError(e).message;
}

/** Fehler beim Anmelden. */
export function authErrorText(e: unknown, step: "send" | "verify" | "password"): string {
  const { code, message, status } = (e ?? {}) as Raw;
  const text = message ?? "";
  if (status === 429 || /rate_limit/.test(code ?? "")) return "Gerade waren es zu viele Versuche. Probier es etwas später noch einmal.";
  if (code === "otp_disabled" || code === "signup_disabled" || /signups not allowed/i.test(text)) {
    return SIGNUP_OFF_TEXT;
  }
  if (toApiError(e).kind === "offline" || status === 0) return OFFLINE_TEXT;
  if (step === "password") return code === "invalid_credentials" ? "Das Passwort stimmt nicht." : "Das hat nicht geklappt. Versuch es gleich noch einmal.";
  if (step === "verify") return "Der Code stimmt nicht oder ist abgelaufen.";
  if (code === "validation_failed" || code === "email_address_invalid" || code === "email_address_not_authorized") return "Diese E-Mail-Adresse stimmt nicht.";
  return "Der Code ließ sich nicht verschicken. Versuch es später noch einmal.";
}

/** Geheime Schlüssel gehören nie in die App. */
export function isSecretKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  try {
    return JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "service_role";
  } catch {
    return false;
  }
}
