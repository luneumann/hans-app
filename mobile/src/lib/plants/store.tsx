import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Alert, AppState } from "react-native";
import type { Member } from "../api";
import { useBackend } from "../backend";
import { errorText, toApiError, type ApiError } from "../errors";
import { useStore } from "../store";
import { isDue, type LogKind, type Plant, type PlantsData } from "./plants";
import { createUrls } from "./urls";

const CACHE = "hans.plants";
const EVERY = 60_000;
/** So lange zeigt die Übersicht einen Haken zum Zurücknehmen, danach den nächsten Termin. */
export const UNDO_MS = 10 * 60_000;

type Home = { data: PlantsData; members: Member[] };
type Saved = {
  userId: string;
  /** Die Datenbank kennt Pflanzen. Vorher erscheint der Bereich nicht. */
  ready: boolean;
  homes: Record<string, Home>;
  /** Fotos und Artnamen dürfen zum Bestimmen an Anthropic */
  consent: boolean;
  /** In diesen Haushalten wurde schon nach dem eigenen Namen gefragt */
  nameAsked: string[];
};
const empty = (userId: string): Saved => ({ userId, ready: false, homes: {}, consent: false, nameAsked: [] });
type Done = { at: number; ids: Promise<string[]> };

type Plants = {
  available: boolean;
  data: PlantsData | null;
  members: Member[];
  myName: string | null;
  error: ApiError | null;
  consent: boolean;
  setConsent(on: boolean): void;
  refresh(): Promise<void>;
  /** Gerade gegossen und noch zurückzunehmen */
  watered(plantId: string): boolean;
  /** Heute dran und noch nicht abgehakt */
  thirsty: Plant[];
  /** Trägt ein und lädt neu. null: hat nicht geklappt, die Meldung stand schon da. */
  log(plantIds: string[], kind: Exclude<LogKind, "note">): Promise<string[] | null>;
  /** Nimmt das Gießen zurück */
  unwater(plantIds: string[]): Promise<void>;
  /** Mit plantId verschwindet auch der Haken in der Übersicht, wenn er zu diesem Eintrag gehört */
  undo(logIds: string[], plantId?: string): Promise<boolean>;
  /** Fragt einmal nach dem eigenen Namen, sobald noch jemand im Haushalt ist */
  askName(): void;
  photoUrl(path: string): Promise<string | null>;
};
const Ctx = createContext<Plants>(null as unknown as Plants);
export const usePlants = () => useContext(Ctx);

export function PlantsProvider({ children }: { children: ReactNode }) {
  const { api, cache, probe } = useBackend();
  const { user, household, now } = useStore();
  const router = useRouter();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [done, setDone] = useState<Record<string, Done>>({});
  const ref = useRef<Saved | null>(null);
  const run = useRef(0);
  const uid = user === undefined ? undefined : user?.id ?? null;
  const hid = household?.id;
  const photoUrl = useMemo(() => createUrls((paths) => api.photoUrls(paths)), [api]);

  const put = useCallback((s: Saved | null) => {
    ref.current = s;
    setSaved(s);
    (s ? cache.setItem(CACHE, JSON.stringify(s)) : cache.removeItem(CACHE)).catch(() => {});
  }, [cache]);
  const change = useCallback((part: Partial<Saved>) => { if (ref.current) put({ ...ref.current, ...part }); }, [put]);

  useEffect(() => {
    if (uid === undefined) return;
    let alive = true;
    run.current++;
    setDone({});
    setError(null);
    if (!uid) {
      put(null);
      // Nach dem Abmelden liegen auch keine Bilder mehr auf dem Handy. Die Probe hat keine eigenen
      if (!probe) Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => {});
      return;
    }
    (async () => {
      let s: Saved | null = null;
      try { s = JSON.parse((await cache.getItem(CACHE)) ?? "null"); } catch {}
      if (alive) put(s?.userId === uid ? { ...empty(uid), ...s } : empty(uid));
    })();
    return () => { alive = false; };
  }, [uid, cache, probe, put]);

  const loaded = saved?.userId === uid && !!uid;
  const refresh = useCallback(async () => {
    if (!hid || !loaded) return;
    const me = ++run.current;
    try {
      // Scheitern nur die Personen, fehlen höchstens Namen im Logbuch
      const [data, members] = await Promise.all([api.plants(hid), api.members(hid).catch(() => null)]);
      if (me !== run.current || !ref.current) return;
      const before = ref.current.homes[hid];
      change({ ready: true, homes: { ...ref.current.homes, [hid]: { data, members: members ?? before?.members ?? [] } } });
      setError(null);
    } catch (e) {
      if (me !== run.current) return;
      const err = toApiError(e);
      if (err.kind === "setup") change({ ready: false });
      setError(err);
    }
  }, [api, hid, loaded, change]);

  useEffect(() => {
    setDone({});
    setError(null);
    refresh();
    const tick = () => { if (AppState.currentState === "active") refresh(); };
    const timer = setInterval(tick, EVERY);
    const sub = AppState.addEventListener("change", tick);
    return () => { clearInterval(timer); sub.remove(); };
  }, [refresh]);

  const home = hid ? saved?.homes[hid] ?? null : null;
  const data = home?.data ?? null;
  const members = useMemo(() => home?.members ?? [], [home]);

  const log = useCallback<Plants["log"]>(async (ids, kind) => {
    if (!hid) return null;
    const job = api.logPlants(hid, ids, kind);
    job.catch(() => {});
    const forget = () => setDone((d) => Object.fromEntries(Object.entries(d).filter(([, x]) => x.ids !== job)));
    if (kind === "watered") setDone((d) => ({ ...d, ...Object.fromEntries(ids.map((id) => [id, { at: Date.now(), ids: job }])) }));
    try {
      const logs = await job;
      await refresh();
      return logs;
    } catch (e) {
      forget();
      Alert.alert("Nicht eingetragen", errorText(e));
      refresh();
      return null;
    }
  }, [api, hid, refresh]);

  const undo = useCallback(async (logIds: string[], plantId?: string) => {
    try {
      await api.undoLog(logIds);
    } catch (e) {
      Alert.alert("Nicht zurückgenommen", errorText(e));
      return false;
    }
    const tick = plantId ? done[plantId] : undefined;
    if (tick && (await tick.ids.catch(() => [])).some((id) => logIds.includes(id))) {
      setDone((d) => Object.fromEntries(Object.entries(d).filter(([id, x]) => id !== plantId || x !== tick)));
    }
    await refresh();
    return true;
  }, [api, done, refresh]);

  const unwater = useCallback(async (plantIds: string[]) => {
    const gone = Object.fromEntries(plantIds.flatMap((id) => (done[id] ? [[id, done[id]]] : [])));
    setDone((d) => Object.fromEntries(Object.entries(d).filter(([id]) => !gone[id])));
    const back = () => setDone((d) => ({ ...gone, ...d }));
    try {
      const logs = (await Promise.all(Object.entries(gone).map(async ([plant, d]) => {
        const ids = await d.ids;
        if (ids.length === 1) return ids;
        // Bei „Alle gegossen“ sagt die Antwort nicht, welcher Eintrag zu welcher Pflanze gehört
        return (await api.plantLog(plant)).filter((l) => ids.includes(l.id)).map((l) => l.id);
      }))).flat();
      if (logs.length && !(await undo(logs))) back();
    } catch (e) {
      back();
      Alert.alert("Nicht zurückgenommen", errorText(e));
    }
  }, [api, done, undo]);

  const myName = members.find((m) => m.userId === uid)?.name ?? null;
  const askName = useCallback(() => {
    const s = ref.current;
    if (!hid || !s || myName || members.length < 2 || s.nameAsked.includes(hid)) return;
    change({ nameAsked: [...s.nameAsked, hid] });
    router.push("/my-name");
  }, [hid, myName, members, change, router]);

  const value = useMemo<Plants>(() => {
    const watered = (id: string) => !!done[id] && Math.max(now, Date.now()) - done[id].at < UNDO_MS;
    return {
      available: !!saved?.ready && !!household, data, members, myName, error, consent: !!saved?.consent, setConsent: (consent) => change({ consent }),
      refresh, watered, thirsty: data?.plants.filter((p) => isDue(p, now) && !watered(p.id)) ?? [], log, unwater, undo, askName, photoUrl,
    };
  }, [saved, household, data, members, myName, error, done, now, refresh, log, unwater, undo, askName, photoUrl, change]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
