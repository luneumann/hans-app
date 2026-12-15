import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { cleanName, NAME_MAX } from "@/lib/inviteText";
import { useStore } from "@/lib/store";
import { space } from "@/lib/theme";
import { Hans } from "./hans";
import { Privacy } from "./privacy";
import { Button, ErrorText, Field, KeyboardRoom, s, Text } from "./ui";

/** Angemeldet, aber noch ohne Haushalt. */
export function Start() {
  const { api, radio } = useBackend();
  const router = useRouter();
  const { refresh } = useStore();
  const [name, setName] = useState("Zuhause");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    const n = cleanName(name);
    if (!n) return;
    setBusy(true);
    setError("");
    try {
      await api.createHousehold(n);
      await refresh();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  return (
    <KeyboardRoom>
      <SafeAreaView style={s.screen}>
        <ScrollView contentContainerStyle={[s.content, { paddingTop: space.xl }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          <View style={{ alignItems: "center", gap: space.m }}>
            <Hans size={130} />
            <Text kind="display" style={{ textAlign: "center" }}>{radio ? "Was hast du?" : "Willkommen bei Hans"}</Text>
          </View>
          {radio ? (
          <View style={{ gap: space.m }}>
            <Button title="Ich habe einen Sparrow" onPress={() => router.push("/setup")} />
            <Button title="Ich habe ein Panel" kind="quiet" onPress={() => router.push("/panel-setup")} />
            <Button title="Ich habe eine Einladung" kind="quiet" onPress={() => router.push("/invite")} />
          </View>
          ) : (
          <View style={{ gap: space.m }}>
            <Field label="Name deiner Wohnung" value={name} onChangeText={setName} maxLength={NAME_MAX} returnKeyType="done" onSubmitEditing={create} />
            <ErrorText>{error}</ErrorText>
            <Button title="Wohnung anlegen" onPress={create} loading={busy} disabled={!cleanName(name)} />
            <Button title="Einladung annehmen" kind="quiet" onPress={() => router.push("/invite")} />
          </View>
          )}
          <Privacy />
          <View style={{ alignItems: "center", gap: space.m }}>
            <Button title="Abmelden" kind="quiet" onPress={() => { api.signOut(); }} />
            {/* Auch ohne Haushalt muss man sein Konto loswerden können. Bestätigt wird auf derselben Seite wie sonst. */}
            <Button title="Konto löschen" kind="quiet" onPress={() => router.push("/delete-account")} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </KeyboardRoom>
  );
}
