import type { Api, Household, Invite, Member, User } from "./api";
import { ApiError, OFFLINE_TEXT } from "./errors";
import type { Panel } from "./panel/panel";
import { fakeSearch } from "./panel/places";
import { createPlantMemory } from "./plants/memory";
import { mergeLatest, type Battery, type Measurement, type Room } from "./readings";
import { LOCKED_TEXT } from "./remove";

/** Erfundene Wohnung zum Ausprobieren und Prüfen. Alle Werte sind gerechnet, nichts davon ist gemessen. */
export const SCENARIOS = {
  normal: "Besitzer, alles läuft",
  mitglied: "Nur Mitglied",
  mehrere: "Zwei Haushalte",
  neu: "Noch kein Haushalt",
  leer: "Haushalt ohne Sparrow",
  veraltet: "Werte eine Stunde alt",
  still: "Alle Räume still",
  kalt: "Kühl und feucht",
  offline: "Offline",
  fehler: "Datenbank nicht freigegeben",
  laden: "Lädt ewig",
  login: "Abgemeldet",
  versorgt: "Pflanzen: alle gegossen",
  ohnePflanzen: "Pflanzen: noch keine",
  klimaNur: "Pflanzen: Datenbank fehlt noch",
  unerkannt: "Pflanzen: Bestimmung klappt nicht",
} as const;
export type Scenario = keyof typeof SCENARIOS;

const ME: User = { id: "ich", email: "du@beispiel.de" };
const MIN = 60_000;

let scenario: Scenario = "normal";
let user: User | null = ME;
let households: Household[] = [];
let members: Record<string, Member[]> = {};
let invites: (Invite & { household: string })[] = [];
let names: Record<string, string> = {};
let gone: string[] = [];
let panels: (Panel & { household: string })[] = [];
let places: Record<string, string> = {};
let seq = 0;
const memory = createPlantMemory(net, () => ME.id, (...f) => (scenario === "unerkannt" && f.includes("identify") ? "identify" : null));
const listeners = new Set<(u: User | null) => void>();
const emit = () => listeners.forEach((l) => l(user));

export function setScenario(s: Scenario) {
  scenario = s;
  user = s === "login" ? null : ME;
  const role = s === "mitglied" ? "member" : "owner";
  households = s === "neu" || s === "login" ? [] : [{ id: "h1", name: "Zuhause", role }];
  if (s === "mehrere") households.push({ id: "h2", name: "Gartenlaube", role: "member" });
  members = {
    h1: s === "mitglied"
      ? [{ userId: "o", role: "owner", name: null }, { userId: ME.id, role: "member", name: "Robin" }]
      : [{ userId: ME.id, role: "owner", name: null }, { userId: "m1", role: "member", name: "Alex" }, { userId: "m2", role: "member", name: "Kim" }],
    h2: [{ userId: "o", role: "owner", name: null }, { userId: ME.id, role: "member", name: "Robin" }],
  };
  invites = s === "normal" ? [{ id: "i1", name: "Sascha", expiresAt: new Date(Date.now() + 30 * 3600_000).toISOString(), household: "h1" }] : [];
  names = {};
  gone = [];
  places = { h1: "Musterstadt" };
  memory.reset();
  if (s !== "mitglied") memory.seed("h1", s === "versorgt" ? "watered" : s === "ohnePflanzen" || s === "leer" ? "empty" : "normal", "m1");
  else memory.seed("h1", "normal", "o");
  panels = s === "neu" || s === "login" || s === "leer" ? [] : [{
    household: "h1", id: "p1", name: "Flur", pairedAt: "2026-01-01T00:00:00Z", imageAt: new Date(Date.now() - 6 * MIN).toISOString(),
    battery: 87, layout: 1, rooms: ["r1", "r2"], latest: null,
  }];
  emit();
}
setScenario("normal");

/** Wartezeit wie im Netz, dazu die Störungen der Szenarien. */
async function net<T>(job: () => T): Promise<T> {
  if (scenario === "laden") await new Promise(() => {});
  await new Promise((r) => setTimeout(r, 350));
  if (scenario === "offline") throw new ApiError("offline", OFFLINE_TEXT);
  if (scenario === "fehler") throw new ApiError("setup", "Hans kommt nicht an die Daten. Die Datenbank ist für die App noch nicht freigegeben.");
  return job();
}

type Spec = { id: string; name: string; outdoor: boolean; t: number; swing: number; h: number; ageMin: number; battery?: Battery };
const specs = (household: string) => allSpecs(household).filter((s) => !gone.includes(s.id));
function allSpecs(household: string): Spec[] {
  if (scenario === "leer") return [];
  const age = scenario === "veraltet" ? 62 : scenario === "still" ? 3 * 24 * 60 : 3;
  const cold = scenario === "kalt" ? -5 : 0;
  if (household === "h2") return [{ id: "r9", name: "Gewächshaus", outdoor: false, t: 17.5, swing: 5, h: 66, ageMin: 4 }];
  return [
    { id: "r1", name: "Wohnzimmer", outdoor: false, t: 21.4 + cold, swing: 1.2, h: cold ? 68 : 47, ageMin: age, battery: { pct: 94, volt: 4.09 } },
    { id: "r2", name: "Schlafzimmer", outdoor: false, t: 19.6 + cold, swing: 1.5, h: cold ? 72 : 54, ageMin: scenario === "normal" ? 41 : age, battery: { pct: 15, volt: 3.68 } },
    { id: "r3", name: "Balkon", outdoor: true, t: 3.8, swing: 4, h: 81, ageMin: age, battery: { pct: 8, volt: 3.55 } },
    { id: "r4", name: "Flur", outdoor: false, t: 20, swing: 1, h: 50, ageMin: 110 * 24 * 60 },
  ];
}

/** Das Panel im Flur misst selbst, ohne Luftdruck. */
const panelSpec = (): Spec => ({ id: "p1", name: "Flur", outdoor: false, t: 20.6, swing: 0.8, h: 49, ageMin: scenario === "veraltet" ? 95 : scenario === "still" ? 3 * 24 * 60 : 6 });
const panelValue = (t: number): Measurement => ({ ...measure(panelSpec(), t), pressure: null });

function measure(s: Spec, t: number): Measurement {
  const day = Math.sin(((t / 3600_000 - 9) / 24) * 2 * Math.PI);
  const wob = Math.sin(t / 2_900_000 + s.t) * 0.25 + Math.sin(t / 700_000 + s.h) * 0.12;
  return {
    measured_at: new Date(t).toISOString(),
    temperature: s.t + (day * s.swing) + wob,
    humidity: s.h - day * 5 + wob * 4,
    pressure: 1012 + Math.sin(t / 90_000_000) * 8,
  };
}

export const demoApi: Api = {
  ...memory.api,
  plants: async (h) => {
    if (scenario === "klimaNur") throw new ApiError("setup", "Migration 13 fehlt.");
    return memory.api.plants(h);
  },
  onUser(l) {
    listeners.add(l);
    setTimeout(() => l(user), 50);
    return () => { listeners.delete(l); };
  },
  sendCode: async () => { await new Promise((r) => setTimeout(r, 600)); return "code"; },
  signIn: async () => { throw new Error("Die Demo kennt kein Passwort."); },
  async verifyCode(_email, code) {
    await new Promise((r) => setTimeout(r, 600));
    if (code === "000000") throw new Error("Der Code stimmt nicht oder ist abgelaufen.");
    if (scenario === "login") setScenario("normal");
    else { user = ME; emit(); }
  },
  async signOut() { user = null; emit(); },

  households: () => net(() => households.map((h) => ({ ...h }))),
  rooms: (h) => net(() => specs(h).map((s): Room => {
    const last = measure(s, Date.now() - s.ageMin * MIN);
    return { id: s.id, kind: "sparrow", name: names[s.id] ?? s.name, outdoor: s.outdoor, pairedAt: "2026-01-01T00:00:00Z", battery: s.battery ?? null, latest: mergeLatest([last]) };
  })),
  history: (id, since) => net(() => {
    const s = [...specs("h1"), ...specs("h2"), panelSpec()].find((x) => x.id === id);
    if (!s) return [];
    const out: Measurement[] = [];
    const end = Date.now() - s.ageMin * MIN;
    for (let t = Date.parse(since); t <= end; t += 5 * MIN) {
      const ago = (Date.now() - t) / 3600_000;
      if (ago > 9 && ago < 11) continue; // Lücke im Verlauf
      out.push(id === "p1" ? panelValue(t) : measure(s, t));
    }
    return out;
  }),
  panels: (h) => net(() => panels.filter((p) => p.household === h).map((p) => ({ ...p, latest: p.id === "p1" ? mergeLatest([panelValue(Date.now() - panelSpec().ageMin * MIN)]) : null }))),
  weatherPlace: (h) => net(() => places[h] ?? null),
  searchPlaces: (text) => net(() => fakeSearch(text)),
  members: (h) => net(() => members[h] ?? []),
  invites: (h) => net(() => invites.filter((i) => i.household === h)),

  createHousehold: (name) => net(() => {
    const id = `neu${++seq}`;
    households.push({ id, name, role: "owner" });
    members[id] = [{ userId: ME.id, role: "owner", name: null }];
    scenario = "leer";
    return id;
  }),
  renameHousehold: (id, name) => net(() => { households = households.map((h) => (h.id === id ? { ...h, name } : h)); }),
  renameRoom: (room, name) => net(() => { names[room.id] = name; }),
  // Einrichten gibt es in der Demo nicht, dafür ist die Probe da
  canRegister: () => net(() => false),
  registerSparrow: () => net(() => ({ status: "full" as const })),
  claimPanel: (household, code, name) => net(() => {
    if (!code.startsWith("K7MX")) return { status: "unknown" as const };
    const id = `p${++seq}x`;
    panels.push({ household, id, name, pairedAt: new Date().toISOString(), imageAt: new Date().toISOString(), battery: 87, layout: 1, rooms: [], latest: null });
    return { status: "ok" as const, id };
  }),
  setPanel: (id, layout, rooms) => net(() => { panels = panels.map((p) => (p.id === id ? { ...p, layout, rooms } : p)); }),
  setWeatherPlace: (h, place) => net(() => { places[h] = place.name; }),
  updateDevice: (id, name) => net(() => {
    names[id] = name;
    panels = panels.map((p) => (p.id === id ? { ...p, name } : p));
  }),
  // Wie in einer echten Wohnung mit altem Bestand: Das Panel ist gesperrt, beim Balkon bleibt es unklar
  canRemove: async (id) => { try { return await net(() => (id === "p1" ? false : id === "r3" ? null : true)); } catch { return null; } },
  removeDevice: (id) => net(() => {
    if (id === "p1") throw new ApiError("input", LOCKED_TEXT.display);
    gone.push(id); panels = panels.filter((p) => p.id !== id);
  }),
  createInvite: (household, name) => net(() => {
    const id = `i${++seq}x`;
    invites.push({ id, name, expiresAt: new Date(Date.now() + 48 * 3600_000).toISOString(), household });
    return { id, token: "0123456789abcdef0123456789abcdef01234567" };
  }),
  revokeInvite: (id) => net(() => { invites = invites.filter((i) => i.id !== id); return "revoked" as const; }),
  redeemInvite: (token) => net(() => {
    if (!token.startsWith("0123")) return { status: "unknown" as const };
    if (!households.some((h) => h.id === "h2")) {
      households.push({ id: "h2", name: "Gartenlaube", role: "member" });
      return { status: "ok" as const, household_id: "h2" };
    }
    return { status: "member" as const, household_id: "h2" };
  }),
  setMyName: (h, name) => net(() => { members[h] = members[h].map((m) => (m.userId === ME.id ? { ...m, name } : m)); }),
  removeMember: (h, u) => net(() => { members[h] = members[h].filter((m) => m.userId !== u); }),
  leaveHousehold: (id) => net(() => { households = households.filter((h) => h.id !== id); }),
  deleteAccount: () => net(() => { user = null; households = []; emit(); }),
};
