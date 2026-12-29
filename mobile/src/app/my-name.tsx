import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Button, ErrorText, Field, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { cleanName, NAME_MAX } from "@/lib/inviteText";
import { usePlants } from "@/lib/plants/store";
import { MY_NAME } from "@/lib/plants/texts";
import { useStore } from "@/lib/store";
import { space } from "@/lib/theme";

export default function MyName() {
  const router = useRouter();
  const { api } = useBackend();
  const { household } = useStore();
  const { myName, refresh } = usePlants();
  const [name, setName] = useState(myName ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const clean = cleanName(name);

  async function save() {
    if (!clean || !household || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.setMyName(household.id, clean);
      await refresh();
      router.back();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <Screen title="Dein Name" modal>
      <View style={{ gap: space.s }}>
        <Text kind="display" accessibilityRole="header">{MY_NAME}</Text>
        <Text tone="muted">So steht es im Logbuch, wenn du gießt.</Text>
      </View>
      <View style={{ gap: space.m }}>
        <Field label="Name" value={name} onChangeText={setName} maxLength={NAME_MAX} autoFocus autoComplete="given-name" returnKeyType="done" onSubmitEditing={save} />
        <ErrorText>{error}</ErrorText>
        <Button title="Speichern" onPress={save} loading={busy} disabled={!clean} />
        {!myName && <Button title="Später" kind="quiet" onPress={() => router.back()} />}
      </View>
    </Screen>
  );
}
