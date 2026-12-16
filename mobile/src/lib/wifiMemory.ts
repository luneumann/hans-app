import type { KV } from "./chunkedStore";

export const WIFI = "hans.wifi";
const MAX = 1800; // der Schlüsselbund verspricht nur 2048 Byte je Eintrag, das reicht für viele Netze

/** Merkt sich WLAN-Passwörter für das nächste Gerät. Wirft nie: Geht etwas nicht, gibt es nur keinen Vorschlag. */
export type WifiMemory = {
  /** Wer ist angemeldet? null vergisst alles, ein anderes Konto auch. */
  as(user: string | null): Promise<void>;
  find(ssid: string): Promise<string | null>;
  keep(ssid: string, password: string): Promise<void>;
  drop(ssid: string): Promise<void>;
};

/** nets: [WLAN-Name, Passwort], das jüngste zuletzt */
type Saved = { user: string; nets: [string, string][] };

/**
 * Alles liegt in einem einzigen Eintrag: Schlüsselnamen erlauben keine Leerzeichen, Umlaute oder Emojis, und
 * Löschen ist ein einziger Schritt. Das Konto steht mit drin, damit ein anderes es nie zu sehen bekommt.
 */
export function createWifiMemory(kv: KV): WifiMemory {
  let owner: string | null = null;
  let doomed = false; // Löschen steht noch aus. Scheitert es, kommt es vor jedem weiteren Zugriff dran
  let queue: Promise<unknown> = Promise.resolve();

  const run = <T>(job: () => Promise<T>, otherwise: T): Promise<T> => {
    const next = queue.then(async () => {
      if (doomed) {
        await kv.del(WIFI);
        doomed = false;
      }
      return job();
    }).catch(() => otherwise); // absichtlich ohne Meldung, hier geht es um Passwörter
    queue = next;
    return next;
  };
  async function read(): Promise<Saved | null> {
    const text = await kv.get(WIFI);
    try {
      const s = JSON.parse(text ?? "null") as Saved | null;
      return s && Array.isArray(s.nets) ? s : null;
    } catch {
      return null;
    }
  }
  /** Nur für das Konto, das beim Aufruf angemeldet war und es noch ist. */
  const mine = <T>(job: (me: string, nets: Saved["nets"]) => Promise<T>, otherwise: T): Promise<T> => {
    const me = owner;
    if (!me) return Promise.resolve(otherwise);
    return run(async () => {
      if (me !== owner) return otherwise;
      const saved = await read();
      return job(me, saved?.user === me ? saved.nets : []);
    }, otherwise);
  };

  return {
    as(user) {
      if (user && user === owner) return Promise.resolve();
      owner = user;
      if (!user) doomed = true;
      return run(async () => {
        if (user && (await kv.get(WIFI)) !== null && (await read())?.user !== user) await kv.del(WIFI);
      }, undefined);
    },
    find: (ssid) => mine(async (_, nets) => nets.find(([s]) => s === ssid)?.[1] ?? null, null),
    keep: (ssid, password) => mine(async (user, old) => {
      if (!ssid || !password) return;
      const nets = [...old.filter(([s]) => s !== ssid), [ssid, password] as [string, string]];
      const text = () => JSON.stringify({ user, nets });
      while (nets.length > 1 && encodeURIComponent(text()).length > MAX) nets.shift(); // die ältesten zuerst
      await kv.set(WIFI, text());
    }, undefined),
    drop: (ssid) => mine(async (user, nets) => {
      const rest = nets.filter(([s]) => s !== ssid);
      if (rest.length === nets.length) return;
      if (rest.length) await kv.set(WIFI, JSON.stringify({ user, nets: rest }));
      else await kv.del(WIFI);
    }, undefined),
  };
}

/** Nur im Arbeitsspeicher, für die Probe. */
export function memoryKV(map = new Map<string, string>()): KV {
  return {
    get: async (k) => map.get(k) ?? null,
    set: async (k, v) => { map.set(k, v); },
    del: async (k) => { map.delete(k); },
  };
}

/**
 * Das Passwortfeld. Ein gemerktes Passwort steht nie als Text darin, dort sind nur Punkte zu sehen. Wer tippt,
 * fängt neu an. So kann „Passwort zeigen“ nur verraten, was gerade getippt wurde.
 */
export function passwordField(typed: string, saved?: string) {
  const remembered = !typed && !!saved;
  return {
    remembered,
    password: remembered ? saved! : typed,
    canJoin: remembered || (typed.length >= 8 && typed.length <= 63),
    canShow: !remembered,
  };
}
