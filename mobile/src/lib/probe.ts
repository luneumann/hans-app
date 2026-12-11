import type { Api, Household, Invite, Member, User } from "./api";
import { ApiError, OFFLINE_TEXT, SIGNUP_OFF_TEXT } from "./errors";
import { NEW_SPARROW, type Measurement, type Room } from "./readings";
import { RadioError, type Net, type SparrowRadio } from "./setup/radio";

/**
 * Die Probe: der ganze Weg eines neuen Nutzers, nur im Arbeitsspeicher. Läuft auch in der fertigen App.
 * Diese Datei darf nie Server, Sitzung oder Speicher des Handys anfassen (setup.test.ts prüft das).
 */
export const FAULTS = {
  signup: "Neue Konten sind aus",
  unknown: "Code unbekannt",
  taken: "Sparrow schon vergeben",
  limited: "Zu viele Versuche",
  offline: "Handy ohne Internet",
  camera: "Kamera abgelehnt",
  bt_off: "Bluetooth ist aus",
  bt_denied: "Bluetooth abgelehnt",
  not_found: "Sparrow nicht gefunden",
  lost: "Verbindung reißt ab",
  no_nets: "Kein WLAN in der Nähe",
  password: "Falsches WLAN-Passwort",
  wifi_gone: "WLAN verschwunden",
  no_internet: "WLAN ohne Internet",
  timeout: "Verbinden dauert zu lange",
  slow: "Erster Wert lässt auf sich warten",
} as const;
export type Fault = keyof typeof FAULTS;

export const PROBE_EMAIL = "du@beispiel.de";
export const PROBE_LOGIN = "123456";
export const PROBE_TOKEN = "0123456789abcdef0123456789abcdef01234567";
const ME: User = { id: "probe", email: PROBE_EMAIL };
const NETS: Net[] = [
  { ssid: "Heimnetz", signal: 82, sec: "wpa" },
  { ssid: "Heimnetz", signal: 40, sec: "wpa" },
  { ssid: "Gäste", signal: 55, sec: "open" },
  { ssid: "Nachbarn", signal: 24, sec: "wpa" },
  { ssid: "Firmennetz", signal: 30, sec: "unsupported" },
];

type Device = { id: string; code: string; home: string; name: string; outdoor: boolean; pairedAt: number; since: number | null };
export type Probe = ReturnType<typeof createProbe>;

export function createProbe(wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {
  let user: User | null = null;
  let households: Household[] = [];
  let devices: Device[] = [];
  let invites: (Invite & { home: string })[] = [];
  let seq = 0;
  let fault: Fault | null = null;
  const users = new Set<(u: User | null) => void>();
  const watchers = new Set<() => void>();
  const emit = () => users.forEach((l) => l(user));
  const setFault = (f: Fault | null) => { fault = f; watchers.forEach((w) => w()); };
  /** Jede Störung passiert genau einmal, danach klappt der nächste Versuch. */
  const take = (...f: Fault[]): Fault | null => {
    if (!fault || !f.includes(fault)) return null;
    const hit = fault;
    setFault(null);
    return hit;
  };

  async function net<T>(job: () => T, changes = true): Promise<T> {
    await wait(350);
    // nur bei Aktionen, sonst verpufft die Störung beim Aktualisieren im Hintergrund
    if (changes && take("offline")) throw new ApiError("offline", OFFLINE_TEXT);
    return job();
  }

  function measure(d: Device, t: number): Measurement {
    const n = [...d.code].reduce((a, c) => a + c.charCodeAt(0), 0);
    const wave = Math.sin(t / 14_000_000 + n);
    return { measured_at: new Date(t).toISOString(), temperature: (d.outdoor ? 6 : 21) + wave, humidity: (d.outdoor ? 78 : 48) - wave * 4, pressure: 1013 + wave * 3 };
  }
  const last = (d: Device) => {
    if (d.since === null || Date.now() < d.since) return null;
    const m = measure(d, d.since + Math.floor((Date.now() - d.since) / 300_000) * 300_000);
    return { at: m.measured_at, temperature: m.temperature, humidity: m.humidity, pressure: m.pressure };
  };

  const api: Api = {
    onUser(l) {
      users.add(l);
      const t = setTimeout(() => l(user), 0);
      return () => { clearTimeout(t); users.delete(l); };
    },
    async sendCode() {
      await wait(600);
      if (take("offline")) throw new Error(OFFLINE_TEXT);
      if (take("signup")) throw new Error(SIGNUP_OFF_TEXT);
    },
    async verifyCode(_email, code) {
      await wait(600);
      if (take("offline")) throw new Error(OFFLINE_TEXT);
      if (code !== PROBE_LOGIN) throw new Error("Der Code stimmt nicht oder ist abgelaufen.");
      user = ME;
      emit();
    },
    async signOut() { user = null; emit(); },

    households: () => net(() => households.map((h) => ({ ...h })), false),
    rooms: (home) => net(() => devices.filter((d) => d.home === home).map((d): Room => ({
      id: d.id, kind: "sparrow", name: d.name, outdoor: d.outdoor, pairedAt: new Date(d.pairedAt).toISOString(), latest: last(d),
    })), false),
    history: (id, since) => net(() => {
      const d = devices.find((x) => x.id === id);
      const out: Measurement[] = [];
      if (!d || d.since === null) return out;
      for (let t = d.since; t <= Date.now(); t += 300_000) if (t >= Date.parse(since)) out.push(measure(d, t));
      return out;
    }, false),
    members: (home) => net((): Member[] => {
      const owner = households.find((h) => h.id === home)?.role === "owner";
      return owner
        ? [{ userId: ME.id, role: "owner", name: null }]
        : [{ userId: "alex", role: "owner", name: null }, { userId: ME.id, role: "member", name: "Robin" }];
    }, false),
    invites: (home) => net(() => invites.filter((i) => i.home === home), false),

    createHousehold: (name) => net(() => {
      const id = `wohnung${++seq}`;
      households.push({ id, name, role: "owner" });
      return id;
    }),
    renameHousehold: (id, name) => net(() => { households = households.map((h) => (h.id === id ? { ...h, name } : h)); }),
    renameRoom: (room, name) => net(() => { devices = devices.map((d) => (d.id === room.id ? { ...d, name } : d)); }),
    claimDevice: (code, home, name, outdoor) => net(() => {
      const hit = take("unknown", "taken", "limited");
      if (hit === "limited") return { status: "limited" as const, minutes: 12 };
      if (hit === "taken") return { status: "taken" as const };
      if (hit || !code.startsWith("SPATZ")) return { status: "unknown" as const };
      const d = devices.find((x) => x.code === code);
      if (d && d.home !== home) return { status: "taken" as const };
      if (d) Object.assign(d, { name, outdoor });
      else devices.push({ id: `s${++seq}`, code, home, name, outdoor, pairedAt: Date.now(), since: null });
      return { status: "ok" as const, device_id: devices.find((x) => x.code === code)!.id, kind: "sparrow" as const };
    }),
    updateDevice: (id, name, outdoor) => net(() => { devices = devices.map((d) => (d.id === id ? { ...d, name, outdoor } : d)); }),
    removeDevice: (id) => net(() => { devices = devices.filter((d) => d.id !== id); }),
    createInvite: (home, name) => net(() => {
      const id = `e${++seq}`;
      invites.push({ id, name, expiresAt: new Date(Date.now() + 48 * 3600_000).toISOString(), home });
      return { id, token: PROBE_TOKEN };
    }),
    revokeInvite: (id) => net(() => { invites = invites.filter((i) => i.id !== id); return "revoked" as const; }),
    redeemInvite: (token) => net(() => {
      if (token !== PROBE_TOKEN) return { status: "unknown" as const };
      if (households.some((h) => h.id === "alex")) return { status: "member" as const, household_id: "alex" };
      households.push({ id: "alex", name: "Bei Alex", role: "member" });
      const from = Date.now() - 7 * 24 * 3600_000;
      devices.push(
        { id: "a1", code: "ALEX1", home: "alex", name: "Wohnzimmer", outdoor: false, pairedAt: from, since: from },
        { id: "a2", code: "ALEX2", home: "alex", name: "Balkon", outdoor: true, pairedAt: from, since: from },
      );
      return { status: "ok" as const, household_id: "alex" };
    }),
    removeMember: () => net(() => {}),
    leaveHousehold: (id) => net(() => {
      households = households.filter((h) => h.id !== id);
      devices = devices.filter((d) => d.home !== id);
    }),
    deleteAccount: () => net(() => {
      user = null;
      households = [];
      devices = [];
      invites = [];
      emit();
    }),
  };

  const radio: SparrowRadio = {
    async state() {
      await wait(300);
      const hit = take("bt_off", "bt_denied");
      return hit === "bt_off" ? "off" : hit ? "denied" : "on";
    },
    async find(code) {
      await wait(1800);
      if (take("not_found")) throw new RadioError("not_found");
      if (!devices.some((d) => d.code === code)) throw new RadioError("code");
      let open = true;
      return {
        async scan() {
          await wait(1500);
          if (!open) throw new RadioError("lost");
          return take("no_nets") ? [] : NETS;
        },
        async join(network, password, onPhase) {
          onPhase("connecting");
          await wait(1500);
          if (!open || take("lost")) throw new RadioError("lost");
          if (network.sec === "wpa" && (take("password") || password.length < 8)) return { ok: false, reason: "password" };
          if (take("wifi_gone")) return { ok: false, reason: "not_found" };
          if (take("timeout")) return { ok: false, reason: "timeout" };
          onPhase("ip");
          await wait(1000);
          onPhase("internet");
          await wait(1000);
          if (!open) throw new RadioError("lost");
          if (take("no_internet")) return { ok: false, reason: "no_internet" };
          const d = devices.find((x) => x.code === code);
          if (d) d.since ??= Date.now() + (take("slow") ? 90_000 : 15_000);
          return { ok: true };
        },
        close() { open = false; },
      };
    },
  };

  return {
    api,
    radio,
    setFault,
    fault: () => fault,
    watch: (l: () => void) => { watchers.add(l); return () => { watchers.delete(l); }; },
    /** Passender Probe-Code: beim WLAN-Wechsel ein eingerichteter, sonst ein angefangener oder der nächste freie. */
    nextCode: (wifi: boolean) => {
      const known = devices.find((d) => d.code.startsWith("SPATZ") && (wifi ? d.since !== null : d.name === NEW_SPARROW));
      if (known) return known.code;
      const abc = "23456789";
      for (const c of abc) if (!devices.some((d) => d.code === `SPATZ2345${c}`)) return `SPATZ2345${c}`;
      return "SPATZ23452";
    },
  };
}
