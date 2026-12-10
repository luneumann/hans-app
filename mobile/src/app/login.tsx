import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Hans } from "@/components/hans";
import { Button, ErrorText, Field, s, Text } from "@/components/ui";
import { api } from "@/lib/backend";
import { pendingInvite } from "@/lib/pending";
import { font, space } from "@/lib/theme";

const WAIT = 60; // Supabase verschickt je Adresse höchstens einen Code pro Minute

export default function Login() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<"send" | "verify" | null>(null);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const [invited, setInvited] = useState(false);

  useFocusEffect(useCallback(() => { pendingInvite().then((t) => setInvited(!!t)); }, []));
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const address = email.trim().toLowerCase();
  const digits = code.replace(/\D/g, "");

  async function act(step: "send" | "verify", job: () => Promise<void>) {
    if (busy) return;
    setBusy(step);
    setError("");
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
  }
  const send = () => act("send", async () => {
    await api.sendCode(address);
    setSent(true);
    setCode("");
    setWait(WAIT);
  });
  // Bei Erfolg wechselt das Layout von selbst zur Übersicht
  const verify = () => act("verify", () => api.verifyCode(address, digits));

  const valid = /^\S+@\S+\.\S+$/.test(address);

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={[s.content, { flexGrow: 1, justifyContent: "center" }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={{ alignItems: "center", gap: space.m }}>
          <Hans size={sent ? 100 : 160} />
          <Text kind="display" accessibilityRole="header">Hans</Text>
        </View>
        {!sent ? (
          <View style={{ gap: space.m }}>
            {invited && <Text style={{ textAlign: "center" }}>Melde dich an, dann geht es mit deiner Einladung weiter.</Text>}
            <Field label="E-Mail" value={email} onChangeText={setEmail} placeholder="du@beispiel.de" autoCapitalize="none" autoCorrect={false}
              autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="send" onSubmitEditing={() => valid && send()} />
            <ErrorText>{error}</ErrorText>
            <Button title="Code senden" onPress={send} loading={busy === "send"} disabled={!valid} />
          </View>
        ) : (
          <View style={{ gap: space.m }}>
            <Text style={{ textAlign: "center" }}>Der Code ist unterwegs an {address}.</Text>
            <Field label="Code aus der E-Mail" value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code"
              autoFocus maxLength={12} style={{ fontFamily: font.mono, fontSize: 24, letterSpacing: 4, textAlign: "center" }} />
            <ErrorText>{error}</ErrorText>
            <Button title="Anmelden" onPress={verify} loading={busy === "verify"} disabled={digits.length < 6} />
            <Button title={wait ? `Neuer Code in ${wait} s` : "Neuen Code senden"} kind="quiet" onPress={send} loading={busy === "send"} disabled={wait > 0} />
            <Button title="Andere Adresse" kind="quiet" onPress={() => { setSent(false); setError(""); }} />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
