import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { LayoutForm, NEXT_IMAGE, PlaceForm, usePanels } from "@/components/panel";
import { Page, RoomStep } from "@/components/setup/shared";
import { Button, ErrorText, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { mayEdit, roomOptions, shownRooms } from "@/lib/panel/panel";
import { useStore } from "@/lib/store";
import { color } from "@/lib/theme";

const TITLE = { room: "Panel umstellen", layout: "Layout", rooms: "Räume", place: "Wetterort" };

/** Fenster für eine Einstellung: /panel-edit?id=…&what=room|layout|rooms|place */
export default function PanelEdit() {
  const { api } = useBackend();
  const router = useRouter();
  const { id, what } = useLocalSearchParams<{ id: string; what: keyof typeof TITLE }>();
  const { household, rooms, refresh } = useStore();
  const { data, error: failed } = usePanels(household?.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const panel = data?.panels.find((p) => p.id === id);

  async function save(job: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await job();
      refresh(); // die Übersicht zeigt den Namen des Panels
      if (what === "room") router.back(); // steht nur in der App
      else setSaved(true);
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  if (!household || !mayEdit(household)) return <Screen title={TITLE[what]} modal><Text>Das darf nur, wem der Haushalt gehört.</Text></Screen>;
  if (saved) {
    return (
      <Screen title={TITLE[what]} modal>
        <View accessibilityLiveRegion="polite">
          <Page title="Gespeichert" text={NEXT_IMAGE}><Button title="Fertig" onPress={() => router.back()} /></Page>
        </View>
      </Screen>
    );
  }
  if (!panel || !rooms) {
    return (
      <Screen title={TITLE[what]} modal>
        {failed ? <ErrorText>{failed}</ErrorText> : data && rooms ? <Text>Dieses Panel gibt es hier nicht mehr.</Text> : <ActivityIndicator color={color.accent} accessibilityLabel="Lädt" />}
      </Screen>
    );
  }
  const options = roomOptions(rooms);
  return (
    <Screen title={TITLE[what]} modal>
      {(what === "layout" || what === "rooms") && <LayoutForm roomsOnly={what === "rooms"} options={options} layout={panel.layout} rooms={shownRooms(options, panel.rooms)} action="Speichern" busy={busy} error={error} onSave={(l, r) => save(() => api.setPanel(id, l, r))} />}
      {what === "place" && <PlaceForm busy={busy} error={error} onPick={(p) => save(() => api.setWeatherPlace(household.id, p))} />}
      {what === "room" && <RoomStep step={{ name: panel.name, outdoor: false, busy, error }} taken={[]} title="Wo steht das Panel?" action="Speichern" indoorOnly onSave={(n) => save(() => api.updateDevice(id, n, false))} />}
    </Screen>
  );
}
