import * as Haptics from "expo-haptics";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Alert, AppState, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CodeStep, DoneStep, HomeStep, JoiningStep, NetsStep, PasswordStep, ProblemStep, ResumeStep, RoomStep, SearchStep, KnownStep, WaitingStep } from "@/components/setup/steps";
import { IconButton, s, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { parsePairCode } from "@/lib/setup/code";
import { SetupFlow, type Start } from "@/lib/setup/flow";
import { useStore } from "@/lib/store";
import { color } from "@/lib/theme";

/**
 * Sparrow einrichten. /setup · /setup?code=… (QR-Code) · /setup?resume=<id> (angefangen) · /setup?wifi=1 (nur WLAN)
 */
export default function Setup() {
  const params = useLocalSearchParams<{ code?: string; resume?: string; wifi?: string }>();
  const { radio } = useBackend();
  const { households } = useStore();
  if (!radio) return <Redirect href="/" />; // Einrichten gibt es noch nicht
  if (!households) return <View style={[s.screen, { justifyContent: "center" }]}><ActivityIndicator color={color.accent} /></View>;
  return <Wizard key={`${params.code}|${params.resume}|${params.wifi}`} {...params} />;
}

function Wizard({ code, resume, wifi }: { code?: string; resume?: string; wifi?: string }) {
  const router = useRouter();
  const { api, radio } = useBackend();
  const { household, households, rooms, refresh, select } = useStore();

  const [flow] = useState(() => {
    // Nur in eigene Wohnungen: zuerst die gerade gezeigte
    const home = household?.role === "owner" ? household : households!.find((h) => h.role === "owner") ?? null;
    const room = resume ? rooms?.find((r) => r.id === resume) : undefined;
    const start: Start =
      home && room ? { mode: "resume", household: home, room }
      : home && wifi ? { mode: "wifi", household: home }
      : { mode: "add", household: home, code: parsePairCode(code) ?? "" };
    return new SetupFlow({ api, radio: radio! }, start);
  });
  const step = useSyncExternalStore(flow.subscribe, flow.current);
  useEffect(() => () => flow.stop(), [flow]);

  // Aus dem QR-Code geöffnet: gleich loslegen
  const started = useRef(false);
  useEffect(() => {
    if (started.current || step.at !== "code" || !parsePairCode(code)) return;
    started.current = true;
    flow.submitCode(code!);
  }, [flow, step.at, code]);

  // Bluetooth eingeschaltet und zurückgekommen: von selbst weiter
  const radioOff = step.at === "problem" && (step.kind === "bt_off" || step.kind === "bt_denied");
  useEffect(() => {
    if (!radioOff) return;
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") flow.search(); });
    return () => sub.remove();
  }, [radioOff, flow]);

  useEffect(() => {
    if (step.at === "done") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [step.at]);

  // Ab hier gilt die Wohnung des Sparrows. Eine eben angelegte muss die App sofort kennen,
  // sonst fragt sie beim Scannen mit der Kamera-App noch einmal nach dem Namen.
  const target = flow.household?.id;
  useEffect(() => {
    if (target) select(target);
  }, [target, select]);
  const taken = household?.id === target ? (rooms ?? []).map((r) => r.name) : [];

  // Passwort bleibt nach einem Fehler stehen, gilt aber nur für sein Netz
  const [draft, setDraft] = useState({ ssid: "", text: "" });

  function leave() {
    flow.stop();
    if (flow.household) select(flow.household.id); // lädt auch neu
    else refresh();
    if (router.canDismiss()) router.dismissTo("/");
    else router.replace("/");
  }
  const later = { text: "Später weitermachen", onPress: leave };
  const stay = { text: "Weiter einrichten", style: "cancel" as const };
  const discard = {
    text: "Doch nicht hinzufügen", style: "destructive" as const, onPress: async () => {
      try {
        await flow.discard();
        leave();
      } catch (e) {
        Alert.alert("Das hat nicht geklappt", `${errorText(e)} Du kannst es in der Übersicht noch einmal versuchen.`, [{ text: "OK", onPress: leave }]);
      }
    },
  };
  function close() {
    if (step.at === "password") return flow.toNets();
    if (flow.leaving === "free" || step.at === "resume") return leave();
    if (flow.leaving === "joining" && !flow.unfinished) {
      return Alert.alert("Abbrechen?", "Der Sparrow verbindet sich gerade.", [{ text: "Weiter warten", style: "cancel" }, { text: "Abbrechen", style: "destructive", onPress: leave }]);
    }
    Alert.alert("Später weitermachen?", "Dein Sparrow gehört schon zur Wohnung. In der Übersicht kannst du ihn fertig einrichten.",
      flow.discardable ? [stay, later, discard] : [stay, later]);
  }

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.header}>
        <IconButton name={step.at === "password" ? "back" : "close"} label={step.at === "password" ? "Zurück" : "Schließen"} onPress={close} />
        <Text kind="title" accessibilityRole="header" maxFontSizeMultiplier={1.6} style={{ flex: 1 }}>{wifi ? "WLAN wechseln" : "Sparrow einrichten"}</Text>
      </View>
      <ScrollView key={step.at} contentContainerStyle={[s.content, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {step.at === "home" && <HomeStep step={step} onSave={(n) => flow.nameHome(n)} />}
        {step.at === "resume" && <ResumeStep onGo={() => flow.toCode("")} onDiscard={discard.onPress} />}
        {step.at === "code" && <CodeStep step={step} wifi={!!wifi} onCode={(c) => flow.submitCode(c)} />}
        {step.at === "known" && <KnownStep step={step} onWifi={() => flow.search()} onAnother={() => flow.another()} />}
        {step.at === "search" && <SearchStep />}
        {step.at === "problem" && <ProblemStep step={step} onAgain={() => flow.search()} onCode={() => flow.toCode()} />}
        {step.at === "nets" && <NetsStep step={step} onPick={(n) => flow.pick(n)} onReload={() => flow.scan()} />}
        {step.at === "password" && (
          <PasswordStep step={step} value={draft.ssid === step.net.ssid ? draft.text : ""} onChange={(text) => setDraft({ ssid: step.net.ssid, text })} onJoin={(p) => flow.join(step.net, p)} />
        )}
        {step.at === "joining" && <JoiningStep step={step} />}
        {step.at === "room" && <RoomStep step={step} taken={taken} onSave={(n, o) => flow.saveRoom(n, o)} />}
        {step.at === "waiting" && <WaitingStep step={step} onClose={leave} />}
        {step.at === "done" && <DoneStep step={step} onAnother={() => { setDraft({ ssid: "", text: "" }); flow.another(); }} onClose={leave} />}
      </ScrollView>
    </SafeAreaView>
  );
}
