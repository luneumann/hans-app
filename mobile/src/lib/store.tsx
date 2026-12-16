import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import type { Household, User } from "./api";
import { useBackend } from "./backend";
import { toApiError, type ApiError } from "./errors";
import { measuringPanels } from "./panel/panel";
import type { Room } from "./readings";

const CACHE = "hans.cache";
const EVERY = 60_000;

type Saved = { userId: string; selected: string | null; households: Household[] | null; rooms: Record<string, Room[]>; panels?: Record<string, Room[]> };
const empty = (userId: string): Saved => ({ userId, selected: null, households: null, rooms: {} });

type Store = {
  /** undefined = noch unbekannt */
  user: User | null | undefined;
  households: Household[] | null;
  household: Household | null;
  /** Nur Sparrows */
  rooms: Room[] | null;
  /** Panels, die selbst messen. Getrennt, damit sie nie in die Raumwahl geraten. */
  panels: Room[];
  error: ApiError | null;
  /** Uhr für „vor 5 Min.“, tickt mit */
  now: number;
  refresh: () => Promise<void>;
  select: (id: string) => void;
};

const Ctx = createContext<Store>(null as unknown as Store);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const { api, cache } = useBackend();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [now, setNow] = useState(Date.now());
  const savedRef = useRef<Saved | null>(null);
  const run = useRef(0); // nur die jüngste Abfrage darf schreiben

  const put = useCallback((s: Saved | null) => {
    savedRef.current = s;
    setSaved(s);
    const done = s ? cache.setItem(CACHE, JSON.stringify(s)) : cache.removeItem(CACHE);
    done.catch(() => {});
  }, [cache]);

  useEffect(() => api.onUser((u) => setUser((old) => (old && u && old.id === u.id ? old : u))), [api]);

  const refresh = useCallback(async () => {
    const base = savedRef.current;
    if (!base) return;
    const me = ++run.current;
    const ok = () => me === run.current;
    try {
      const households = await api.households(base.userId);
      if (!ok()) return;
      const selected = households.some((h) => h.id === savedRef.current!.selected) ? savedRef.current!.selected : households[0]?.id ?? null;
      // Werte von Haushalten, zu denen man nicht mehr gehört, sofort vergessen
      const mine = <T,>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([id]) => households.some((h) => h.id === id)));
      put({ ...savedRef.current!, households, selected, rooms: mine(savedRef.current!.rooms), panels: mine(savedRef.current!.panels ?? {}) });
      if (selected) {
        // Scheitern nur die Panels, bleiben die Räume trotzdem aktuell. Den Fehler zeigt die Seite „Haushalt“
        const [list, panels] = await Promise.all([api.rooms(selected), api.panels(selected).catch(() => null)]);
        if (!ok()) return;
        const s = savedRef.current!;
        put({ ...s, rooms: { ...s.rooms, [selected]: list }, panels: panels ? { ...s.panels, [selected]: measuringPanels(panels) } : s.panels });
      }
      setError(null);
    } catch (e) {
      if (ok()) setError(toApiError(e));
    }
    if (ok()) setNow(Date.now());
  }, [api, put]);

  // Anmelden: letzten Stand dieses Kontos zeigen, dann neu laden. Abmelden: alles vergessen.
  useEffect(() => {
    if (user === undefined) return;
    let alive = true;
    run.current++;
    setError(null);
    if (!user) {
      put(null);
      return;
    }
    (async () => {
      let s: Saved | null = null;
      try {
        s = JSON.parse((await cache.getItem(CACHE)) ?? "null");
      } catch {}
      if (!alive) return;
      put(s?.userId === user.id ? s : empty(user.id));
      refresh();
    })();
    return () => { alive = false; };
  }, [user, cache, put, refresh]);

  useEffect(() => {
    if (!user) return;
    const tick = () => {
      if (AppState.currentState !== "active") return;
      setNow(Date.now());
      refresh();
    };
    const timer = setInterval(tick, EVERY);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") tick(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [user, refresh]);

  const select = useCallback((id: string) => {
    if (!savedRef.current) return;
    put({ ...savedRef.current, selected: id });
    refresh();
  }, [put, refresh]);

  const value = useMemo<Store>(() => {
    const households = saved?.households ?? null;
    const household = households?.find((h) => h.id === saved?.selected) ?? null;
    return { user, households, household, rooms: household ? saved?.rooms[household.id] ?? null : null, panels: (household && saved?.panels?.[household.id]) ?? [], error, now, refresh, select };
  }, [user, saved, error, now, refresh, select]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
