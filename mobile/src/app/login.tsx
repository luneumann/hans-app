import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { BackHandler, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Hans } from "@/components/hans";
import { PrivacyLink } from "@/components/privacy";
import { Button, ErrorText, Field, KeyboardRoom, s, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { PROBE_EMAIL, PROBE_LOGIN } from "@/lib/probe";
import { font, space } from "@/lib/theme";

const WAIT = 60; // Supabase verschickt je Adresse höchstens einen Code pro Minute

export default function Login() {
  const { api, pending, probe, startProbe } = useBackend();
  const [welcome, setWelcome] = useState(true);
  const [email, setEmail] = useState(probe ? PROBE_EMAIL : "");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<false | "code" | "password">(false);
  const [password, setPassword] = useState(""); // nur beim Prüfer-Konto, siehe lib/review.ts
  const [busy, setBusy] = useState<"send" | "verify" | null>(null);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const [invited, setInvited] = useState(false);

  useFocusEffect(useCallback(() => { pending.pendingInvite().then((t) => setInvited(!!t)); }, [pending]));
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  // Android-Zurück führt vom Code zur Adresse, statt die App zu verlassen. iOS hat die Taste nicht.
  useFocusEffect(useCallback(() => {
    if (!sent) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setSent(false); setError(""); return true; });
    return () => sub.remove();
  }, [sent]));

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
    const next = await api.sendCode(address);
    setSent(next);
    setCode("");
    setPassword("");
    if (next === "code") setWait(WAIT);
  });
  // Bei Erfolg wechselt das Layout von selbst zur Übersicht
  const verify = () => act("verify", () => api.verifyCode(address, digits));
  const signIn = () => act("verify", () => api.signIn(address, password));

  const valid = /^\S+@\S+\.\S+$/.test(address);

  return (
    <KeyboardRoom>
      <SafeAreaView style={s.screen}>
        <ScrollView contentContainerStyle={[s.content, { flexGrow: 1, justifyContent: "center" }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          <View style={{ alignItems: "center", gap: space.m }}>
            <Hans size={sent ? 100 : 160} />
            <Text kind="display" accessibilityRole="header" style={{ textAlign: "center" }}>{welcome ? "Ich bin Hans." : "Hans"}</Text>
            {welcome && <Text style={{ textAlign: "center" }}>Ich sage dir, wie es bei dir zu Hause ist.</Text>}
          </View>
          {welcome ? (
            <View style={{ gap: space.m }}>
              {invited && <Text style={{ textAlign: "center" }}>Du bist eingeladen. Melde dich an, dann geht es weiter.</Text>}
              <Button title="Los geht’s" onPress={() => setWelcome(false)} />
              {!probe && <Button title="Probe ansehen" kind="quiet" onPress={startProbe} />}
            </View>
          ) : !sent ? (
            <View style={{ gap: space.m }}>
              <Text style={{ textAlign: "center" }}>Du bekommst einen Code per E-Mail. Ein Passwort brauchst du nicht.</Text>
              <Field label="E-Mail" value={email} onChangeText={setEmail} placeholder="du@beispiel.de" autoCapitalize="none" autoCorrect={false}
                autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="send" onSubmitEditing={() => valid && send()} />
              <ErrorText>{error}</ErrorText>
              <Button title="Code senden" onPress={send} loading={busy === "send"} disabled={!valid} />
            </View>
          ) : sent === "password" ? (
            <View style={{ gap: space.m }}>
              <Field label="Passwort" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false}
                autoComplete="current-password" textContentType="password" autoFocus returnKeyType="go" onSubmitEditing={() => password && signIn()} />
              <ErrorText>{error}</ErrorText>
              <Button title="Anmelden" onPress={signIn} loading={busy === "verify"} disabled={!password} />
              <Button title="Andere Adresse" kind="quiet" onPress={() => { setSent(false); setPassword(""); setError(""); }} />
            </View>
          ) : (
            <View style={{ gap: space.m }}>
              <Text style={{ textAlign: "center" }}>{probe ? `In der Probe kommt keine E-Mail. Der Code ist ${PROBE_LOGIN}.` : `Der Code ist unterwegs an ${address}. Schau auch im Spam nach.`}</Text>
              <Field label="Code aus der E-Mail" value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code"
                autoFocus maxLength={12} style={{ fontFamily: font.mono, fontSize: 24, letterSpacing: 4, textAlign: "center" }} />
              <ErrorText>{error}</ErrorText>
              <Button title="Anmelden" onPress={verify} loading={busy === "verify"} disabled={digits.length < 6} />
              <Button title={wait ? `Neuer Code in ${wait} s` : "Neuen Code senden"} kind="quiet" onPress={send} loading={busy === "send"} disabled={wait > 0} />
              <Button title="Andere Adresse" kind="quiet" onPress={() => { setSent(false); setError(""); }} />
            </View>
          )}
          <PrivacyLink center />
        </ScrollView>
      </SafeAreaView>
    </KeyboardRoom>
  );
}
