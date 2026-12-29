import * as Haptics from "expo-haptics";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Consent } from "@/components/plants/consent";
import { PlantForm, type Draft } from "@/components/plants/form";
import { Hero } from "@/components/plants/parts";
import { Button, Card, ErrorText, Field, Icon, IconButton, KeyboardRoom, s, Text, TextButton, useBigText } from "@/components/ui";
import { isDemo, useBackend } from "@/lib/backend";
import { ApiError, toApiError } from "@/lib/errors";
import { cleanName } from "@/lib/inviteText";
import { pickPhoto, render } from "@/lib/plants/camera";
import { identify } from "@/lib/plants/identify";
import { identifyImage, preparePhoto, type Photo } from "@/lib/plants/photo";
import { cleanText, nameIdeas, SPECIES_MAX, uuid, type Candidate, type Identified } from "@/lib/plants/plants";
import { usePlants } from "@/lib/plants/store";
import { AI_NOTE, PHOTO_GOES, SURE_TEXT } from "@/lib/plants/texts";
import { useStore } from "@/lib/store";
import { color, space } from "@/lib/theme";

/** Schritt 2: erst fragen, dann nachsehen, dann wählen. Von Hand geht immer. */
type Phase = "ask" | "busy" | "list" | "hand";
/** Was bestimmt werden soll. Wartet auf die Zustimmung. */
type Wanted = { uri: string } | { species: string };

export default function NewPlant() {
  const { available } = usePlants();
  const { household } = useStore();
  if (!available || !household) return <Redirect href="/" />;
  return <Wizard key={household.id} home={household.id} />;
}

function Wizard({ home }: { home: string }) {
  const router = useRouter();
  const big = useBigText();
  const { api, probe } = useBackend();
  const { data, consent, setConsent, refresh } = usePlants();
  const [id] = useState(() => uuid()); // bleibt bei jedem neuen Versuch gleich
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [phase, setPhase] = useState<Phase>("hand");
  const [uri, setUri] = useState<string | null>(null);
  const photo = useRef<Promise<Photo> | null>(null);
  const wanted = useRef<Wanted | null>(null);
  const run = useRef(0); // nur die jüngste Bestimmung zählt
  const [found, setFound] = useState<Identified | null>(null);
  const [choice, setChoice] = useState(0);
  const [picked, setPicked] = useState<Candidate | null>(null);
  const [species, setSpecies] = useState("");
  const [draft, setDraft] = useState<Draft>({ name: "", room: "", place: "", waterDays: 7, remind: true });
  const [names, setNames] = useState<string[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => { run.current++; }, []);

  async function look(what: Wanted, agreed = consent) {
    wanted.current = what;
    setError(null);
    setStep(2);
    if (!agreed) return setPhase("ask");
    setPhase("busy");
    const me = ++run.current;
    const r = await identify(api, home, "uri" in what ? identifyImage(render, what.uri).then((image) => ({ image }), () => { throw new ApiError("input", UNREADABLE); }) : what);
    if (me !== run.current) return;
    if ("found" in r) {
      setFound(r.found);
      setChoice(0);
      setPhase("list");
    } else {
      setError(new ApiError("other", r.text));
      setPhase("hand");
    }
  }
  function byHand() {
    run.current++;
    setError(null);
    setStep(2);
    setPhase("hand");
  }
  async function pick(from: "camera" | "library") {
    setError(null);
    const r = await pickPhoto(from);
    if (!r) return;
    if ("error" in r) return setError(new ApiError("input", r.error));
    setUri(r.uri);
    photo.current = preparePhoto(render, r.uri);
    photo.current.catch(() => {}); // meldet sich beim Speichern
    look(r);
  }
  function another() {
    run.current++;
    setError(null);
    setUri(null);
    photo.current = null;
    setStep(1);
  }
  /** Weiter zu Name und Platz. Ohne Kandidat gibt es keinen Steckbrief. */
  function settle(c: Candidate | null) {
    setPicked(c);
    const ideas = nameIdeas(found?.name_ideas ?? [], (data?.plants ?? []).map((p) => p.name));
    setNames(ideas);
    setDraft((d) => ({ ...d, name: d.name || ideas[0] || "", waterDays: c?.care.water_days ?? d.waterDays }));
    setError(null);
    setStep(3);
  }
  function back() {
    if (busy) return;
    if (step === 1) return router.back();
    setError(null);
    if (step === 3) { setStep(2); return setPhase(picked ? "list" : "hand"); }
    if (phase === "hand" && found) return setPhase("list");
    another();
  }
  const onBack = useRef(back);
  onBack.current = back;
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { onBack.current(); return true; });
    return () => sub.remove();
  }, []);

  const name = cleanName(draft.name);
  async function save(withPhoto = true) {
    if (!name) return;
    setBusy(true);
    setError(null);
    try {
      const file = withPhoto && photo.current ? await photo.current.catch(() => { throw new ApiError("photo", UNREADABLE); }) : null;
      await api.addPlant(home, id, {
        name, species: picked?.name_de ?? cleanText(species), species_latin: picked?.name_botanical ?? null,
        room: cleanText(draft.room), place: cleanText(draft.place), water_days: draft.waterDays, care: picked?.care ?? null, remind: draft.remind,
      }, file);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await refresh();
      router.back();
    } catch (e) {
      setError(toApiError(e));
      setBusy(false);
    }
  }

  const typed = cleanText(species);
  const failed = phase === "hand" && !!error;
  const list = found?.candidates ?? [];
  const hero = <Hero uri={uri} height={big ? 180 : 230} plant={uri ? undefined : { species: typed, speciesLatin: null, photo: null }} />;

  // Bei großer Schrift scrollen die Knöpfe mit, sonst verdecken sie das Eingabefeld
  const foot = step === 2 && phase === "list" ? <Button title="Weiter" onPress={() => settle(list[choice])} />
    : step === 2 && phase === "hand" ? (
      <>
        {typed && <Button title="Steckbrief holen" onPress={() => { look({ species: typed }); }} />}
        <Button title={typed ? "Ohne Steckbrief weiter" : "Weiter"} kind={typed ? "quiet" : "primary"} onPress={() => settle(null)} />
        {uri && failed && <Button title="Neues Foto" kind="quiet" onPress={another} />}
      </>
    ) : step === 3 ? (
      <>
        <ErrorText>{error?.message}</ErrorText>
        <Button title="Pflanze anlegen" onPress={() => { save(); }} loading={busy} disabled={!name} />
        {error?.kind === "photo" && !busy && <Button title="Ohne Foto anlegen" kind="quiet" onPress={() => { save(false); }} />}
      </>
    ) : null;

  return (
    <KeyboardRoom>
      <SafeAreaView style={s.screen} edges={["top", "bottom"]}>
        <View style={s.header}>
          <IconButton name={step === 1 ? "close" : "back"} label={step === 1 ? "Schließen" : "Zurück"} onPress={back} />
          <Text kind="title" accessibilityRole="header" maxFontSizeMultiplier={1.6} style={{ flex: 1 }}>Neue Pflanze</Text>
        </View>
        <View style={st.steps} accessible accessibilityLabel={`Schritt ${step} von 3`}>
          {[1, 2, 3].map((i) => <View key={i} style={[st.step, i <= step && { backgroundColor: color.accent }]} />)}
        </View>
        <ScrollView key={`${step}${phase}`} contentContainerStyle={[s.content, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {step === 1 && (
            <View style={st.middle}>
              <Hero height={big ? 160 : 270} />
              <View style={{ gap: space.s }}>
                <Text kind="display" accessibilityRole="header" style={{ textAlign: "center" }}>Wer zieht ein?</Text>
                <Text tone="muted" style={{ textAlign: "center" }}>Hans schaut nach, welche Pflanze es ist.</Text>
              </View>
              <View style={{ gap: space.s }}>
                <ErrorText>{error?.message}</ErrorText>
                <Button title="Foto aufnehmen" onPress={() => { pick("camera"); }} />
                <Button title="Aus deinen Fotos wählen" kind="quiet" onPress={() => { pick("library"); }} />
                <View style={{ alignItems: "center" }}><TextButton title="Ohne Foto anlegen" onPress={byHand} /></View>
              </View>
              <View style={{ alignItems: "center" }}>
                <Text kind="small" tone="muted" style={{ textAlign: "center" }}>{probe || isDemo ? "Hier ist alles erfunden. Dein Foto bleibt auf dem Handy." : PHOTO_GOES}</Text>
                {consent && <TextButton title="Zustimmung zurücknehmen" onPress={() => setConsent(false)} />}
              </View>
            </View>
          )}
          {step === 2 && phase === "ask" && (
            <>
              {hero}
              <Consent onYes={() => { setConsent(true); if (wanted.current) look(wanted.current, true); }} onNo={byHand} />
            </>
          )}
          {step === 2 && phase === "busy" && (
            <>
              {hero}
              <View style={{ alignItems: "center", gap: space.l }} accessibilityLiveRegion="polite">
                <Text kind="display" style={{ textAlign: "center" }}>Hans schaut nach …</Text>
                <ActivityIndicator color={color.accent} />
                <Text tone="muted" style={{ textAlign: "center" }}>Das dauert meist ein paar Sekunden.</Text>
                <TextButton title="Selbst eintragen" onPress={byHand} />
              </View>
            </>
          )}
          {step === 2 && phase === "list" && (
            <>
              {hero}
              <View style={{ gap: space.xs }}>
                <Text kind="display" accessibilityRole="header" style={{ textAlign: "center" }}>Welche ist es?</Text>
                <Text kind="small" tone="muted" style={{ textAlign: "center" }}>{AI_NOTE}</Text>
              </View>
              <Card>
                {list.map((c, i) => (
                  <Pressable key={i} onPress={() => setChoice(i)} accessibilityRole="radio" accessibilityState={{ checked: i === choice }}
                    style={({ pressed }) => [s.row, i > 0 && st.line, pressed && { backgroundColor: color.pressed }]}>
                    <View style={[st.radio, i === choice && { borderColor: color.accent, borderWidth: 7 }]} />
                    <View style={{ flex: 1 }}>
                      <Text kind="strong">{c.name_de}</Text>
                      <Text kind="small" tone="muted">{c.name_botanical}, {SURE_TEXT[c.confidence]}</Text>
                    </View>
                  </Pressable>
                ))}
                <Pressable onPress={byHand} accessibilityRole="button" style={({ pressed }) => [s.row, st.line, pressed && { backgroundColor: color.pressed }]}>
                  <Text tone="accent" style={{ flex: 1 }}>Andere Art eintragen</Text>
                  <Icon name="pencil" tint={color.accent} />
                </Pressable>
              </Card>
            </>
          )}
          {step === 2 && phase === "hand" && (
            <>
              {hero}
              <View style={{ gap: space.s }}>
                <Text kind="display" accessibilityRole="header" style={{ textAlign: "center" }}>{failed ? "Das hat nicht geklappt." : "Welche ist es?"}</Text>
                <Text tone="muted" accessibilityLiveRegion="polite" style={{ textAlign: "center" }}>{failed ? error!.message : "Weißt du die Art nicht, lass das Feld einfach leer."}</Text>
              </View>
              <Field label="Art" value={species} onChangeText={setSpecies} maxLength={SPECIES_MAX} placeholder="zum Beispiel Efeu" returnKeyType="done" />
            </>
          )}
          {step === 3 && (
            <>
              <PlantForm titles draft={draft} names={names} onChange={(part) => setDraft((d) => ({ ...d, ...part }))} />
              <Text kind="small" tone="muted" style={{ textAlign: "center" }}>{picked ? `Der Rhythmus ist ein Richtwert. ${AI_NOTE}` : "Der Rhythmus ist ein Richtwert. Du kannst ihn jederzeit ändern."}</Text>
            </>
          )}
          {big && foot && <View style={{ gap: space.s }}>{foot}</View>}
        </ScrollView>
        {!big && foot && <View style={st.stick}>{foot}</View>}
      </SafeAreaView>
    </KeyboardRoom>
  );
}

const UNREADABLE = "Dieses Foto lässt sich nicht lesen. Nimm ein anderes.";
const st = StyleSheet.create({
  steps: { flexDirection: "row", gap: 6, paddingHorizontal: space.l, paddingTop: space.xs },
  step: { flex: 1, height: 4, borderRadius: 2, backgroundColor: color.line },
  middle: { flexGrow: 1, justifyContent: "center", gap: space.xl },
  stick: { paddingHorizontal: space.l, paddingVertical: space.s, gap: space.s, backgroundColor: color.bg },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: color.muted },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
});
