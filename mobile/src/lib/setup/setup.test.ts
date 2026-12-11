import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Household } from "../api";
import { createProbe, FAULTS, PROBE_LOGIN, PROBE_TOKEN, type Fault } from "../probe";
import { NEW_SPARROW, splitRooms } from "../readings";
import { parsePairCode, typedCode } from "./code";
import { SetupFlow, type Start } from "./flow";
import type { Net } from "./radio";

const HOME: Net = { ssid: "Heimnetz", signal: 82, sec: "wpa" };
const CODE = "SPATZ23452";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** Probe, in der Warten die Uhr weiterstellt. */
function world() {
  const wait = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); };
  const probe = createProbe(wait);
  const open = (start: Start) => new SetupFlow({ api: probe.api, radio: probe.radio, sleep: wait }, start);
  return { probe, open };
}
async function withHome() {
  const w = world();
  const id = await w.probe.api.createHousehold("Zuhause");
  const household: Household = { id, name: "Zuhause", role: "owner" };
  return { ...w, household, flow: w.open({ mode: "add", household }) };
}
const through = async (f: SetupFlow, code = CODE) => {
  await f.submitCode(code);
  await f.join(HOME, "geheim123");
};

describe("Code", () => {
  it("erkennt QR-Code und Getipptes", () => {
    expect(parsePairCode("hans://pair?code=SPATZ23452")).toBe(CODE);
    expect(parsePairCode("hans://pair?x=1&code=spatz23452")).toBe(CODE);
    expect(parsePairCode(" spatz-23452 ")).toBe(CODE);
    expect(typedCode("spatz23452xx")).toBe("SPATZ 23452");
  });
  it("lehnt Fremdes ab", () => {
    for (const s of ["https://example.com/pair?code=SPATZ23452", "SPATZ2345", "SPATZ2345O", "", null]) expect(parsePairCode(s)).toBeNull();
  });
});

describe("Ablauf", () => {
  it("führt vom Namen der Wohnung bis zum ersten Wert", async () => {
    const { probe, open } = world();
    const f = open({ mode: "add", household: null });
    expect(f.step.at).toBe("home");
    await f.nameHome("Zuhause");
    expect(f.step.at).toBe("code");
    await f.submitCode("spatz 23452");
    expect(f.step).toMatchObject({ at: "nets" });
    // doppelte Namen nur einmal, stärkstes zuerst
    expect((f.step as { nets: Net[] }).nets.map((n) => n.ssid)).toEqual(["Heimnetz", "Gäste", "Firmennetz", "Nachbarn"]);
    f.pick(HOME);
    expect(f.step.at).toBe("password");
    await f.join(HOME, "geheim123");
    expect(f.step.at).toBe("room");
    await f.saveRoom("Küche", false);
    expect(f.step).toMatchObject({ at: "done", name: "Küche", needsOutdoor: true });
    expect(f.leaving).toBe("free");
    // noch einer, für draußen
    f.another();
    await through(f, "SPATZ23453");
    await f.saveRoom("Balkon", true);
    expect(f.step).toMatchObject({ at: "done", needsOutdoor: false });
    expect((await probe.api.rooms(f.household!.id)).map((r) => [r.name, r.outdoor])).toEqual([["Küche", false], ["Balkon", true]]);
  });

  it.each([["unknown", /kennt Hans nicht/], ["taken", /gehört schon/], ["limited", /12 Minuten/], ["offline", /Keine Verbindung/]] as [Fault, RegExp][])("%s: bleibt beim Code und klappt danach", async (fault, text) => {
    const { probe, flow } = await withHome();
    probe.setFault(fault);
    await flow.submitCode(CODE);
    expect(flow.step).toMatchObject({ at: "code", code: CODE, error: expect.stringMatching(text) });
    expect(flow.leaving).toBe("free");
    await flow.submitCode(CODE);
    expect(flow.step.at).toBe("nets");
  });

  it.each(["bt_off", "bt_denied", "not_found"] as Fault[])("%s: zeigt, was hilft, und macht weiter", async (fault) => {
    const { probe, flow } = await withHome();
    probe.setFault(fault);
    await flow.submitCode(CODE);
    expect(flow.step).toEqual({ at: "problem", kind: fault });
    expect(flow.leaving).toBe("unfinished");
    await flow.search();
    expect(flow.step.at).toBe("nets");
  });

  it("kein WLAN in der Nähe: leere Liste, dann neu suchen", async () => {
    const { probe, flow } = await withHome();
    probe.setFault("no_nets");
    await flow.submitCode(CODE);
    expect(flow.step).toEqual({ at: "nets", nets: [] });
    await flow.scan();
    expect((flow.step as { nets: Net[] }).nets).toHaveLength(4);
  });

  it.each([["password", "password", /Passwort/], ["wifi_gone", "nets", /nicht zu finden/], ["timeout", "nets", /zu lange/], ["no_internet", "nets", /kein Internet/]] as [Fault, string, RegExp][])("%s beim Verbinden", async (fault, at, text) => {
    const { probe, flow } = await withHome();
    await flow.submitCode(CODE);
    probe.setFault(fault);
    await flow.join(HOME, "geheim123");
    expect(flow.step).toMatchObject({ at, error: expect.stringMatching(text) });
    await flow.join(HOME, "geheim123");
    expect(flow.step.at).toBe("room");
  });

  it("reißt die Verbindung ab, geht es mit neuer Suche weiter", async () => {
    const { probe, flow } = await withHome();
    await flow.submitCode(CODE);
    probe.setFault("lost");
    await flow.join(HOME, "geheim123");
    expect(flow.step).toEqual({ at: "problem", kind: "lost" });
    await flow.search();
    expect(flow.step.at).toBe("nets");
  });

  it("wartet geduldig auf einen späten ersten Wert", async () => {
    const { probe, flow } = await withHome();
    await flow.submitCode(CODE);
    probe.setFault("slow");
    await flow.join(HOME, "geheim123");
    const seen: boolean[] = [];
    flow.subscribe(() => { if (flow.step.at === "waiting") seen.push(flow.step.slow); });
    await flow.saveRoom("Bad", false);
    expect(seen).toEqual([false, true]);
    expect(flow.step.at).toBe("done");
  });

  it("offener Gastzugang braucht kein Passwort, Firmennetze gehen nicht", async () => {
    const { flow } = await withHome();
    await flow.submitCode(CODE);
    flow.pick({ ssid: "Firma", signal: 50, sec: "unsupported" });
    expect(flow.step.at).toBe("nets");
    flow.pick({ ssid: "Gäste", signal: 50, sec: "open" });
    expect(flow.step.at).toBe("joining");
  });
});

describe("Abbrechen und weitermachen", () => {
  it("nach dem Code: bleibt als angefangen stehen und lässt sich fortsetzen", async () => {
    const { probe, household, flow, open } = await withHome();
    await flow.submitCode(CODE);
    flow.stop();
    const { ready, unfinished } = splitRooms(await probe.api.rooms(household.id));
    expect(ready).toEqual([]);
    expect(unfinished).toMatchObject([{ name: NEW_SPARROW, latest: null }]);
    const again = open({ mode: "resume", household, room: unfinished[0] });
    expect(again.step.at).toBe("resume");
    again.toCode("");
    await through(again);
    await again.saveRoom("Flur", false);
    expect(again.step.at).toBe("done");
    expect(splitRooms(await probe.api.rooms(household.id)).unfinished).toEqual([]);
  });

  it("nach dem WLAN: es fehlt nur noch der Raum, und der Verlauf ist vor dem Löschen sicher", async () => {
    const { probe, household, flow, open } = await withHome();
    await through(flow);
    flow.stop();
    await vi.advanceTimersByTimeAsync(20_000);
    const [room] = splitRooms(await probe.api.rooms(household.id)).unfinished;
    expect(room.latest).not.toBeNull();
    const again = open({ mode: "resume", household, room });
    expect(again.step.at).toBe("room");
    expect(again.discardable).toBe(false);
    await again.discard();
    expect(await probe.api.rooms(household.id)).toHaveLength(1);
  });

  it("doch nicht hinzufügen gibt den Sparrow frei", async () => {
    const { probe, household, flow } = await withHome();
    await flow.submitCode(CODE);
    expect(flow.discardable).toBe(true);
    await flow.discard();
    expect(await probe.api.rooms(household.id)).toEqual([]);
    expect(flow.leaving).toBe("free");
  });

  it("nach dem Schließen ändert eine späte Antwort nichts mehr", async () => {
    const { flow } = await withHome();
    const p = flow.submitCode(CODE);
    flow.stop();
    await p;
    expect(flow.step.at).toBe("code");
  });
});

describe("Schon eingerichteter Sparrow", () => {
  async function ready() {
    const w = await withHome();
    await through(w.flow);
    await w.flow.saveRoom("Balkon", true);
    return w;
  }
  it("behält Raumnamen und draußen, wenn man ihn noch einmal scannt", async () => {
    const { probe, household, flow } = await ready();
    flow.another();
    await flow.submitCode(CODE);
    expect(flow.step).toMatchObject({ at: "known", room: { name: "Balkon" } });
    expect(flow.leaving).toBe("free");
    expect(await probe.api.rooms(household.id)).toMatchObject([{ name: "Balkon", outdoor: true }]);
  });

  it("auch wenn das Fenster dabei zugeht", async () => {
    const { probe, household, flow } = await ready();
    flow.another();
    const real = probe.api.claimDevice;
    vi.spyOn(probe.api, "claimDevice").mockImplementation(async (...a) => {
      const r = await real(...a);
      flow.stop();
      return r;
    });
    await flow.submitCode(CODE);
    expect(await probe.api.rooms(household.id)).toMatchObject([{ name: "Balkon", outdoor: true }]);
  });

  it("klappt das Zurücksetzen nicht, fragt es nach dem Raum und bietet kein Löschen an", async () => {
    const { probe, flow } = await ready();
    flow.another();
    vi.spyOn(probe.api, "updateDevice").mockRejectedValue(new Error("Network request failed"));
    await flow.submitCode(CODE);
    expect(flow.step).toMatchObject({ at: "room", name: "Balkon", outdoor: true });
    expect(flow.discardable).toBe(false);
  });

  it("WLAN wechseln koppelt nicht neu", async () => {
    const { probe, household, open } = await ready();
    const claim = vi.spyOn(probe.api, "claimDevice");
    const f = open({ mode: "wifi", household });
    await through(f);
    expect(f.step).toMatchObject({ at: "done", room: null });
    expect(claim).not.toHaveBeenCalled();
    expect(f.leaving).toBe("free");
  });

  it("WLAN wechseln mit falschem Code sagt, dass es ein anderer ist", async () => {
    const { household, open } = await ready();
    const f = open({ mode: "wifi", household });
    await f.submitCode("SPATZ99999");
    expect(f.step).toEqual({ at: "problem", kind: "code" });
  });
});

describe("Probe", () => {
  it("fängt jedes Mal leer und abgemeldet an", async () => {
    const first = createProbe(async () => {});
    await first.api.verifyCode("x", PROBE_LOGIN);
    await first.api.createHousehold("A");
    const second = createProbe(async () => {});
    expect(await second.api.households("probe")).toEqual([]);
  });

  it("nimmt nur die Probe-Einladung an", async () => {
    const { api } = createProbe(async () => {});
    expect(await api.redeemInvite("f".repeat(40))).toEqual({ status: "unknown" });
    expect(await api.redeemInvite(PROBE_TOKEN)).toMatchObject({ status: "ok" });
    const [home] = await api.households("probe");
    expect(home.role).toBe("member");
    expect((await api.rooms(home.id)).every((r) => r.latest)).toBe(true);
  });

  it("jeder Fehler hat einen Namen und passiert nur einmal", async () => {
    const { api, setFault, fault } = createProbe(async () => {});
    expect(Object.values(FAULTS).every(Boolean)).toBe(true);
    setFault("signup");
    await expect(api.sendCode("x")).rejects.toThrow(/neue Konten/);
    expect(fault()).toBeNull();
    await api.sendCode("x");
  });

  it("kommt an keinen Server, keine Sitzung und keinen Speicher heran", async () => {
    // Alles, was die Probe lädt (nur Typen zählen nicht), muss frei von Netz und Speicher sein
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/\bfetch\(|supabase\.|AsyncStorage\.|SecureStore\./);
      for (const m of src.matchAll(/^import (?!type )[^;]*? from "([^"]+)"/gm)) {
        expect(m[1], `${file} lädt ${m[1]}`).toMatch(/^\./);
        const base = join(dirname(file), m[1]);
        walk([".ts", ".tsx"].map((e) => base + e).find(existsSync)!);
      }
    };
    walk(join(__dirname, "../probe.ts"));
    walk(join(__dirname, "flow.ts"));
    expect(seen.size).toBeGreaterThan(4);
  });
});
