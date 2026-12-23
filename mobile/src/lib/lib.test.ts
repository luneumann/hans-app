import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { chunkedStore } from "./chunkedStore";
import { comfortScore, comfortText, feelsLike, moodFor } from "./comfort";
import { authErrorText, isSecretKey, SIGNUP_OFF_TEXT, toApiError } from "./errors";
import { batteryText, num, spoken, value } from "./format";
import { hourly, loadAll, nearest, pointsOf, segments, series, xTicks, yScale } from "./history";
import { cleanName, inviteMessage, parseInvite, redeemText } from "./inviteText";
import { createProbe, PROBE_LOGIN, PROBE_TOKEN } from "./probe";
import { agoText, BATTERY_CRITICAL_PCT, BATTERY_LOW_PCT, batteryHint, batteryLevel, batteryOf, freshness, groupRooms, indoorSummary, mergeLatest, type Measurement, type Room } from "./readings";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const row = (min: number, t: number | null, h: number | null = null, p: number | null = null): Measurement =>
  ({ measured_at: ago(min), temperature: t, humidity: h, pressure: p });
const room = (name: string, min: number | null, t = 21, h = 45, outdoor = false): Room => ({
  id: name, kind: "sparrow", name, outdoor, pairedAt: ago(60 * 24 * 100),
  latest: min === null ? null : { at: ago(min), temperature: t, humidity: h, pressure: 1000 },
});

describe("Behaglichkeit", () => {
  it("rechnet wie das Web-Dashboard", () => {
    expect(comfortScore(21.5, 45)).toBe(100);
    expect(comfortScore(24.5, 55)).toBe(76);
    expect(comfortScore(0, 100)).toBe(0);
    expect(comfortScore(null, 45)).toBeNull();
    expect(feelsLike(20, 50)).toBe(20);
    expect(feelsLike(32, 70)!).toBeGreaterThan(38);
  });
  it("findet Worte, Grenzen zählen als angenehm", () => {
    expect(comfortText(20, 60)).toBe("angenehm");
    expect(comfortText(19.9, 60.1)).toBe("kühl und feucht");
    expect(comfortText(24.1, 29)).toBe("warm und trocken");
    expect(comfortText(22, null)).toBe("angenehm");
    expect(comfortText(null, 50)).toBeNull();
  });
  it("wählt das Gesicht", () => {
    expect([null, 34, 35, 64, 65, 84, 85].map(moodFor)).toEqual(["tired", "tired", "okay", "okay", "good", "good", "glowing"]);
  });
});

describe("Aktuelle Werte", () => {
  it("füllt Lücken der neuesten Zeile nur aus frischen Nachbarn", () => {
    expect(mergeLatest([row(1, null, 50), row(6, 21, 49, 1000)])).toEqual({ at: ago(1), temperature: 21, humidity: 50, pressure: 1000 });
    expect(mergeLatest([row(1, null, 50), row(60, 21)])!.temperature).toBeNull();
    expect(mergeLatest([row(1, null), row(3, 20)])!.at).toBe(ago(3));
    expect(mergeLatest([])).toBeNull();
  });
  it("behält 0 Grad", () => expect(mergeLatest([row(1, 0)])!.temperature).toBe(0));
  it("erkennt veraltet und still", () => {
    expect(freshness(room("a", 19), NOW)).toBe("fresh");
    expect(freshness(room("a", 20), NOW)).toBe("stale");
    expect(freshness(room("a", 24 * 60), NOW)).toBe("silent");
    expect(freshness(room("a", -5), NOW)).toBe("fresh"); // Uhr des Handys geht nach
    expect(freshness(room("a", null), NOW)).toBe("silent");
    expect(freshness({ ...room("a", null), pairedAt: ago(10) }, NOW)).toBe("waiting");
  });
  it("räumt den stillen Flur weg, lässt aber nie alles verschwinden", () => {
    const g = groupRooms([room("Wohnzimmer", 3), room("Flur", 200_000), room("Balkon", 3, 4, 80, true)], NOW);
    expect([g.indoor.length, g.outdoor.length, g.silent.map((r) => r.name)]).toEqual([1, 1, ["Flur"]]);
    const all = groupRooms([room("Flur", 200_000)], NOW);
    expect([all.indoor.length, all.silent.length]).toEqual([1, 0]);
  });
  it("lässt Hans nur nach frischen Werten drinnen urteilen", () => {
    const s = indoorSummary([room("a", 3), room("alt", 90, 5, 90), room("Balkon", 3, -5, 90, true)], NOW);
    expect(s).toEqual({ mood: "glowing", text: "Drinnen ist es angenehm." });
    expect(indoorSummary([room("alt", 90)], NOW)).toEqual({ mood: "tired", text: "Gerade kommt nichts an." });
    expect(indoorSummary([room("Balkon", 3, 7, 70, true)], NOW)).toEqual({ mood: "good", text: "Drinnen fehlt noch ein Sparrow." });
    expect(indoorSummary([room("alt", 90), room("Balkon", 3, 7, 70, true)], NOW).text).toBe("Gerade kommt nichts an.");
  });
  it("nennt das Alter", () => {
    expect([1, 25, 59, 60, 60 * 24, 60 * 24 * 3, 60 * 24 * 100].map((m) => agoText(ago(m), NOW)))
      .toEqual(["gerade eben", "vor 25 Min.", "vor 59 Min.", "vor 1 Std.", "vor 1 Tag", "vor 3 Tagen", "vor 3 Monaten"]);
  });
});

describe("Verlauf", () => {
  const server = (total: number, cap: number) => {
    const rows = Array.from({ length: total }, (_, i) => ({ measured_at: new Date(NOW + i * 1000).toISOString() }));
    return async (after: string, inclusive: boolean) =>
      rows.filter((r) => (inclusive ? r.measured_at >= after : r.measured_at > after)).slice(0, cap);
  };
  const since = new Date(NOW).toISOString();
  it("holt alles, auch wenn der Server kürzer antwortet als gefragt", async () => {
    for (const cap of [100, 1000]) {
      const all = await loadAll(server(2016, cap), since);
      expect(all.length).toBe(2016);
      expect(new Set(all.map((r) => r.measured_at)).size).toBe(2016);
    }
    expect(await loadAll(server(0, 100), since)).toEqual([]);
  });
  it("meldet lieber einen Fehler als einen halben Verlauf", async () => {
    await expect(loadAll(server(500, 100), since, 3)).rejects.toThrow();
  });
  it("teilt an Lücken und lässt leere Werte aus", () => {
    const pts = pointsOf([row(60, 1), row(55, 2), row(50, null), row(10, 3)], "temperature");
    expect(segments(pts, 30 * 60_000).map((s) => s.length)).toEqual([2, 1]);
  });
  it("mittelt je Stunde", () => {
    const h = 3600_000, t0 = Math.floor(NOW / h) * h;
    expect(hourly([{ t: t0, v: 10 }, { t: t0 + 60_000, v: 20 }, { t: t0 + h, v: 7 }])).toEqual([{ t: t0 + h / 2, v: 15 }, { t: t0 + 1.5 * h, v: 7 }]);
    expect(series([row(1, 1), row(2, 3)], "temperature", "24h").points.length).toBe(2);
  });
  it("wählt eine ruhige Achse, alle Werte passen hinein", () => {
    for (const vs of [[21, 21.1], [-8, 14], [3]]) {
      const y = yScale(vs, "temperature");
      expect(y.hi - y.lo).toBeGreaterThanOrEqual(4);
      expect(y.lo).toBeLessThanOrEqual(Math.min(...vs));
      expect(y.hi).toBeGreaterThanOrEqual(Math.max(...vs));
      expect(y.ticks.length).toBeLessThanOrEqual(6);
    }
    expect(yScale([98, 100], "humidity").hi).toBe(100);
  });
  it("setzt Uhrzeiten in der Zeitzone des Handys, auch bei Zeitumstellung", () => {
    const to = Date.parse("2026-12-10T12:00:00+01:00");
    expect(xTicks(to - 24 * 3600_000, to, "24h").map((x) => x.text)).toEqual(["12", "18", "00", "06", "12"]);
    // 25. Oktober 2026: 3 Uhr wird 2 Uhr
    const dst = Date.parse("2026-10-27T12:00:00+01:00");
    const ticks = xTicks(dst - 7 * 24 * 3600_000, dst, "7d");
    expect(ticks.length).toBe(7);
    expect(ticks.every((x) => new Date(x.t).getHours() === 0)).toBe(true);
    expect(ticks.map((x) => x.text)).toEqual(["Mi", "Do", "Fr", "Sa", "So", "Mo", "Di"]);
    const day = xTicks(Date.parse("2026-10-24T18:00:00+02:00"), Date.parse("2026-10-25T18:00:00+01:00"), "24h");
    expect(day.map((x) => x.text)).toEqual(["18", "00", "06", "12", "18"]);
  });
  it("findet den nächsten Punkt", () => expect(nearest([{ t: 0, v: 1 }, { t: 10, v: 2 }], 7)!.v).toBe(2));
});

describe("Zahlen", () => {
  it("schreibt deutsch, ohne minus null", () => {
    expect(value(21.44, "temperature")).toBe("21,4°");
    expect(value(0, "temperature")).toBe("0,0°");
    expect(value(null, "humidity")).toBe("–");
    expect(num(-0.04, 1)).toBe("0,0");
    expect(num(-4.2, 1)).toBe("−4,2");
    expect(spoken(-4.2, "temperature")).toBe("minus 4,2 Grad");
  });
});

describe("Akku", () => {
  it("schreibt Prozent und Volt deutsch", () => {
    expect(batteryText({ pct: 94, volt: 4.09 })).toBe("94 % · 4,09 V");
    expect(batteryText({ pct: 100, volt: 4.2 })).toBe("100 % · 4,20 V");
    expect(batteryText({ pct: 0, volt: 3.3 })).toBe("0 % · 3,30 V");
    expect(batteryText({ pct: 94, volt: 4.0900000953674316 })).toBe("94 % · 4,09 V"); // real aus der Datenbank
  });
  it("zeigt, was da ist, und ohne Akku nichts", () => {
    expect(batteryText({ pct: 94, volt: null })).toBe("94 %");
    expect(batteryText({ pct: null, volt: 3.71 })).toBe("3,71 V");
    expect(batteryText({ pct: null, volt: null })).toBeNull();
    expect(batteryText(null)).toBeNull();
    expect(batteryText(undefined)).toBeNull();
  });
  it("macht aus den Spalten einen Akku, am Netzteil keinen", () => {
    expect(batteryOf(94, 4.09)).toEqual({ pct: 94, volt: 4.09 });
    expect(batteryOf(0, null)).toEqual({ pct: 0, volt: null });
    expect(batteryOf(null, 3.9)).toEqual({ pct: null, volt: 3.9 });
    expect(batteryOf(null, null)).toBeNull();
    expect(batteryOf(undefined, undefined)).toBeNull();
  });
  it("liest beide Spalten aus der Datenbank", () => {
    const src = readFileSync(join(__dirname, "api.supabase.ts"), "utf8");
    expect(src).toMatch(/select\("id, kind, label, [^"]*battery_pct, battery_v"\)/);
    expect(src).toMatch(/battery: batteryOf\(d\.battery_pct, d\.battery_v\)/);
  });
  it("warnt ab 20 % in der Raumansicht und ab 10 % in der Übersicht", () => {
    expect([BATTERY_LOW_PCT, BATTERY_CRITICAL_PCT]).toEqual([20, 10]);
    const at = (pct: number | null) => ({ pct, volt: 3.7 });
    expect([21, 20, 11, 10, null].map((p) => batteryLevel(at(p)))).toEqual(["ok", "low", "low", "critical", null]);
    expect([21, 20, 11, 10, null].map((p) => batteryHint(at(p)))).toEqual([null, null, null, "Akku 10 %", null]);
    expect([batteryLevel(null), batteryHint(undefined), batteryHint(at(0))]).toEqual([null, null, "Akku 0 %"]);
  });
  it("in der Demo sind alle Fälle zu sehen", async () => {
    vi.useFakeTimers();
    try {
      const { demoApi } = await import("./api.demo");
      const job = demoApi.rooms("h1");
      await vi.advanceTimersByTimeAsync(2000);
      const levels = (await job).map((r) => batteryLevel(r.battery));
      expect(new Set(levels)).toEqual(new Set(["ok", "low", "critical", null]));
    } finally { vi.useRealTimers(); }
  });
  it("in der Probe hat ein Sparrow Akku und einer keinen", async () => {
    const { api } = createProbe(async () => {});
    await api.verifyCode("", PROBE_LOGIN);
    await api.redeemInvite(PROBE_TOKEN);
    const rooms = await api.rooms("alex");
    expect(rooms.map((r) => [r.name, batteryText(r.battery)])).toEqual([["Wohnzimmer", "71 % · 3,92 V"], ["Balkon", null]]);
  });
});

describe("Einladung", () => {
  const token = "ab".repeat(20);
  it("liest die eigene Nachricht wieder", () => {
    expect(parseInvite(inviteMessage("Zuhause", token))).toBe(token);
    expect(parseInvite(`  ${token.toUpperCase()} `)).toBe(token);
    expect(parseInvite(token + "a")).toBeNull();
    expect(parseInvite(undefined)).toBeNull();
  });
  it("prüft Namen wie die Datenbank", () => {
    expect(cleanName("  Anna   Lena ")).toBe("Anna Lena");
    expect(cleanName("   ")).toBeNull();
    expect(cleanName("x".repeat(41))).toBeNull();
  });
  it("erklärt jeden Ausgang", () => {
    for (const s of ["used", "expired", "revoked", "unknown", "limited"] as const) expect(redeemText(s)).not.toBe("");
    expect(redeemText("limited", 1)).toContain("1 Minute wieder");
  });
});

describe("Sitzungsspeicher", () => {
  const make = () => {
    const m = new Map<string, string>();
    const kv = {
      fail: false,
      get: async (k: string) => m.get(k) ?? null,
      set: async (k: string, v: string) => {
        if (kv.fail && /\.[ab]1$/.test(k)) throw new Error("voll");
        if (v.length > 2048) throw new Error("zu groß");
        m.set(k, v);
      },
      del: async (k: string) => { m.delete(k); },
    };
    return { m, kv, s: chunkedStore(kv) };
  };
  const long = "Grüße 🌱 ".repeat(800);
  it("stückelt, überschreibt und räumt auf", async () => {
    const { m, s } = make();
    await s.setItem("k", long);
    expect(await s.getItem("k")).toBe(long);
    await s.setItem("k", "kurz");
    expect(await s.getItem("k")).toBe("kurz");
    expect(m.size).toBe(2);
    await s.removeItem("k");
    expect(m.size).toBe(0);
    expect(await s.getItem("k")).toBeNull();
  });
  it("behält den alten Stand, wenn das Schreiben abbricht", async () => {
    const { kv, s } = make();
    await s.setItem("k", "alt");
    kv.fail = true;
    await expect(s.setItem("k", long)).rejects.toThrow();
    expect(await s.getItem("k")).toBe("alt");
  });
  it("arbeitet gleichzeitige Zugriffe der Reihe nach ab", async () => {
    const { s } = make();
    s.setItem("k", long + "1");
    s.setItem("k", long + "2");
    expect(await s.getItem("k")).toBe(long + "2");
  });
});

describe("Fehler", () => {
  it("übersetzt", () => {
    expect(toApiError({ message: "TypeError: Network request failed" }).kind).toBe("offline");
    expect(toApiError({ code: "PGRST106", message: "Invalid schema: hans" }).kind).toBe("setup");
    expect(toApiError({ code: "42501", message: "permission denied for schema hans" }).kind).toBe("setup");
    expect(toApiError({ code: "42501", message: "kein Zugriff" }).kind).toBe("forbidden");
    expect(toApiError({ code: "22023", message: "Höchstens fünf eigene Haushalte" }).message).toBe("Höchstens fünf eigene Haushalte");
    expect(toApiError({ code: "XX000", message: "internal" }).message).not.toContain("internal");
    // Solange Luki neue Konten nicht eingeschaltet hat
    for (const e of [{ code: "signup_disabled", status: 422 }, { code: "otp_disabled", status: 422 }, { message: "Signups not allowed for this instance", status: 422 }]) {
      expect(authErrorText(e, "send")).toBe(SIGNUP_OFF_TEXT);
    }
    expect(authErrorText({ code: "otp_expired", status: 403 }, "verify")).toContain("Code stimmt nicht");
    expect(authErrorText({ status: 429 }, "send")).toContain("zu viele");
  });
  it("erkennt geheime Schlüssel", () => {
    const jwt = (role: string) => `x.${btoa(JSON.stringify({ role }))}.y`;
    expect([jwt("service_role"), "sb_secret_x", jwt("anon"), "sb_publishable_x", ""].map(isSecretKey)).toEqual([true, true, false, false, false]);
  });
});
