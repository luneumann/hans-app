import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { Consent } from "@/components/plants/consent";
import { PlantForm, type Draft } from "@/components/plants/form";
import { askPhoto, Hero } from "@/components/plants/parts";
import { Button, ErrorText, Field, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { ApiError, errorText } from "@/lib/errors";
import { cleanName } from "@/lib/inviteText";
import { render } from "@/lib/plants/camera";
import { identify } from "@/lib/plants/identify";
import { preparePhoto, type Photo } from "@/lib/plants/photo";
import { cleanText, SPECIES_MAX, type Candidate, type Plant } from "@/lib/plants/plants";
import { usePlants } from "@/lib/plants/store";
import { AI_NOTE } from "@/lib/plants/texts";
import { useStore } from "@/lib/store";
import { space } from "@/lib/theme";

export default function EditPlant() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useStore();
  const { data } = usePlants();
  const [plant] = useState(() => data?.plants.find((p) => p.id === id)); // Stand beim Öffnen, Nachladen stört das Tippen nicht
  if (!plant || !household) return <Screen title="Pflanze bearbeiten" modal><Text>Diese Pflanze gibt es nicht mehr.</Text></Screen>;
  return <Form plant={plant} home={household.id} />;
}

function Form({ plant, home }: { plant: Plant; home: string }) {
  const router = useRouter();
  const { api } = useBackend();
  const { consent, setConsent, refresh } = usePlants();
  const [draft, setDraft] = useState<Draft>({ name: plant.name, room: plant.room ?? "", place: plant.place ?? "", waterDays: plant.waterDays, remind: plant.remind });
  const [species, setSpecies] = useState(plant.species ?? "");
  const [fresh, setFresh] = useState<Candidate | null>(null);
  const [asking, setAsking] = useState(false);
  const [looking, setLooking] = useState(false);
  const [note, setNote] = useState("");
  /** undefined: Foto bleibt · null: Foto weg */
  const [uri, setUri] = useState<string | null | undefined>(undefined);
  const photo = useRef<Promise<Photo> | null>(null);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState("");
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const name = cleanName(draft.name);
  const typed = cleanText(species);
  const changed = typed !== plant.species;

  async function fetchCare(agreed = consent) {
    if (!typed) return;
    if (!agreed) return setAsking(true);
    setAsking(false);
    setLooking(true);
    setNote("");
    const r = await identify(api, home, { species: typed });
    if (!alive.current) return;
    setLooking(false);
    if ("text" in r) return setNote(r.text);
    const c = r.found.candidates[0];
    setFresh(c);
    setSpecies(c.name_de);
    setDraft((d) => ({ ...d, waterDays: c.care.water_days }));
  }
  async function save() {
    if (!name) return;
    setBusy("save");
    setError("");
    try {
      const file = uri ? await photo.current!.catch(() => { throw new ApiError("photo", "Dieses Foto lässt sich nicht lesen. Nimm ein anderes."); }) : uri === null ? null : undefined;
      await api.updatePlant(home, plant.id, {
        name, room: cleanText(draft.room), place: cleanText(draft.place), water_days: draft.waterDays, remind: draft.remind,
        // Der Steckbrief gehört zur Art. Bei einer anderen Art gilt der alte nicht mehr
        ...(fresh && typed === fresh.name_de ? { species: typed, species_latin: fresh.name_botanical, care: fresh.care } : changed ? { species: typed, species_latin: null, care: null } : {}),
      }, file);
      await refresh();
      router.back();
    } catch (e) {
      setError(errorText(e));
      setBusy(null);
    }
  }
  const remove = () => Alert.alert(`${plant.name} löschen?`, "Das Logbuch und alle Fotos verschwinden mit, für alle im Haushalt. Das lässt sich nicht rückgängig machen.", [
    { text: "Abbrechen", style: "cancel" },
    { text: "Löschen", style: "destructive", onPress: async () => {
      setBusy("remove");
      setError("");
      try {
        await api.removePlant(plant.id);
        router.dismissTo("/plants");
        await refresh();
      } catch (e) {
        setError(errorText(e));
        setBusy(null);
      }
    } },
  ]);
  const choose = () => askPhoto((u) => {
    setUri(u);
    photo.current = preparePhoto(render, u);
    photo.current.catch(() => {});
  }, uri || (uri === undefined && plant.photo) ? () => setUri(null) : undefined);

  const got = fresh && typed === fresh.name_de;
  return (
    <Screen title={`${plant.name} bearbeiten`} modal>
      <View style={{ gap: space.m }}>
        <Hero plant={uri === null ? { ...plant, photo: null } : plant} uri={uri} height={180} onPress={choose} />
        <Button title={plant.photo || uri ? "Foto ändern" : "Foto dazu"} kind="quiet" onPress={choose} disabled={!!busy} />
      </View>
      {asking ? <Consent onYes={() => { setConsent(true); fetchCare(true); }} onNo={() => setAsking(false)} /> : (
        <View style={{ gap: space.m }}>
          <Field label="Art" value={species} onChangeText={(t) => { setSpecies(t); setNote(""); }} maxLength={SPECIES_MAX} placeholder="zum Beispiel Efeu" returnKeyType="done" editable={!looking} />
          {got ? <Text kind="small" tone="muted">Steckbrief für {fresh.name_botanical} ist da. {AI_NOTE}</Text>
            : typed && (changed || !plant.care) && <Button title="Steckbrief holen" kind="quiet" onPress={() => { fetchCare(); }} loading={looking} />}
          {!got && changed && plant.care && <Text kind="small" tone="muted">Der alte Steckbrief passt nicht mehr und verschwindet beim Speichern.</Text>}
          <ErrorText>{note}</ErrorText>
        </View>
      )}
      <PlantForm draft={draft} onChange={(part) => setDraft((d) => ({ ...d, ...part }))} />
      <View style={{ gap: space.s }}>
        <ErrorText>{error}</ErrorText>
        <Button title="Speichern" onPress={save} loading={busy === "save"} disabled={!name || !!busy || looking} />
        <Button title="Pflanze löschen" kind="quiet" onPress={remove} loading={busy === "remove"} disabled={!!busy} />
      </View>
    </Screen>
  );
}
