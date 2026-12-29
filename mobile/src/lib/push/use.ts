import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { useBackend } from "../backend";
import { errorText } from "../errors";
import type { PushState } from "./push";

/** Zustand des Schalters „Auf diesem Handy“. null: noch unbekannt. Schaut nach jeder Rückkehr aus den Einstellungen neu nach. */
export function usePush() {
  const { push } = useBackend();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const look = useCallback(() => { push.state().then(setState, () => setState("off")); }, [push]);
  useFocusEffect(look);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") look(); });
    return () => sub.remove();
  }, [look]);

  async function set(on: boolean) {
    setBusy(true);
    setError("");
    try {
      if (on) setState(await push.turnOn());
      else { await push.turnOff(); setState("off"); }
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }
  return { state, busy, error, set };
}
