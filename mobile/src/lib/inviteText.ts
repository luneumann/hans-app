export const NAME_MAX = 40;
const LINK = "hans://invite?token=";

/** Nachricht fürs Teilen. Viele Messenger machen den Link nicht antippbar, dann wird sie ganz eingefügt. */
export function inviteMessage(household: string, token: string): string {
  return [
    `Du bist eingeladen, bei Hans die Werte von „${household}“ zu sehen.`,
    `Öffne diesen Link auf deinem iPhone mit Hans:\n${LINK}${token}`,
    "Lässt er sich nicht antippen? Kopier diese ganze Nachricht und füg sie in Hans unter „Einladung annehmen“ ein.",
    "Der Link gilt 48 Stunden und nur für eine Person.",
  ].join("\n\n");
}

/** Geheimnis aus Link, ganzer Nachricht oder nacktem Code. */
export function parseInvite(raw: string | string[] | null | undefined): string | null {
  const s = Array.isArray(raw) ? raw[0] : raw;
  const m = (s ?? "").match(/(?<![0-9a-z])[0-9a-f]{40}(?![0-9a-z])/i);
  return m ? m[0].toLowerCase() : null;
}

/** Wie hans.clean_name in der Datenbank. */
export function cleanName(s: string): string | null {
  const n = s.trim().replace(/\s+/g, " ");
  return n.length >= 1 && [...n].length <= NAME_MAX ? n : null;
}

export type RedeemStatus = "ok" | "member" | "used" | "revoked" | "expired" | "unknown" | "limited";

export function redeemText(status: RedeemStatus, minutes = 15): string {
  switch (status) {
    case "used": return "Diese Einladung wurde schon benutzt. Lass dir einfach eine neue schicken.";
    case "expired": return "Diese Einladung ist abgelaufen. Lass dir einfach eine neue schicken.";
    case "revoked": return "Diese Einladung wurde zurückgezogen.";
    case "unknown": return "Diese Einladung kennt Hans nicht. Ist die Nachricht vollständig?";
    case "limited": return `Zu viele Versuche. Probier es in ${minutes === 1 ? "1 Minute" : `${minutes} Minuten`} wieder.`;
    default: return "";
  }
}
