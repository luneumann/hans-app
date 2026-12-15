import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Alert, BackHandler, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Hans } from "@/components/hans";
import { CodeForm, LayoutForm, PlaceForm } from "@/components/panel";
import { HomeStep, Page, RoomStep } from "@/components/setup/shared";
import { Button, EDGES, IconButton, KeyboardRoom, s, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { PanelFlow } from "@/lib/panel/flow";
import { mayEdit } from "@/lib/panel/panel";
import { useStore } from "@/lib/store";
import { color, space } from "@/lib/theme";

/** Panel einrichten. /panel-setup · /panel-setup?resume=<id> (angefangen) */
export default function PanelSetup() {
  const { resume } = useLocalSearchParams<{ resume?: string }>();
  const { household, households } = useStore();
  // Nur beim Öffnen prüfen: legt der Ablauf gleich eine Wohnung an, soll er nicht neu anfangen
  const [started, setStarted] = useState(false);
  const ready = !!households && (!households.length || !!household);
  const mine = ready && mayEdit(household);
  useEffect(() => { if (mine) setStarted(true); }, [mine]);

  if (started || mine) return <Wizard resume={resume} />;
  if (!ready) return <View style={[s.screen, { justifyContent: "center" }]}><ActivityIndicator color={color.accent} /></View>;
  return (
    <Screen title="Panel einrichten">
      <Text>„{household!.name}“ gehört jemand anderem. Ein Panel kann nur einrichten, wem der Haushalt gehört.</Text>
      <Text tone="muted">Bitte die Person darum. In einem eigenen Haushalt kannst du es selbst.</Text>
    </Screen>
  );
}

function Wizard({ resume }: { resume?: string }) {
  const router = useRouter();
  const { api } = useBackend();
  const { household, refresh, select } = useStore();
  const [flow] = useState(() => new PanelFlow({ api }, { household, resume }));
  const step = useSyncExternalStore(flow.subscribe, flow.current);
  useEffect(() => () => flow.stop(), [flow]);
  useEffect(() => {
    if (step.at === "done") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [step.at]);

  // Eine eben angelegte Wohnung muss die App sofort kennen
  const target = flow.household?.id;
  useEffect(() => { if (target) select(target); }, [target, select]);

  function leave() {
    flow.stop();
    refresh();
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }
  function close() {
    if (step.at !== "room") return leave();
    Alert.alert("Später weitermachen?", "Dein Panel gehört schon zum Haushalt. Unter „Haushalt“ kannst du es fertig einrichten.", [
      { text: "Weiter einrichten", style: "cancel" },
      { text: "Später weitermachen", onPress: leave },
    ]);
  }
  // Android-Zurück wie das Kreuz oben. iOS hat die Taste nicht.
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
          <IconButton name="close" label="Schließen" onPress={close} />
          <Text kind="title" accessibilityRole="header" maxFontSizeMultiplier={1.6} style={{ flex: 1 }}>Panel einrichten</Text>
        </View>
        <ScrollView key={step.at} contentContainerStyle={[s.content, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {step.at === "home" && <HomeStep step={step} onSave={(n) => flow.nameHome(n)} />}
          {step.at === "code" && (
            <Page title="Welcher Code steht auf dem Panel?" text="Acht Zeichen in zwei Gruppen. Groß oder klein ist egal.">
              <CodeForm busy={step.busy} error={step.error} onClaim={(c) => flow.claim(c)} />
            </Page>
          )}
          {step.at === "room" && <RoomStep step={step} taken={[]} title="Wo steht dein Panel?" indoorOnly onSave={(n) => flow.saveRoom(n)} />}
          {step.at === "layout" && (
            <Page title="Was soll es zeigen?" text="Das sind Beispiele. Später lässt sich alles ändern.">
              <LayoutForm options={step.options} layout={step.layout} rooms={step.rooms} action="Weiter" busy={step.busy} error={step.error} onSave={(l, r) => flow.saveLayout(l, r)} />
            </Page>
          )}
          {step.at === "place" && (
            <Page title="Wo steht deine Wohnung?" text="Für das Wetter auf dem Panel. Der Ort gilt für den ganzen Haushalt.">
              <PlaceForm busy={step.busy} error={step.error} onPick={(p) => flow.savePlace(p)} />
              <Button title="Später" kind="quiet" onPress={() => flow.savePlace(null)} disabled={step.busy} />
            </Page>
          )}
          {step.at === "done" && (
            <View style={{ flexGrow: 1, justifyContent: "center", alignItems: "center", gap: space.xl, paddingBottom: space.xl }}>
              <Hans mood="glowing" />
              <View style={{ gap: space.s }}>
                <Text kind="display" style={{ textAlign: "center" }}>Dein Panel ist eingerichtet</Text>
                <Text tone="muted" style={{ textAlign: "center" }}>Es zeigt eure Werte mit dem nächsten Bild. Im Akkubetrieb dauert das bis zu 15 Minuten.</Text>
                {!step.place && <Text tone="muted" style={{ textAlign: "center" }}>Das Wetter fehlt noch. Den Ort legst du unter „Haushalt“ beim Panel fest.</Text>}
              </View>
              <Button title="Fertig" onPress={leave} style={{ alignSelf: "stretch" }} />
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </KeyboardRoom>
  );
}
