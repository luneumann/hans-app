/**
 * WLAN-Daten an den Sparrow, als Nachrichten von Espressifs Endpunkt prov-config (wifi_config.proto).
 *
 * Warum nicht provision() der Bibliothek: Es fragt danach selbst immer weiter nach dem Stand. Ver- und
 * entschlüsselt wird aber mit einem gemeinsamen Zähler, also darf immer nur eine Anfrage unterwegs sein.
 * Käme hans-status dazwischen, verstünden sich Handy und Sparrow nicht mehr.
 *
 * Das passt zur Entscheidung „Anfragen strikt nacheinander, hans-status erst nach dem Ende von provision(),
 * mit Zeitgrenze“: Hier endet die Übergabe mit der Antwort auf apply, und HANDOVER_MS in bluetooth.ts ist die
 * Zeitgrenze. provision() selbst wäre heikler: Läuft seine Zeit ab, fragt es intern weiter, und das nächste
 * hans-status käme ihm doch in die Quere.
 */
const field = (no: number, bytes: number[] | Uint8Array) => [(no << 3) | 2, bytes.length, ...bytes];

export function setConfig(ssid: string, password: string): Uint8Array {
  const utf8 = new TextEncoder();
  const body = field(1, utf8.encode(ssid));
  if (password) body.push(...field(2, utf8.encode(password)));
  return Uint8Array.from([0x08, 2, ...field(12, body)]);
}

export const applyConfig = () => Uint8Array.from([0x08, 4, ...field(14, [])]);

/** Antwort auf set (Feld 13) oder apply (Feld 15): Status 0 heißt angenommen und wird nicht mitgeschickt. */
export function accepted(reply: Uint8Array, kind: "set" | "apply"): boolean {
  const [msg, no] = kind === "set" ? [3, 13] : [5, 15];
  if (reply[0] !== 0x08 || reply[1] !== msg || reply[2] !== ((no << 3) | 2)) return false;
  return reply[3] === 0 || (reply[3] === 2 && reply[4] === 0x08 && reply[5] === 0);
}
