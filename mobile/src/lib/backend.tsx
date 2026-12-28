import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext } from "react";
import type { Api } from "./api";
import * as pending from "./pending";
import type { Probe } from "./probe";
import { pretendPush, type Push } from "./push/push";
import type { WifiMemory } from "./wifiMemory";
import type { PanelRadio, SparrowRadio } from "./setup/radio";

/** Demo-Daten gibt es nur in der Entwicklung, in fertigen Builds sind sie immer aus. */
export const isDemo: boolean = __DEV__ && process.env.EXPO_PUBLIC_DEMO === "1";

export type KeyValue = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** Alles, woran die Bildschirme Daten holen. Es gibt genau zwei: die echte und die Probe. */
export type Backend = {
  api: Api;
  /** letzter Stand für den Start ohne Netz */
  cache: KeyValue;
  pending: { savePending(token: string): Promise<void>; clearPending(): Promise<void>; pendingInvite(): Promise<string | null> };
  /** Verbindung zum Sparrow. null (Demo): kein Einrichten, dann zeigt die App dafür keinen Knopf. */
  radio: SparrowRadio | null;
  /** Verbindung zum Panel. null (Demo): Das Einrichten beginnt beim Code. */
  panelRadio: PanelRadio | null;
  /** Gemerkte WLAN-Passwörter, für Sparrow und Panel dieselben. null (Demo): kein Vorschlag. */
  wifi: WifiMemory | null;
  /** Mitteilungen auf diesem Handy. Demo und Probe tun nur so und melden keinen Empfänger an. */
  push: Push;
  probe: Probe | null;
};

/* eslint-disable @typescript-eslint/no-require-imports */
export const realBackend: Backend = {
  api: isDemo
    ? (require("./api.demo") as typeof import("./api.demo")).demoApi
    : (require("./api.supabase") as typeof import("./api.supabase")).supabaseApi,
  cache: AsyncStorage,
  pending,
  radio: isDemo ? null : (require("./setup/bluetooth") as typeof import("./setup/bluetooth")).bluetooth,
  panelRadio: isDemo ? null : (require("./setup/bluetooth") as typeof import("./setup/bluetooth")).panelBluetooth,
  wifi: isDemo ? null : (require("./api.supabase") as typeof import("./api.supabase")).wifiMemory,
  push: isDemo ? pretendPush() : (require("./api.supabase") as typeof import("./api.supabase")).push,
  probe: null,
};

/** Die Probe bekommt nichts Echtes in die Hand: weder Server noch Sitzung noch Speicher. */
export function probeBackend(probe: Probe): Backend {
  const memory = new Map<string, string>();
  let token: string | null = null;
  return {
    api: probe.api,
    radio: probe.radio,
    panelRadio: probe.panelRadio,
    wifi: probe.wifi,
    push: pretendPush(),
    probe,
    cache: {
      getItem: async (k) => memory.get(k) ?? null,
      setItem: async (k, v) => { memory.set(k, v); },
      removeItem: async (k) => { memory.delete(k); },
    },
    pending: {
      savePending: async (t) => { token = t; },
      clearPending: async () => { token = null; },
      pendingInvite: async () => token,
    },
  };
}

export type Mode = Backend & { startProbe(): void; endProbe(): void };
const Ctx = createContext<Mode>(null as unknown as Mode);
export const BackendProvider = Ctx.Provider;
export const useBackend = () => useContext(Ctx);
