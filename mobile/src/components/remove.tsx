import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, View } from "react-native";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { removal, type Removable } from "@/lib/remove";
import { useStore } from "@/lib/store";
import { color, space } from "@/lib/theme";
import { Button, ErrorText, Text } from "./ui";

/** Sparrow oder Panel aus dem Haushalt nehmen, mit Rückfrage. `text` sagt, was dabei verloren geht. */
export function RemoveDevice({ id, kind, title, question, text, action }: { id: string; kind: "sparrow" | "display"; title: string; question: string; text: string; action: string }) {
  const { api } = useBackend();
  const { refresh } = useStore();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [can, setCan] = useState<Removable | undefined>(undefined); // undefined: wird geprüft

  useEffect(() => {
    let alive = true;
    setCan(undefined);
    api.canRemove(id).then((x) => { if (alive) setCan(x); });
    return () => { alive = false; };
  }, [api, id]);

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await api.removeDevice(id);
      router.back(); // erst zurück, sonst stünde hier kurz „gibt es nicht mehr“
      await refresh();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }
  if (can === undefined) return <ActivityIndicator color={color.accent} accessibilityLabel="Lädt" />;
  const { locked, note } = removal(can, kind);
  const hint = note && <Text kind="small" tone="muted" style={{ paddingHorizontal: space.xs }}>{note}</Text>;
  if (locked) return hint;
  const ask = () => Alert.alert(question, note ? `${text}\n\n${note}` : text, [{ text: "Abbrechen", style: "cancel" }, { text: action, style: "destructive", onPress: remove }]);

  return (
    <View style={{ gap: space.m }}>
      {hint}
      <ErrorText>{error}</ErrorText>
      <Button title={title} kind="quiet" onPress={ask} loading={busy} />
    </View>
  );
}
