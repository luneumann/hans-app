import type { Api } from "./api";

/** Demo-Daten gibt es nur in der Entwicklung, in fertigen Builds sind sie immer aus. */
export const isDemo: boolean = __DEV__ && process.env.EXPO_PUBLIC_DEMO === "1";

/* eslint-disable @typescript-eslint/no-require-imports */
export const api: Api = isDemo
  ? (require("./api.demo") as typeof import("./api.demo")).demoApi
  : (require("./api.supabase") as typeof import("./api.supabase")).supabaseApi;
