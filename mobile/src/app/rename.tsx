import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Button, ErrorText, Field, Screen } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { cleanName, NAME_MAX } from "@/lib/inviteText";
import { useStore } from "@/lib/store";
import { space } from "@/lib/theme";

export default function Rename() {
  const { api } = useBackend();
  const router = useRouter();
  const { what, id } = useLocalSearchParams<{ what: "household" | "room"; id?: string }>();
  const { household, rooms, refresh } = useStore();
  const room = what === "room" ? rooms?.find((r) => r.id === id) : undefined;
  const before = (what === "room" ? room?.name : household?.name) ?? "";
  const [name, setName] = useState(before);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const clean = cleanName(name);

  async function save() {
    if (!clean) return;
    if (clean === before) return router.back();
    setBusy(true);
    setError("");
    try {
      if (room) await api.renameRoom(room, clean);
      else if (what === "household" && household) await api.renameHousehold(household.id, clean);
      await refresh();
      router.back();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  return (
    <Screen title={what === "room" ? "Raum umbenennen" : "Haushalt umbenennen"} modal>
      <View style={{ gap: space.m }}>
        <Field label="Name" value={name} onChangeText={setName} maxLength={NAME_MAX} autoFocus selectTextOnFocus returnKeyType="done" onSubmitEditing={save} />
        <ErrorText>{error}</ErrorText>
        <Button title="Speichern" onPress={save} loading={busy} disabled={!clean} />
      </View>
    </Screen>
  );
}
