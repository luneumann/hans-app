import { useState } from "react";
import { View } from "react-native";
import { Button, ErrorText, Field, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { space } from "@/lib/theme";

const WORD = "LÖSCHEN";

export default function DeleteAccount() {
  const { api } = useBackend();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await api.deleteAccount(); // danach wechselt das Layout zur Anmeldung
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Screen title="Konto löschen" modal>
      <View style={{ gap: space.m }}>
        <Text kind="display">Das lässt sich nicht rückgängig machen.</Text>
        <Text>Dein Konto wird gelöscht.</Text>
        <Text>Haushalte, in denen nur du bist, werden mit ihrem ganzen Verlauf gelöscht.</Text>
        <Text>Gehört dir ein Haushalt mit weiteren Mitgliedern, übernimmt ihn das Mitglied, das am längsten dabei ist.</Text>
      </View>
      <View style={{ gap: space.m }}>
        <Field label={`Zum Bestätigen ${WORD} eintippen`} value={text} onChangeText={setText} autoCapitalize="characters" autoCorrect={false} />
        <ErrorText>{error}</ErrorText>
        <Button title="Konto endgültig löschen" kind="danger" onPress={remove} loading={busy} disabled={text.trim().toUpperCase() !== WORD} />
      </View>
    </Screen>
  );
}
