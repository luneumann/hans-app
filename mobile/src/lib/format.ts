import type { Battery, Metric } from "./readings";

export const METRIC_NAME: Record<Metric, string> = { temperature: "Temperatur", humidity: "Feuchte", pressure: "Luftdruck" };
const UNIT: Record<Metric, string> = { temperature: "°", humidity: " %", pressure: " hPa" };
const DIGITS: Record<Metric, number> = { temperature: 1, humidity: 0, pressure: 0 };

export function num(v: number, digits: number): string {
  const s = v.toFixed(digits);
  return (/^-0(\.0+)?$/.test(s) ? s.slice(1) : s).replace(".", ",").replace("-", "−");
}

/** „21,4°“, „48 %“, „1013 hPa“; ohne Wert ein Strich. */
export function value(v: number | null | undefined, m: Metric): string {
  return v === null || v === undefined ? "–" : num(v, DIGITS[m]) + UNIT[m];
}

/** Dasselbe zum Vorlesen. */
export function spoken(v: number | null | undefined, m: Metric): string {
  if (v === null || v === undefined) return "kein Wert";
  return `${num(v, DIGITS[m]).replace("−", "minus ")} ${{ temperature: "Grad", humidity: "Prozent", pressure: "Hektopascal" }[m]}`;
}

/** „14:05“ in der Zeitzone des Handys, bei 7 Tagen „Mi, 14 Uhr“. */
export function pointTime(t: number, range: "24h" | "7d"): string {
  const d = new Date(t);
  const hh = String(d.getHours()).padStart(2, "0");
  if (range === "24h") return `${hh}:${String(d.getMinutes()).padStart(2, "0")} Uhr`;
  return `${["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][d.getDay()]}, ${d.getHours()} Uhr`;
}

/** „Di, 14:05 Uhr“ für den Ablauf einer Einladung. */
export function shortDate(iso: string): string {
  const t = Date.parse(iso);
  return `${["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][new Date(t).getDay()]}, ${pointTime(t, "24h")}`;
}

/** „94 % · 4,09 V“; fehlt ein Wert, nur der andere. Ohne Akku null. */
export function batteryText(b: Battery | null | undefined): string | null {
  const parts = [b?.pct != null && `${Math.round(b.pct)} %`, b?.volt != null && `${num(b.volt, 2)} V`].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}
