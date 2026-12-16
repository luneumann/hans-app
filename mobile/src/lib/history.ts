import { PANEL_STALE_MS, type Measurement, type Metric, type Room } from "./readings";

export type Range = "24h" | "7d";
export const RANGE_MS: Record<Range, number> = { "24h": 24 * 3600_000, "7d": 7 * 24 * 3600_000 };
export type Point = { t: number; v: number };

/**
 * Lädt alle Zeilen ab `since`, aufsteigend. Die API kürzt lange Antworten ohne Hinweis, und wo sie
 * kürzt, steht nur in ihren Einstellungen. Deshalb: ab dem letzten Zeitpunkt weiterfragen, bis
 * nichts mehr kommt. Lieber ein Fehler als ein unvollständiger Verlauf.
 */
export async function loadAll<T extends { measured_at: string }>(
  page: (after: string, inclusive: boolean) => Promise<T[]>,
  since: string,
  maxPages = 40,
): Promise<T[]> {
  const all: T[] = [];
  let after = since;
  for (let i = 0; i < maxPages; i++) {
    const rows = await page(after, i === 0);
    if (!rows.length) return all;
    all.push(...rows);
    const last = rows[rows.length - 1].measured_at;
    if (last === after && i > 0) throw new Error("Verlauf lässt sich nicht weiterblättern");
    after = last;
  }
  throw new Error("Verlauf ist zu lang");
}

export function pointsOf(rows: Measurement[], metric: Metric): Point[] {
  return rows.flatMap((r) => {
    const v = r[metric];
    return v === null ? [] : [{ t: Date.parse(r.measured_at), v }];
  });
}

/** Stundenmittel, gesetzt auf die Mitte der Stunde. */
export function hourly(points: Point[]): Point[] {
  const buckets = new Map<number, { sum: number; n: number }>();
  for (const p of points) {
    const h = Math.floor(p.t / 3600_000);
    const b = buckets.get(h) ?? { sum: 0, n: 0 };
    b.sum += p.v;
    b.n += 1;
    buckets.set(h, b);
  }
  return [...buckets].sort((a, b) => a[0] - b[0]).map(([h, b]) => ({ t: h * 3600_000 + 1800_000, v: b.sum / b.n }));
}

/** Teilt bei Messlücken, damit das Diagramm nichts erfindet. */
export function segments(points: Point[], maxGap: number): Point[][] {
  const out: Point[][] = [];
  for (const p of points) {
    const seg = out[out.length - 1];
    if (seg && p.t - seg[seg.length - 1].t <= maxGap) seg.push(p);
    else out.push([p]);
  }
  return out;
}

/** Ein Panel misst nachts nur stündlich, das ist noch keine Lücke. */
export function series(rows: Measurement[], metric: Metric, range: Range, kind: Room["kind"] = "sparrow"): { points: Point[]; maxGap: number } {
  const raw = pointsOf(rows, metric);
  return range === "24h" ? { points: raw, maxGap: kind === "display" ? PANEL_STALE_MS : 30 * 60_000 } : { points: hourly(raw), maxGap: 2.5 * 3600_000 };
}

const MIN_SPAN: Record<Metric, number> = { temperature: 4, humidity: 12, pressure: 8 };

/** Ruhige Achse: Mindestspanne und glatte Schritte. */
export function yScale(values: number[], metric: Metric): { lo: number; hi: number; ticks: number[] } {
  let lo = Math.min(...values), hi = Math.max(...values);
  const pad = Math.max((MIN_SPAN[metric] - (hi - lo)) / 2, (hi - lo) * 0.1);
  lo -= pad;
  hi += pad;
  const raw = (hi - lo) / 3;
  const step = [1, 2, 5, 10, 20, 50].find((s) => s >= raw) ?? 100;
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  if (metric === "humidity") {
    lo = Math.max(0, lo);
    hi = Math.min(100, hi);
  }
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(v);
  return { lo, hi, ticks };
}

const WEEKDAY = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

/** Striche der Zeitachse in der Zeitzone des Handys: alle 6 Stunden oder jede Mitternacht. */
export function xTicks(from: number, to: number, range: Range): { t: number; text: string }[] {
  const out: { t: number; text: string }[] = [];
  const d = new Date(from);
  d.setMinutes(0, 0, 0);
  d.setHours(range === "24h" ? Math.floor(d.getHours() / 6) * 6 : 0);
  while (d.getTime() <= to) {
    if (d.getTime() >= from) {
      out.push({ t: d.getTime(), text: range === "24h" ? String(d.getHours()).padStart(2, "0") : WEEKDAY[d.getDay()] });
    }
    // über die Uhrzeit weiterzählen, dann stimmt es auch am Tag der Zeitumstellung
    if (range === "24h") d.setHours(d.getHours() + 6);
    else d.setDate(d.getDate() + 1);
  }
  return out;
}

export function nearest(points: Point[], t: number): Point | null {
  let best: Point | null = null;
  for (const p of points) if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
  return best;
}
