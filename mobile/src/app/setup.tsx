import * as Haptics from "expo-haptics";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Alert, AppState, BackHandler, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CheckStep, ChooseStep, ConnectedStep, DoneStep, GuideStep, JoiningStep, NetsStep, PasswordStep, ProblemStep, ResumeStep, SearchStep, KnownStep, WaitingStep } from "@/components/setup/steps";
import { HomeStep, RoomStep } from "@/components/setup/shared";
import { EDGES, IconButton, KeyboardRoom, s, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { SetupFlow, type Start } from "@/lib/setup/flow";
import { DISCARD, DISCARD_ASK, LATER } from "@/lib/setup/texts";
import { useStore } from "@/lib/store";
import { color } from "@/lib/theme";

/**
 * Sparrow einrichten. /setup · /setup?resume=<id> (angefangen) · /setup?wifi=1 (nur WLAN)
 */
export default function Setup() {
  const params = useLocalSearchParams<{ resume?: string; wifi?: string }>();
  const { radio } = useBackend();
  const { households } = useStore();
  if (!radio) return <Redirect href="/" />; // Einrichten gibt es noch nicht
  if (!households) return <View style={[s.screen, { justifyContent: "center" }]}><ActivityIndicator color={color.accent} /></View>;
  return <Wizard key={`${params.resume}|${params.wifi}`} {...params} />;
}

function Wizard({ resume, wifi }: { resume?: string; wifi?: string }) {
  const router = useRouter();
  const { api, radio, wifi: wifiMemory } = useBackend();
  const { household, households, rooms, refresh, select } = useStore();

  const [flow] = useState(() => {
    // Nur in eigene Wohnungen: zuerst die gerade gezeigte
    const home = household?.role === "owner" ? household : households!.find((h) => h.role === "owner") ?? null;
    const room = resume ? rooms?.find((r) => r.id === resume) : undefined;
    const start: Start =
      home && room ? { mode: "resume", household: home, room }
      : home && wifi ? { mode: "wifi", household: home }
      : { mode: "add", household: home };
    return new SetupFlow({ api, radio: radio!, wifi: wifiMemory }, start);
  });
  const step = useSyncExternalStore(flow.subscribe, flow.current, flow.current);
  useEffect(() => () => flow.stop(), [flow]);

  useEffect(() => {
    if (flow.step.at === "check") flow.check();
  }, [flow]);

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
  // sonst fragt sie beim nächsten Öffnen noch einmal nach dem Namen.
  const target = flow.household?.id;
  useEffect(() => {
    if (target) select(target);
  }, [target, select]);
  const taken = household?.id === target ? (rooms ?? []).map((r) => r.name) : [];

  // Passwort bleibt nach einem Fehler stehen, gilt aber nur für sein Netz
  const [draft, setDraft] = useState({ ssid: "", text: "" });

  function another() {
    setDraft({ ssid: "", text: "" });
    flow.another();
  }
  function leave() {
    flow.stop();
    if (flow.household) select(flow.household.id); // lädt auch neu
    else refresh();
    if (router.canDismiss()) router.dismissTo("/");
    else router.replace("/");
  }
  async function goLater() {
    await flow.later();
    leave();
  }
  const later = { text: LATER, onPress: goLater };
  const stay = { text: "Weiter einrichten", style: "cancel" as const };
  async function remove() {
    try {
      await flow.discard();
      leave();
    } catch (e) {
      Alert.alert("Das hat nicht geklappt", `${errorText(e)} Du kannst es in der Übersicht noch einmal versuchen.`, [{ text: "OK", onPress: leave }]);
    }
  }
  /** Fragt nach und sagt, wie er wiederkommt. Fertig, wenn entfernt oder abgebrochen. */
  const askDiscard = () => new Promise<void>((done) => {
    Alert.alert(DISCARD_ASK.title, DISCARD_ASK.text, [
      { text: "Abbrechen", style: "cancel", onPress: () => done() },
      { text: "Entfernen", style: "destructive", onPress: () => { remove().then(done); } },
    ]);
  });
  const discard = { text: DISCARD, style: "destructive" as const, onPress: () => { askDiscard(); } };
  function close() {
    if (step.at === "password") return flow.toNets();
    if (flow.leaving === "free" || step.at === "resume") return leave();
    if (flow.leaving === "joining" && !flow.unfinished) {
      return Alert.alert("Abbrechen?", "Der Sparrow verbindet sich gerade.", [{ text: "Weiter warten", style: "cancel" }, { text: "Abbrechen", style: "destructive", onPress: goLater }]);
    }
    Alert.alert("Später weitermachen?", "Dein Sparrow gehört schon zur Wohnung. In der Übersicht kannst du ihn fertig einrichten.",
      flow.discardable ? [stay, later, discard] : [stay, later]);
  }

  // Android-Zurück wie das Kreuz oben: fragt, statt den angefangenen Sparrow stehen zu lassen. iOS hat die Taste nicht.
  const onBack = useRef(close);
  onBack.current = close;
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { onBack.current(); return true; });
    return () => sub.remove();
  }, []);

  return (
    <KeyboardRoom>
      <SafeAreaView style={s.screen} edges={EDGES}>
        <View style={s.header}>
          <IconButton name={step.at === "password" ? "back" : "close"} label={step.at === "password" ? "Zurück" : "Schließen"} onPress={close} />
          <Text kind="title" accessibilityRole="header" maxFontSizeMultiplier={1.6} style={{ flex: 1 }}>{wifi ? "WLAN wechseln" : "Sparrow einrichten"}</Text>
        </View>
        <ScrollView key={step.at} contentContainerStyle={[s.content, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {step.at === "check" && <CheckStep />}
          {step.at === "home" && <HomeStep step={step} onSave={(n) => flow.nameHome(n)} />}
          {step.at === "resume" && <ResumeStep step={step} onGo={() => flow.resume()} onDiscard={askDiscard} />}
          {step.at === "guide" && <GuideStep wifi={!!wifi} onGo={() => flow.search()} />}
          {step.at === "choose" && <ChooseStep step={step} onPick={(n) => flow.choose(n)} onAgain={() => flow.search()} />}
          {step.at === "known" && <KnownStep step={step} onWifi={() => flow.changeWifi()} onAnother={() => flow.another()} />}
          {step.at === "search" && <SearchStep step={step} />}
          {step.at === "problem" && <ProblemStep step={step} onAgain={() => flow.again()} onOther={() => flow.toGuide()} onLater={flow.resumable ? goLater : undefined} onClose={close} />}
          {step.at === "nets" && <NetsStep step={step} onPick={(n) => flow.pick(n)} onReload={() => flow.scan()} />}
          {step.at === "password" && (
            <PasswordStep step={step} value={draft.ssid === step.net.ssid ? draft.text : ""} onChange={(text) => setDraft({ ssid: step.net.ssid, text })} onJoin={(p) => flow.join(step.net, p)} />
          )}
          {step.at === "joining" && <JoiningStep step={step} onOther={() => flow.otherWifi()} onLater={flow.unfinished ? goLater : undefined} />}
          {step.at === "room" && <RoomStep step={step} taken={taken} onSave={(n, o) => flow.saveRoom(n, o)} />}
          {step.at === "waiting" && <WaitingStep step={step} onClose={leave} />}
          {step.at === "connected" && <ConnectedStep onAnother={another} onClose={leave} />}
          {step.at === "done" && <DoneStep step={step} onAnother={another} onClose={leave} />}
        </ScrollView>
      </SafeAreaView>
    </KeyboardRoom>
  );
}
