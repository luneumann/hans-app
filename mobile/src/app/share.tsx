import { useRouter } from "expo-router";
import { useState } from "react";
import { Share, View } from "react-native";
import { Button, ErrorText, Field, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { cleanName, inviteMessage, NAME_MAX } from "@/lib/inviteText";
import { useStore } from "@/lib/store";
import { space } from "@/lib/theme";

/** Einladen. Das Geheimnis gibt es nur hier und nur jetzt, deshalb bleibt die Seite nach dem Teilen offen. */
export default function ShareInvite() {
  const { api } = useBackend();
  const router = useRouter();
  const { household } = useStore();
  const [name, setName] = useState("");
  const [invite, setInvite] = useState<{ name: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const clean = cleanName(name);

  const share = (text: string) => Share.share({ message: text }).catch(() => {});

  async function create() {
    if (!clean || !household) return;
    setBusy(true);
    setError("");
    try {
      const { token } = await api.createInvite(household.id, clean);
      const text = inviteMessage(household.name, token);
      setInvite({ name: clean, text });
      share(text);
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  return (
    <Screen title="Einladen" modal>
      {invite ? (
        <View style={{ gap: space.m }}>
          <Text kind="display">Einladung für {invite.name}</Text>
          <Text tone="muted">Sie gilt 48 Stunden und nur für eine Person. Wenn du diese Seite schließt, lässt sie sich nicht noch einmal teilen.</Text>
          <Button title="Teilen" onPress={() => share(invite.text)} />
          <Button title="Fertig" kind="quiet" onPress={() => router.back()} />
        </View>
      ) : (
        <View style={{ gap: space.m }}>
          <Field label="Wen lädst du ein?" value={name} onChangeText={setName} maxLength={NAME_MAX} autoFocus placeholder="Name" returnKeyType="done" onSubmitEditing={create} />
          <Text kind="small" tone="muted">Die Person sieht alle Werte dieser Wohnung, kann aber nichts ändern. Sie braucht ein Konto bei Hans.</Text>
          <ErrorText>{error}</ErrorText>
          <Button title="Einladung erstellen" onPress={create} loading={busy} disabled={!clean} />
        </View>
      )}
    </Screen>
  );
}
