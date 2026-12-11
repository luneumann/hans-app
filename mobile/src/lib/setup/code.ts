/** Kopplungscode: 10 Zeichen ohne 0, O, 1 und I, wie hans.new_pair_code in der Datenbank. */
export const CODE_LENGTH = 10;
const CODE = /^[A-HJ-NP-Z2-9]{10}$/;

/** Code aus dem QR-Code (hans://pair?code=…) oder eingetippt, auch mit Leerzeichen und Strichen. */
export function parsePairCode(raw: string | string[] | null | undefined): string | null {
  const s = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  const link = s.match(/^hans:\/\/\/?pair\/?\?(?:.*&)?code=([^&#]+)/i);
  if (!link && s.includes("://")) return null; // fremder QR-Code
  const c = (link ? link[1] : s).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return CODE.test(c) ? c : null;
}

/** Schreibt sich beim Tippen mit: Großbuchstaben, Gruppen zu fünf. */
export function typedCode(s: string): string {
  const c = s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);
  return c.length > 5 ? `${c.slice(0, 5)} ${c.slice(5)}` : c;
}
