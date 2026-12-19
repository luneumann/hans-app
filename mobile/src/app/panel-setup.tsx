import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Alert, AppState, BackHandler, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Hans } from "@/components/hans";
import { CodeForm, LayoutForm, NEXT_IMAGE, PlaceForm } from "@/components/panel";
import { PANEL } from "@/components/setup/panelWords";
import { HomeStep, Page, RoomStep } from "@/components/setup/shared";
import { ChooseStep, JoiningStep, NetsStep, PasswordStep, ProblemStep, SearchStep } from "@/components/setup/steps";
import { Button, EDGES, IconButton, KeyboardRoom, s, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { PanelFlow } from "@/lib/panel/flow";
import { mayEdit } from "@/lib/panel/panel";
import { useStore } from "@/lib/store";
import { color, space } from "@/lib/theme";

/** Panel einrichten. /panel-setup · /panel-setup?resume=<id> (angefangen) · /panel-setup?wifi=1 (nur WLAN) */
export default function PanelSetup() {
  const { resume, wifi } = useLocalSearchParams<{ resume?: string; wifi?: string }>();
  const { household, households } = useStore();
  // Nur beim Öffnen prüfen: legt der Ablauf gleich eine Wohnung an, soll er nicht neu anfangen
  const [started, setStarted] = useState(false);
  const ready = !!households && (!households.length || !!household);
  const mine = ready && mayEdit(household);
  useEffect(() => { if (mine) setStarted(true); }, [mine]);

  if (started || mine) return <Wizard resume={resume} wifi={!!wifi} />;
  if (!ready) return <View style={[s.screen, { justifyContent: "center" }]}><ActivityIndicator color={color.accent} /></View>;
  return (
    <Screen title="Panel einrichten">
      <Text>„{household!.name}“ gehört jemand anderem. Ein Panel kann nur einrichten, wem der Haushalt gehört.</Text>
      <Text tone="muted">Bitte die Person darum. In einem eigenen Haushalt kannst du es selbst.</Text>
    </Screen>
  );
}

function Wizard({ resume, wifi }: { resume?: string; wifi: boolean }) {
  const router = useRouter();
  const { api, panelRadio, probe, wifi: wifiMemory } = useBackend();
  const { household, refresh, select } = useStore();
  const [flow] = useState(() => new PanelFlow({ api, radio: panelRadio, wifi: wifiMemory }, { household, resume }));
  const step = useSyncExternalStore(flow.subscribe, flow.current, flow.current);
  useEffect(() => () => flow.stop(), [flow]);
  useEffect(() => {
    if (step.at === "done") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [step.at]);

  // Bluetooth eingeschaltet und zurückgekommen: von selbst weiter
  const radioOff = step.at === "problem" && (step.kind === "bt_off" || step.kind === "bt_denied");
  useEffect(() => {
    if (!radioOff) return;
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") flow.search(); });
    return () => sub.remove();
  }, [radioOff, flow]);

  // Passwort bleibt nach einem Fehler stehen, gilt aber nur für sein Netz
  const [draft, setDraft] = useState({ ssid: "", text: "" });

  // Eine eben angelegte Wohnung muss die App sofort kennen
  const target = flow.household?.id;
  useEffect(() => { if (target) select(target); }, [target, select]);

  function leave() {
    flow.stop();
    refresh();
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }
  async function goLater() {
    await flow.later();
    leave();
  }
  function close() {
    if (step.at === "password") return flow.toNets();
    if (step.at === "joining") {
      return Alert.alert("Abbrechen?", "Das Panel verbindet sich gerade.", [{ text: "Weiter warten", style: "cancel" }, { text: "Abbrechen", style: "destructive", onPress: goLater }]);
    }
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
          <IconButton name={step.at === "password" ? "back" : "close"} label={step.at === "password" ? "Zurück" : "Schließen"} onPress={close} />
          <Text kind="title" accessibilityRole="header" maxFontSizeMultiplier={1.6} style={{ flex: 1 }}>{wifi ? "WLAN wechseln" : "Panel einrichten"}</Text>
        </View>
        <ScrollView key={step.at} contentContainerStyle={[s.content, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {step.at === "home" && <HomeStep step={step} onSave={(n) => flow.nameHome(n)} />}
          {step.at === "guide" && (
            <Page title="Weck dein Panel" text={wifi
              ? "Halte die grüne Taste oben am Panel 5 Sekunden, bis die Lampe angeht. Dann loslassen."
              : "Drück oben am Panel kurz die grüne Taste. Beim allerersten Einschalten ist es schon wach."}>
              <View style={{ gap: space.m }}>
                <Text kind="small" tone="muted">{probe ? "In der Probe brauchst du kein Panel." : "Blinkt die Lampe langsam, findet Hans es zehn Minuten lang."}</Text>
                <Button title="Panel suchen" onPress={() => flow.search()} />
                {!wifi && <Button title="Es zeigt schon einen Code" kind="quiet" onPress={() => flow.toCode()} />}
              </View>
            </Page>
          )}
          {step.at === "search" && <SearchStep step={step} words={PANEL} />}
          {step.at === "choose" && <ChooseStep step={step} words={PANEL} onPick={(n) => flow.choose(n)} onAgain={() => flow.search()} />}
          {step.at === "problem" && <ProblemStep step={step} words={PANEL} onAgain={() => flow.again()} onClose={close} />}
          {step.at === "nets" && <NetsStep step={step} words={PANEL} onPick={(n) => flow.pick(n)} onReload={() => flow.scan()} />}
          {step.at === "password" && (
            <PasswordStep step={step} words={PANEL} value={draft.ssid === step.net.ssid ? draft.text : ""} onChange={(text) => setDraft({ ssid: step.net.ssid, text })} onJoin={(p) => flow.join(step.net, p)} />
          )}
          {step.at === "joining" && <JoiningStep step={step} words={PANEL} onOther={() => flow.otherWifi()} onLater={step.stuck === "wifi_failed" ? undefined : goLater} />}
          {step.at === "online" && (
            <Page title="Dein Panel ist im WLAN" text="Es startet neu und zeigt in etwa einer Minute wieder sein Bild. Dass der Bildschirm dabei flackert, ist normal.">
              <View style={{ gap: space.m }}>
                <Button title="Fertig" onPress={leave} />
                <Button title="Es zeigt einen Code" kind="quiet" onPress={() => flow.toCode()} />
              </View>
            </Page>
          )}
          {step.at === "code" && (
            <Page title={step.fresh ? "Gleich zeigt es einen Code" : "Welcher Code steht auf dem Panel?"} text={step.fresh
              ? "Dein Panel ist im WLAN und startet neu. Das dauert etwa eine Minute. Dass der Bildschirm dabei flackert, ist normal."
              : "Acht Zeichen in zwei Gruppen. Groß oder klein ist egal."}>
              <View style={{ gap: space.m }}>
                <CodeForm wait={step.fresh} busy={step.busy} error={step.error} onClaim={(c) => flow.claim(c)} />
                {step.fresh
                  ? <Text kind="small" tone="muted">Nach zwei Minuten noch kein Code? Drück einmal kurz die grüne Taste.</Text>
                  : flow.bluetooth && <Button title="Es zeigt keinen Code" kind="quiet" disabled={step.busy} onPress={() => flow.toGuide()} />}
              </View>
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
                <Text tone="muted" style={{ textAlign: "center" }}>{NEXT_IMAGE}</Text>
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
