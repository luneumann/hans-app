import type { Api, Household, Invite, Member, User } from "./api";
import { ApiError, OFFLINE_TEXT, SIGNUP_OFF_TEXT } from "./errors";
import type { Panel } from "./panel/panel";
import { fakeSearch } from "./panel/places";
import { createPlantMemory } from "./plants/memory";
import type { Battery, Measurement, Room } from "./readings";
import { RadioError, type Link, type LinkStatus, type Net, type PanelRadio, type SparrowRadio } from "./setup/radio";
import { createWifiMemory, memoryKV } from "./wifiMemory";

/**
 * Die Probe: der ganze Weg eines neuen Nutzers, nur im Arbeitsspeicher. Läuft auch in der fertigen App.
 * Diese Datei darf nie Server, Sitzung oder Speicher des Handys anfassen (setup.test.ts prüft das).
 */
export const FAULTS = {
  signup: "Neue Konten sind aus",
  offline: "Handy ohne Internet",
  not_ready: "Sparrows anmelden geht noch nicht",
  bt_off: "Bluetooth ist aus",
  bt_denied: "Bluetooth abgelehnt",
  not_found: "Gerät nicht gefunden",
  update: "Gerät neuer als die App",
  foreign: "Fremder Sparrow in der Nähe",
  taken: "Sparrow schon vergeben",
  full: "Wohnung ist voll",
  limited: "Zu viele Versuche",
  lost: "Verbindung reißt ab",
  expired: "Zehn Minuten sind um",
  no_nets: "Kein WLAN in der Nähe",
  password: "Falsches WLAN-Passwort",
  wifi_gone: "WLAN verschwunden",
  wifi_failed: "WLAN antwortet nicht",
  no_internet: "WLAN ohne Internet",
  server_unreachable: "Server nicht erreichbar, meldet sich später doch",
  unknown: "Unbekannter Zustand beim Verbinden",
  slow: "Erster Wert lässt auf sich warten",
  no_values: "Sparrow verbunden, misst noch nichts",
  panel_paired: "Panel hatte schon einen Haushalt",
  panel_code: "Panel-Code stimmt nicht",
  panel_limited: "Zu viele falsche Panel-Codes",
  place_down: "Ortssuche antwortet nicht",
  identify: "Pflanze wird nicht erkannt",
  limit_user: "Bestimmungen für heute verbraucht",
  photo_limit: "Schon 300 Pflanzenfotos",
} as const;
export type Fault = keyof typeof FAULTS;

export const PROBE_EMAIL = "du@beispiel.de";
export const PROBE_LOGIN = "123456";
export const PROBE_TOKEN = "0123456789abcdef0123456789abcdef01234567";
/** Steht sonst auf dem Panel. */
export const PROBE_PANEL = "K7MX P2QD";
const ME: User = { id: "probe", email: PROBE_EMAIL };
const NETS: Net[] = [
  { ssid: "Heimnetz", signal: 82, sec: "wpa" },
  { ssid: "Heimnetz", signal: 40, sec: "wpa" },
  { ssid: "Gäste", signal: 55, sec: "open" },
  { ssid: "Nachbarn", signal: 24, sec: "wpa" },
  { ssid: "Firmennetz", signal: 30, sec: "unsupported" },
];

/** Alle Sparrows, die es in der Probe gibt. Die Namen stehen sonst auf dem Gehäuse. */
const SPARROWS = ["Sparrow A3F2", "Sparrow 7C1E", "Sparrow 04B9", "Sparrow E85D"];
/** Alle Panels der Probe. Die Namen stehen sonst auf ihrem Bildschirm. */
const PANELS = ["Panel 5B0D", "Panel A3F2", "Panel C41E"];
const FOREIGN = "Sparrow FFFF";

/** seen: meldet sich ab hier beim Server · since: misst ab hier · battery: meldet ihn, sobald er sich meldet (ohne: Netzteil) */
type Device = { id: string; home: string; name: string; outdoor: boolean; pairedAt: number; seen: number | null; since: number | null; battery?: Battery };
export type Probe = ReturnType<typeof createProbe>;

/** Neue Sparrows der Reihe nach: normal, niedrig, fast leer, am Netzteil. So sind alle Fälle zu sehen. */
const BATTERIES: (Battery | undefined)[] = [{ pct: 94, volt: 4.09 }, { pct: 15, volt: 3.68 }, { pct: 8, volt: 3.55 }, undefined];

export function createProbe(wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {
  let user: User | null = null;
  let households: Household[] = [];
  let devices: Device[] = [];
  let invites: (Invite & { home: string })[] = [];
  let panels: (Panel & { home: string })[] = [];
  const places: Record<string, string> = {};
  /** Bluetooth-Name → ID, sobald ein Panel zugeordnet ist */
  const claimed = new Map<string, string>();
  /** Dieses Panel zeigt gerade seinen Code. */
  let showing: string | null = null;
  let wrong = 0;
  let seq = 0;
  let fault: Fault | null = null;
  const users = new Set<(u: User | null) => void>();
  const watchers = new Set<() => void>();
  let myName: string | null = null;
  const wifi = createWifiMemory(memoryKV()); // nur für diese Probe, der echte Speicher bleibt unberührt
  const emit = () => { wifi.as(user?.id ?? null); users.forEach((l) => l(user)); };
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

  const garden = createPlantMemory(net, () => ME.id, (...f) => take(...f) as (typeof f)[number] | null);

  /** Wie hans.require_owner */
  const owned = (home: string | undefined) => {
    if (households.find((h) => h.id === home)?.role !== "owner") throw new ApiError("forbidden", "Das darf nur, wem der Haushalt gehört.");
  };
  const homeOf = (id: string) => devices.find((d) => d.id === id)?.home ?? panels.find((p) => p.id === id)?.home;

  function measure(d: Device, t: number): Measurement {
    const n = [...d.id].reduce((a, c) => a + c.charCodeAt(0), 0);
    const wave = Math.sin(t / 14_000_000 + n);
    return { measured_at: new Date(t).toISOString(), temperature: (d.outdoor ? 6 : 21) + wave, humidity: (d.outdoor ? 78 : 48) - wave * 4, pressure: 1013 + wave * 3 };
  }
  const last = (d: Device) => {
    if (d.since === null || Date.now() < d.since) return null;
    const m = measure(d, d.since + Math.floor((Date.now() - d.since) / 300_000) * 300_000);
    return { at: m.measured_at, temperature: m.temperature, humidity: m.humidity, pressure: m.pressure };
  };

  const seen = (d: Device) => (d.seen === null || Date.now() < d.seen ? null : new Date(d.seen + Math.floor((Date.now() - d.seen) / 300_000) * 300_000).toISOString());

  /** Ein Panel misst selbst, ab der Zuordnung und ohne Luftdruck. */
  const asDevice = (p: Panel & { home: string }): Device => ({ id: p.id, home: p.home, name: p.name, outdoor: false, pairedAt: Date.parse(p.pairedAt!), seen: Date.parse(p.pairedAt!), since: Date.parse(p.pairedAt!) });

  const api: Api = {
    ...garden.api, // Fotos bleiben im Arbeitsspeicher, die Bestimmung ist erfunden
    onUser(l) {
      users.add(l);
      const t = setTimeout(() => l(user), 0);
      return () => { clearTimeout(t); users.delete(l); };
    },
    async sendCode() {
      await wait(600);
      if (take("offline")) throw new Error(OFFLINE_TEXT);
      if (take("signup")) throw new Error(SIGNUP_OFF_TEXT);
      return "code";
    },
    async signIn() { throw new Error("Die Probe kennt kein Passwort."); },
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
      id: d.id, kind: "sparrow", name: d.name, outdoor: d.outdoor, pairedAt: new Date(d.pairedAt).toISOString(), seenAt: seen(d), battery: seen(d) && d.battery ? d.battery : null, latest: last(d),
    })), false),
    history: (id, since) => net(() => {
      const p = panels.find((x) => x.id === id);
      const d = devices.find((x) => x.id === id) ?? (p && asDevice(p));
      const out: Measurement[] = [];
      if (!d || d.since === null) return out;
      for (let t = d.since; t <= Date.now(); t += 300_000) if (t >= Date.parse(since)) out.push(p ? { ...measure(d, t), pressure: null } : measure(d, t));
      return out;
    }, false),
    // Das Panel holt alle fünf Minuten ein Bild, gerechnet ab der Zuordnung
    panels: (home) => net(() => panels.filter((p) => p.home === home).map(({ home: _, ...p }) => {
      const from = Date.parse(p.pairedAt!);
      const own = last(asDevice({ ...p, home }));
      return { ...p, latest: own && { ...own, pressure: null }, imageAt: new Date(from + Math.floor((Date.now() - from) / 300_000) * 300_000).toISOString() };
    }), false),
    weatherPlace: (home) => net(() => places[home] ?? null, false),
    searchPlaces: (text) => net(() => {
      if (take("place_down")) throw new ApiError("other", "Die Ortssuche antwortet gerade nicht. Versuch es gleich noch einmal.");
      return fakeSearch(text);
    }),
    members: (home) => net((): Member[] => {
      const owner = households.find((h) => h.id === home)?.role === "owner";
      return owner
        ? [{ userId: ME.id, role: "owner", name: myName }]
        : [{ userId: "alex", role: "owner", name: null }, { userId: ME.id, role: "member", name: myName ?? "Robin" }];
    }, false),
    invites: (home) => net(() => invites.filter((i) => i.home === home), false),

    createHousehold: (name) => net(() => {
      const id = `wohnung${++seq}`;
      households.push({ id, name, role: "owner" });
      return id;
    }),
    renameHousehold: (id, name) => net(() => { households = households.map((h) => (h.id === id ? { ...h, name } : h)); }),
    renameRoom: (room, name) => net(() => { devices = devices.map((d) => (d.id === room.id ? { ...d, name } : d)); }),
    canRegister: () => net(() => !take("not_ready")),
    registerSparrow: (home, sparrow, name, outdoor) => net(() => {
      const hit = take("taken", "full", "limited");
      if (hit === "limited") return { status: "limited" as const, minutes: 12 };
      if (hit === "full") return { status: "full" as const };
      if (hit || sparrow.id === FOREIGN) return { status: "taken" as const };
      const d = devices.find((x) => x.id === sparrow.id);
      if (d && d.home !== home) return { status: "taken" as const };
      if (d) Object.assign(d, { name, outdoor });
      else devices.push({ id: sparrow.id, home, name, outdoor, pairedAt: Date.now(), seen: null, since: null, battery: BATTERIES[devices.filter((x) => x.home === home).length % BATTERIES.length] });
      return { status: "ok" as const };
    }),
    claimPanel: (home, code, name) => net(() => {
      owned(home);
      if (take("panel_limited") || wrong >= 5) {
        wrong = 0; // in der Probe wartet niemand eine Viertelstunde
        return { status: "limited" as const, minutes: 15 };
      }
      // Ein Code gilt nur einmal. Damit man mehrere Panels proben kann, zeigt hier jedes denselben
      if (take("panel_code") || code.replace(/[^a-z0-9]/gi, "").toUpperCase() !== PROBE_PANEL.replace(" ", "")) {
        wrong++;
        return { status: "unknown" as const };
      }
      const id = `panel${++seq}`;
      const device = showing ?? PANELS.find((p) => !claimed.has(p));
      if (device) claimed.set(device, id);
      showing = null;
      panels.push({ id, home, name, pairedAt: new Date().toISOString(), imageAt: null, battery: 87, layout: 1, rooms: [], latest: null });
      return { status: "ok" as const, id };
    }),
    setPanel: (id, layout, rooms) => net(() => {
      owned(homeOf(id));
      panels = panels.map((p) => (p.id === id ? { ...p, layout, rooms } : p));
    }),
    setWeatherPlace: (home, place) => net(() => {
      owned(home);
      places[home] = place.name;
    }),
    updateDevice: (id, name, outdoor) => net(() => {
      devices = devices.map((d) => (d.id === id ? { ...d, name, outdoor } : d));
      panels = panels.map((p) => (p.id === id ? { ...p, name } : p));
    }),
    canRemove: async () => true, // in der Probe ist alles neu
    removeDevice: (id) => net(() => {
      owned(homeOf(id));
      devices = devices.filter((d) => d.id !== id);
      panels = panels.filter((p) => p.id !== id);
    }),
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
        { id: "a1", home: "alex", name: "Wohnzimmer", outdoor: false, pairedAt: from, seen: from, since: from, battery: { pct: 71, volt: 3.92 } },
        { id: "a2", home: "alex", name: "Balkon", outdoor: true, pairedAt: from, seen: from, since: from },
      );
      panels.push({ id: "a3", home: "alex", name: "Flur", pairedAt: new Date(from).toISOString(), imageAt: null, battery: 64, layout: 1, rooms: ["a1", "a2"], latest: null });
      places.alex = "Beispielhausen";
      garden.seed("alex", "normal", "alex");
      return { status: "ok" as const, household_id: "alex" };
    }),
    setMyName: (_home, name) => net(() => { myName = name; }),
    removeMember: () => net(() => {}),
    leaveHousehold: (id) => net(() => {
      households = households.filter((h) => h.id !== id);
      devices = devices.filter((d) => d.home !== id);
      panels = panels.filter((p) => p.home !== id);
      garden.drop(id);
    }),
    deleteAccount: () => net(() => {
      user = null;
      households = [];
      devices = [];
      panels = [];
      invites = [];
      garden.reset();
      emit();
    }),
  };

  const state = async () => {
    await wait(300);
    const hit = take("bt_off", "bt_denied");
    return hit === "bt_off" ? "off" as const : hit ? "denied" as const : "on" as const;
  };
  const seek = async (names: () => string[]) => {
    await wait(1800);
    if (take("not_found")) throw new RadioError("not_found");
    return names().sort();
  };
  /** Ein Gerät in der Einrichtung. done: was nach dem Beenden passiert. quiet: Es blieb bei server_unreachable. */
  async function dial<I>(info: () => I, done: (quiet: boolean) => void): Promise<Link<I>> {
    await wait(1500);
    if (take("update")) throw new RadioError("update");
    let open = true;
    let status: LinkStatus = "waiting";
    const tick = async (ms: number) => {
      await wait(ms);
      if (!open) throw new RadioError("lost");
    };
    /** So geht der laufende Versuch weiter: ein Zustand je Nachfrage. */
    let ahead: LinkStatus[] = [];
    return {
      async info() {
        await tick(200);
        return info();
      },
      async scan() {
        await tick(1500);
        return take("no_nets") ? [] : NETS;
      },
      async join(network, password) {
        await tick(300);
        if (status !== "waiting" && status !== "wrong_password" && status !== "network_not_found") return false;
        status = "connecting";
        const bad = network.sec === "wpa" && password.length < 8;
        const hit = bad ? "password" : take("lost", "expired", "password", "wifi_gone", "wifi_failed", "no_internet", "server_unreachable", "unknown");
        if (hit === "lost" || hit === "expired") open = false;
        if (hit === "expired") setFault("not_found"); // ohne geöffnete Einrichtung ist es auch nicht mehr zu sehen
        ahead = hit === "password" ? ["connecting", "wrong_password"]
          : hit === "wifi_gone" ? ["connecting", "network_not_found"]
          : hit === "wifi_failed" ? ["connecting", "wifi_failed"]
          : hit === "no_internet" || hit === "server_unreachable" || hit === "unknown" ? ["connecting", "checking", hit]
          : ["connecting", "checking", "online"];
        return true;
      },
      async status() {
        await tick(100);
        status = ahead.shift() ?? status;
        return status;
      },
      async end(how) {
        await tick(100);
        if (how === "done") done(status === "server_unreachable");
        open = false;
      },
      close() {
        // Wie die Firmware vor 1.1.1: meldet server_unreachable und kommt nach der Einrichtung doch durch
        if (open && status === "server_unreachable") done(true);
        open = false;
      },
    };
  }

  const radio: SparrowRadio = {
    state,
    search: () => seek(() => {
      // Alle eingerichteten und zwei neue, damit man wirklich nach dem Namen wählen muss
      const set = SPARROWS.filter((n) => devices.some((d) => d.id === n && d.seen !== null));
      const fresh = SPARROWS.filter((n) => !set.includes(n)).slice(0, 2);
      return [...set, ...fresh, ...(fault === "foreign" ? [FOREIGN] : [])];
    }),
    async connect(name) {
      const link = await dial(() => ({ id: name, name, secretHash: "0".repeat(64) }), (quiet) => {
        const d = devices.find((x) => x.id === name);
        if (!d) return;
        d.seen ??= Date.now() + (take("slow") ? 90_000 : 15_000);
        d.since ??= take("no_values") || quiet ? d.seen + 300_000 : d.seen;
      });
      if (name === FOREIGN) take("foreign");
      return link;
    },
  };

  const panelRadio: PanelRadio = {
    state,
    search: () => seek(() => [...PANELS]),
    connect: (name) => dial(() => ({ name, paired: !!take("panel_paired") || claimed.has(name) }), () => {
      // Wie das echte: Dass es entfernt wurde, erfährt es erst jetzt vom Server
      if (!panels.some((p) => p.id === claimed.get(name))) {
        claimed.delete(name);
        showing = name;
      }
    }),
  };

  return {
    api,
    radio,
    panelRadio,
    wifi,
    setFault,
    fault: () => fault,
    watch: (l: () => void) => { watchers.add(l); return () => { watchers.delete(l); }; },
  };
}
