import type { KeyValue } from "../backend";
import { ApiError, OFFLINE_TEXT, toApiError } from "../errors";

/** on: Dieses Handy bekommt Mitteilungen · blocked: Das Handy erlaubt Hans keine */
export type PushState = "on" | "off" | "blocked";

/** Mitteilungen auf diesem Handy, für das angemeldete Konto. */
export interface Push {
  /** Schaut nur nach, fragt nie um Erlaubnis und verschickt nichts */
  state(): Promise<PushState>;
  /** Fragt um Erlaubnis, falls noch offen. Wirft einen ApiError mit einem Satz zum Zeigen */
  turnOn(): Promise<PushState>;
  turnOff(): Promise<void>;
}

/** Was das Handy dafür kann. Echt: phone.ts */
export type Phone = {
  platform: "ios" | "android";
  /** open: noch nie gefragt, oder es darf noch einmal gefragt werden */
  permission(): Promise<"granted" | "open" | "denied">;
  ask(): Promise<boolean>;
  /** Empfänger-Kennung von Expo. Wirft, wenn der Build keine Zugangsdaten für Mitteilungen hat */
  token(): Promise<string>;
  /** Macht die Kennung auf dem Handy ungültig. Wirkt auch, wenn der Server gerade nicht erreichbar ist */
  release(): Promise<void>;
};
export type Recipients = { register(token: string, platform: "ios" | "android"): Promise<void>; unregister(token: string): Promise<void> };

const KEY = "hans.push";
/** token null: gewünscht, aber gerade nicht angemeldet, weil das Handy es verbietet */
type Saved = { user: string; token: string | null };

export const NOT_READY = "Diese Version von Hans kann auf diesem Handy noch keine Mitteilungen empfangen.";
const TOKEN_MS = 20_000;
/** So lange hält ein schlechtes Netz das Abmelden höchstens auf */
const LEAVE_MS = 4_000;

function within<T>(job: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([job, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("timeout")), ms); })]).finally(() => clearTimeout(timer));
}

/**
 * Merkt sich je Handy, ob und für welches Konto es angemeldet ist. Ohne eingeschalteten Schalter wird weder nach
 * Erlaubnis gefragt noch Expo oder der Server angesprochen.
 */
export function createPush(phone: Phone, server: Recipients, kv: KeyValue) {
  let user: string | null | undefined; // undefined: noch unbekannt
  // Eins nach dem anderen, sonst meldet ein Abmelden ab, was ein Einschalten gerade erst anmeldet
  let last: Promise<unknown> = Promise.resolve();
  const queue = <T>(job: () => Promise<T>): Promise<T> => {
    const run = last.then(job);
    last = run.catch(() => {});
    return run;
  };

  async function read(): Promise<Saved | null> {
    try {
      const s = JSON.parse((await kv.getItem(KEY)) ?? "null") as Saved | null;
      return s && typeof s.user === "string" ? s : null;
    } catch {
      return null;
    }
  }
  const write = (s: Saved) => kv.setItem(KEY, JSON.stringify(s));

  /** Erst beim Server, dann auf dem Handy. Eins von beiden genügt, damit nichts mehr ankommt. */
  async function drop(s: Saved, ms: number) {
    const told = s.token === null || await within(server.unregister(s.token), ms).then(() => true, () => false);
    const released = await within(phone.release(), ms).then(() => true, () => false);
    if (!told && !released) throw new ApiError("offline", OFFLINE_TEXT);
    await kv.removeItem(KEY);
  }

  /** Meldet neu an, falls sich die Kennung geändert hat oder der Server sie vergessen hat. Still, der nächste Start versucht es wieder. */
  async function renew(s: Saved) {
    if ((await phone.permission()) !== "granted") {
      if (s.token) await server.unregister(s.token);
      return write({ ...s, token: null });
    }
    const token = await within(phone.token(), TOKEN_MS);
    if (user !== s.user) return;
    await server.register(token, phone.platform);
    if (s.token && s.token !== token) await server.unregister(s.token);
    await write({ ...s, token });
  }

  const push: Push = {
    state: () => queue(async () => {
      const s = await read();
      if (!s || s.user !== user) return "off";
      if ((await phone.permission()) !== "granted") return "blocked";
      // In den Einstellungen wieder erlaubt
      if (!s.token) await renew(s).catch(() => {});
      return (await read())?.token ? "on" : "off";
    }),
    turnOn: () => queue(async () => {
      const me = user;
      if (!me) return "off";
      const allowed = await phone.permission();
      if (allowed === "denied" || (allowed === "open" && !(await phone.ask()))) {
        // Der Wunsch bleibt: Wer Mitteilungen danach in den Einstellungen erlaubt, ist fertig
        await write({ user: me, token: null });
        return "blocked";
      }
      let token: string;
      try {
        token = await within(phone.token(), TOKEN_MS);
      } catch (e) {
        throw (e as { code?: string })?.code === "ERR_NOTIFICATIONS_NETWORK_ERROR" ? new ApiError("offline", OFFLINE_TEXT) : new ApiError("other", NOT_READY);
      }
      if (user !== me) return "off"; // währenddessen abgemeldet
      try {
        await server.register(token, phone.platform);
      } catch (e) {
        throw toApiError(e);
      }
      await write({ user: me, token });
      return "on";
    }),
    turnOff: () => queue(async () => {
      const s = await read();
      if (s) await drop(s, 15_000);
    }),
  };

  return {
    ...push,
    /** Wer ist angemeldet? null: niemand. Darf beliebig oft kommen, hält nichts auf. */
    as(id: string | null) {
      if (id === user) return;
      user = id;
      queue(async () => {
        const s = await read();
        if (!s) return;
        if (s.user === id) await renew(s);
        else if (user === id) {
          // Sitzung von außen beendet: Beim Server geht es nicht mehr, auf dem Handy schon. Scheitert es, versucht es der nächste Start
          await within(phone.release(), LEAVE_MS);
          await kv.removeItem(KEY);
        }
      }).catch(() => {});
    },
    /** Vor dem Abmelden, solange die Sitzung noch gilt. Wirft nie. */
    leave: () => within(queue(async () => {
      const s = await read();
      if (s) await drop(s, LEAVE_MS);
    }), 2 * LEAVE_MS + 1_000).catch(() => {}),
  };
}
export type RealPush = ReturnType<typeof createPush>;

/** Für Demo und Probe: nur ein Schalter im Arbeitsspeicher. Fragt nichts, meldet nichts an. */
export function pretendPush(wait: () => Promise<void> = () => new Promise((r) => setTimeout(r, 350))): Push {
  let on = false;
  return {
    state: async () => (on ? "on" : "off"),
    turnOn: async () => { await wait(); on = true; return "on"; },
    turnOff: async () => { await wait(); on = false; },
  };
}
