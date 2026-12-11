import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Button, Card, ErrorText, Field, Icon, Row, Screen } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { cleanName, NAME_MAX } from "@/lib/inviteText";
import { useStore } from "@/lib/store";
import { color, space } from "@/lib/theme";

export default function Switch() {
  const { api } = useBackend();
  const router = useRouter();
  const { households, household, select } = useStore();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const clean = cleanName(name);

  const pick = (id: string) => {
    select(id);
    router.dismissTo("/");
  };
  async function create() {
    if (!clean) return;
    setBusy(true);
    setError("");
    try {
      pick(await api.createHousehold(clean));
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  return (
    <Screen title="Deine Haushalte" modal>
      <Card>
        {households?.map((h, i) => (
          <Row key={h.id} first={i === 0} title={h.name} detail={h.role === "owner" ? "Besitzer" : "Mitglied"} onPress={() => pick(h.id)}
            label={h.id === household?.id ? `${h.name}, ausgewählt` : h.name}
            right={h.id === household?.id && <Icon name="check" tint={color.accent} />} />
        ))}
      </Card>
      <View style={{ gap: space.m }}>
        {adding ? (
          <>
            <Field label="Name der Wohnung" value={name} onChangeText={setName} maxLength={NAME_MAX} autoFocus returnKeyType="done" onSubmitEditing={create} />
            <ErrorText>{error}</ErrorText>
            <Button title="Anlegen" onPress={create} loading={busy} disabled={!clean} />
          </>
        ) : (
          <Button title="Neue Wohnung anlegen" kind="quiet" onPress={() => setAdding(true)} />
        )}
        <Button title="Einladung annehmen" kind="quiet" onPress={() => router.replace("/invite")} />
      </View>
    </Screen>
  );
}
