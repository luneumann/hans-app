/**
 * Verbindung zum Sparrow. Heute gibt es nur den nachgestellten (lib/probe.ts). Das echte Bluetooth
 * wird mit der Firmware abgestimmt und ersetzt dann nur diese Schnittstelle.
 */
export type RadioState = "on" | "off" | "denied";
export type Net = { ssid: string; signal: number; sec: "open" | "wpa" | "unsupported" };
export type JoinPhase = "connecting" | "ip" | "internet";
export type JoinReason = "password" | "not_found" | "dhcp" | "no_internet" | "timeout" | "other";
export type JoinResult = { ok: true } | { ok: false; reason: JoinReason };

export class RadioError extends Error {
  /** not_found: keiner in der Nähe · code: einer da, aber mit anderem Code · lost: Verbindung weg */
  constructor(public kind: "not_found" | "code" | "lost") {
    super(kind);
  }
}

export interface SparrowLink {
  scan(): Promise<Net[]>;
  join(net: Net, password: string, onPhase: (p: JoinPhase) => void): Promise<JoinResult>;
  close(): void;
}

export interface SparrowRadio {
  state(): Promise<RadioState>;
  /** Sucht den Sparrow mit diesem Code und meldet sich an. Wirft RadioError. */
  find(code: string): Promise<SparrowLink>;
}
