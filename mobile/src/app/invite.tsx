import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Button, ErrorText, Field, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { inviteMessage, parseInvite, redeemText } from "@/lib/inviteText";
import { PROBE_TOKEN } from "@/lib/probe";
import { useStore } from "@/lib/store";
import { space } from "@/lib/theme";

/** Einladung annehmen: per Link (hans://invite?token=…) oder eingefügt. */
export default function InviteScreen() {
  const { api, pending, probe, endProbe } = useBackend();
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const { user, select } = useStore();
  const linked = parseInvite(params.token);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rejected, setRejected] = useState<string | null>(null);
  const token = linked && linked !== rejected ? linked : null;
  const pasted = parseInvite(text);

  useEffect(() => { setError(params.token && !linked ? redeemText("unknown") : ""); }, [params.token, linked]);

  async function redeem(t: string) {
    setBusy(true);
    setError("");
    try {
      const r = await api.redeemInvite(t);
      if ((r.status === "ok" || r.status === "member") && r.household_id) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        select(r.household_id);
        router.dismissTo("/");
        return;
      }
      if (r.status !== "limited") setRejected(t); // wer nur warten muss, darf es gleich nochmal versuchen
      setError(redeemText(r.status, r.minutes));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  // Ein echter Link mitten in der Probe: dort gibt es die Wohnung dazu nicht
  if (probe && linked && linked !== PROBE_TOKEN) {
    return (
      <Screen title="Einladung" modal>
        <View style={{ gap: space.m }}>
          <Text kind="display">Das ist eine echte Einladung</Text>
          <Text tone="muted">Beende die Probe und öffne den Link danach noch einmal.</Text>
          <Button title="Probe beenden" onPress={endProbe} />
        </View>
      </Screen>
    );
  }

  if (!user) {
    return (
      <Screen title="Einladung" modal>
        <View style={{ gap: space.m }}>
          <Text kind="display">{linked ? "Du bist eingeladen" : "Einladung annehmen"}</Text>
          <ErrorText>{error}</ErrorText>
          <Text tone="muted">Melde dich zuerst an. Danach geht es hier weiter.</Text>
          <Button title="Zur Anmeldung" onPress={async () => { if (linked) await pending.savePending(linked); router.dismissTo("/login"); }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title="Einladung" modal>
      {token ? (
        <View style={{ gap: space.m }}>
          <Text kind="display">Du bist eingeladen</Text>
          <Text tone="muted">Jemand teilt die Werte einer Wohnung mit dir.</Text>
          <ErrorText>{error}</ErrorText>
          <Button title="Annehmen" onPress={() => redeem(token)} loading={busy} />
        </View>
      ) : (
        <View style={{ gap: space.m }}>
          <Field label="Nachricht einfügen" value={text} onChangeText={(t) => { setText(t); setError(""); }} placeholder="Ganze Nachricht oder Link" multiline
            autoCapitalize="none" autoCorrect={false} spellCheck={false} style={{ minHeight: 120, maxHeight: 220, textAlignVertical: "top" }} />
          {text.trim() && !pasted ? <Text kind="small" tone="muted">Darin steckt keine Einladung. Kopier am besten die ganze Nachricht.</Text> : null}
          <ErrorText>{error}</ErrorText>
          {probe && !pasted && <Button title="Probe-Einladung einfügen" kind="quiet" onPress={() => { setText(inviteMessage("Bei Alex", PROBE_TOKEN)); setError(""); }} />}
          <Button title="Annehmen" onPress={() => pasted && redeem(pasted)} loading={busy} disabled={!pasted} />
        </View>
      )}
    </Screen>
  );
}
