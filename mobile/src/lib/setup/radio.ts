/**
 * Verbindung zu Sparrow und Panel, nach docs/SPARROW-EINRICHTUNG.md und docs/PANEL-EINRICHTUNG.md. Beide sprechen
 * dasselbe Protokoll, nur hans-info hat andere Felder. Zwei Umsetzungen:
 * bluetooth.ts (echt) und lib/probe.ts (nachgestellt).
 */
export type RadioState = "on" | "off" | "denied";
export type Net = { ssid: string; signal: number; sec: "open" | "wpa" | "unsupported" };

const STATUS = ["waiting", "connecting", "wrong_password", "network_not_found", "wifi_failed", "checking", "online", "no_internet", "server_unreachable"] as const;
/** unknown: Das Gerät meldet etwas, das diese App noch nicht kennt. */
export type LinkStatus = (typeof STATUS)[number] | "unknown";
export type SparrowStatus = LinkStatus;
/** Was der Sparrow über sich sagt. id ist zugleich seine Geräte-ID in der Datenbank. */
export type SparrowInfo = { id: string; name: string; secretHash: string };
/** paired: gehörte bei der letzten Antwort des Servers zu einem Haushalt, kann also inzwischen entfernt sein. */
export type PanelInfo = { name: string; paired: boolean };

export class RadioError extends Error {
  /** not_found: keiner in der Nähe · lost: Verbindung weg · update: das Gerät ist neuer als die App */
  constructor(public kind: "not_found" | "lost" | "update") {
    super(kind);
  }
}

export interface Link<I> {
  info(): Promise<I>;
  scan(): Promise<Net[]>;
  /** Übergibt die WLAN-Daten, wie es ausgeht sagt status(). false: Es nimmt gerade keine an. */
  join(net: Net, password: string): Promise<boolean>;
  status(): Promise<LinkStatus>;
  /** done: Es legt los · again: Neustart zurück in die Einrichtung. Danach ist die Verbindung weg. */
  end(how: "done" | "again"): Promise<void>;
  close(): void;
}

/** Wirft RadioError. */
export interface Radio<I> {
  state(): Promise<RadioState>;
  /** Namen aller Geräte dieser Art in der Nähe, deren Einrichtung offen ist. */
  search(): Promise<string[]>;
  connect(name: string): Promise<Link<I>>;
}
export type SparrowLink = Link<SparrowInfo>;
export type SparrowRadio = Radio<SparrowInfo>;
export type PanelRadio = Radio<PanelInfo>;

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

export function parsePanelInfo(text: string): PanelInfo {
  const o = json(text);
  if (typeof o.v === "number" && o.v > 1) throw new RadioError("update");
  if (o.kind !== "panel" || typeof o.name !== "string" || typeof o.paired !== "boolean") throw new RadioError("lost");
  return { name: o.name, paired: o.paired };
}

/** Unbekanntes bleibt unbekannt, sonst hielte die App es für ein Problem mit dem WLAN. */
export function parseStatus(text: string): LinkStatus {
  const { state } = json(text);
  return STATUS.find((s) => s === state) ?? "unknown";
}
