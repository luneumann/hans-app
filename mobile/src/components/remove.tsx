import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { useStore } from "@/lib/store";
import { space } from "@/lib/theme";
import { Button, ErrorText } from "./ui";

/** Sparrow oder Panel aus dem Haushalt nehmen, mit Rückfrage. `text` sagt, was dabei verloren geht. */
export function RemoveDevice({ id, title, question, text, action }: { id: string; title: string; question: string; text: string; action: string }) {
  const { api } = useBackend();
  const { refresh } = useStore();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
  const ask = () => Alert.alert(question, text, [{ text: "Abbrechen", style: "cancel" }, { text: action, style: "destructive", onPress: remove }]);

  return (
    <View style={{ gap: space.m }}>
      <ErrorText>{error}</ErrorText>
      <Button title={title} kind="quiet" onPress={ask} loading={busy} />
    </View>
  );
}
