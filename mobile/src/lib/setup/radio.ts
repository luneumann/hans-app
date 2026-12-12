/**
 * Verbindung zum Sparrow, nach docs/SPARROW-EINRICHTUNG.md. Zwei Umsetzungen:
 * bluetooth.ts (echt) und lib/probe.ts (nachgestellt).
 */
export type RadioState = "on" | "off" | "denied";
export type Net = { ssid: string; signal: number; sec: "open" | "wpa" | "unsupported" };

const STATUS = ["waiting", "connecting", "wrong_password", "network_not_found", "wifi_failed", "checking", "online", "no_internet", "server_unreachable"] as const;
export type SparrowStatus = (typeof STATUS)[number];
/** Was der Sparrow über sich sagt. id ist zugleich seine Geräte-ID in der Datenbank. */
export type SparrowInfo = { id: string; name: string; secretHash: string };

export class RadioError extends Error {
  /** not_found: keiner in der Nähe · lost: Verbindung weg · update: der Sparrow ist neuer als die App */
  constructor(public kind: "not_found" | "lost" | "update") {
    super(kind);
  }
}

export interface SparrowLink {
  info(): Promise<SparrowInfo>;
  scan(): Promise<Net[]>;
  /** Übergibt die WLAN-Daten, wie es ausgeht sagt status(). false: Er nimmt gerade keine an. */
  join(net: Net, password: string): Promise<boolean>;
  status(): Promise<SparrowStatus>;
  /** done: Er misst ab jetzt · again: Neustart zurück in die Einrichtung. Danach ist die Verbindung weg. */
  end(how: "done" | "again"): Promise<void>;
  close(): void;
}

/** Wirft RadioError. */
export interface SparrowRadio {
  state(): Promise<RadioState>;
  /** Namen aller Sparrows in der Nähe, deren Einrichtung offen ist. */
  search(): Promise<string[]>;
  connect(name: string): Promise<SparrowLink>;
}

function json(text: string): Record<string, unknown> {
  try {
    const o = JSON.parse(text);
    if (o && typeof o === "object") return o;
  } catch {}
  throw new RadioError("lost");
}

export function parseInfo(text: string): SparrowInfo {
  const o = json(text);
  if (typeof o.v === "number" && o.v > 1) throw new RadioError("update");
  const { id, name, secret_sha256 } = o;
  if (typeof id !== "string" || typeof name !== "string" || typeof secret_sha256 !== "string") throw new RadioError("lost");
  return { id, name, secretHash: secret_sha256 };
}

/** Unbekanntes zählt als Warten. */
export function parseStatus(text: string): SparrowStatus {
  const { state } = json(text);
  return STATUS.find((s) => s === state) ?? "waiting";
}
