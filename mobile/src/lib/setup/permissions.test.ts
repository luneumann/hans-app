import { describe, expect, it } from "vitest";
import { askBluetooth, CONNECT, LOCATION, needed, rationale, SCAN, type Answer, type AndroidPermissions } from "./permissions";

/** Nachgestelltes Android: has = schon erteilt, answers = was der Nutzer im Dialog tippt. */
function android(has: string[], answers: Record<string, Answer> = {}) {
  const granted = new Set(has);
  const asked: string[] = [];
  const os: AndroidPermissions = {
    check: async (p) => granted.has(p),
    request: async (p) => {
      asked.push(p);
      const a = answers[p] ?? "granted";
      if (a === "granted") granted.add(p);
      return a;
    },
  };
  return { os, asked };
}

describe("Bluetooth-Rechte auf Android", () => {
  it("ab Android 12 Geräte in der Nähe, ohne Standort", () => {
    expect(needed(31)).toEqual([SCAN, CONNECT]);
    expect(needed(35)).not.toContain(LOCATION);
  });

  it("bis Android 11 nur den Standort", () => {
    expect(needed(30)).toEqual([LOCATION]);
    expect(needed(23)).toEqual([LOCATION]);
  });

  it("fragt nicht, wenn alles erteilt ist", async () => {
    const { os, asked } = android([SCAN, CONNECT]);
    expect(await askBluetooth(os, 34)).toBe("granted");
    expect(asked).toEqual([]);
  });

  it("fragt nur, was fehlt", async () => {
    const { os, asked } = android([SCAN]);
    expect(await askBluetooth(os, 34)).toBe("granted");
    expect(asked).toEqual([CONNECT]);
  });

  it("abgelehnt heißt nicht erlaubt, danach wird nichts mehr gefragt", async () => {
    const { os, asked } = android([], { [SCAN]: "denied" });
    expect(await askBluetooth(os, 34)).toBe("denied");
    expect(asked).toEqual([SCAN]);
  });

  it("„nicht mehr fragen“ zählt wie abgelehnt", async () => {
    const { os } = android([], { [LOCATION]: "never_ask_again" });
    expect(await askBluetooth(os, 29)).toBe("denied");
  });

  it("alter Android: Standort erteilt reicht", async () => {
    const { os, asked } = android([]);
    expect(await askBluetooth(os, 30)).toBe("granted");
    expect(asked).toEqual([LOCATION]);
  });

  it("kurzer deutscher Text, je nach Version", () => {
    expect(rationale(33).title).toBe("Geräte in der Nähe");
    expect(rationale(33).message).not.toMatch(/Standort/);
    expect(rationale(30).message).toMatch(/Standort/);
    for (const v of [30, 33]) expect(rationale(v).message.length).toBeLessThan(120);
  });
});
