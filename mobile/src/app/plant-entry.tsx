import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { askPhoto, Hero } from "@/components/plants/parts";
import { Button, ErrorText, Field, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { render } from "@/lib/plants/camera";
import { preparePhoto, type Photo } from "@/lib/plants/photo";
import { cleanText, NOTE_MAX, type LogKind } from "@/lib/plants/plants";
import { usePlants } from "@/lib/plants/store";
import { useStore } from "@/lib/store";
import { space } from "@/lib/theme";

/** Notiz und Foto. Mit replace gehören sie zu einem eben gemachten Eintrag, der dafür ersetzt wird. */
export default function PlantEntry() {
  const { id, kind, replace } = useLocalSearchParams<{ id: string; kind: LogKind; replace?: string }>();
  const router = useRouter();
  const { api } = useBackend();
  const { household } = useStore();
  const { data, askName, refresh } = usePlants();
  const plant = data?.plants.find((p) => p.id === id);
  const [note, setNote] = useState("");
  const [uri, setUri] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null); // bleibt für einen zweiten Versuch dasselbe
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!plant || !household) return <Screen title="Eintrag" modal><Text>Diese Pflanze gibt es nicht mehr.</Text></Screen>;

  const choose = () => askPhoto((u) => { setUri(u); setPhoto(null); setError(""); }, uri ? () => { setUri(null); setPhoto(null); } : undefined);
  async function save() {
    setBusy(true);
    setError("");
    try {
      let file = photo;
      if (uri && !file) {
        file = await preparePhoto(render, uri).catch(() => { throw new Error("unlesbar"); });
        setPhoto(file);
      }
      await api.logPlants(household!.id, [plant!.id], kind, { note: cleanText(note), photo: file });
      // Erst eintragen, dann den alten löschen: So geht nie etwas verloren
      if (replace) await api.undoLog([replace]).catch(() => Alert.alert("Doppelt eingetragen", "Der alte Eintrag ließ sich nicht ersetzen. Du kannst ihn im Logbuch löschen."));
      router.back();
      await refresh();
      askName();
    } catch (e) {
      setError(e instanceof Error && e.message === "unlesbar" ? "Dieses Foto lässt sich nicht lesen. Nimm ein anderes." : errorText(e));
      setBusy(false);
    }
  }

  return (
    <Screen title={`${kind === "note" ? "Eintrag für" : kind === "watered" ? "Gegossen:" : "Behandelt:"} ${plant.name}`} modal>
      <Field label="Notiz" value={note} onChangeText={setNote} maxLength={NOTE_MAX} multiline placeholder={kind === "treated" ? "zum Beispiel Neemöl gegen Milben" : "zum Beispiel neues Blatt"} style={{ minHeight: 96, textAlignVertical: "top" }} />
      <View style={{ gap: space.m }}>
        {uri && <Hero uri={uri} height={180} onPress={choose} />}
        <Button title={uri ? "Foto ändern" : "Foto dazu"} kind="quiet" onPress={choose} disabled={busy} />
      </View>
      <View style={{ gap: space.s }}>
        <ErrorText>{error}</ErrorText>
        <Button title="Speichern" onPress={save} loading={busy} disabled={!uri && !cleanText(note)} />
      </View>
    </Screen>
  );
}
