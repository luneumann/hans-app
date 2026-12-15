import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator } from "react-native";
import { LayoutForm, PlaceForm, usePanels } from "@/components/panel";
import { RoomStep } from "@/components/setup/shared";
import { ErrorText, Screen, Text } from "@/components/ui";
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
  const { household, rooms } = useStore();
  const { data, error: failed } = usePanels(household?.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const panel = data?.panels.find((p) => p.id === id);

  async function save(job: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await job();
      router.back();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  if (!household || !mayEdit(household)) return <Screen title={TITLE[what]} modal><Text>Das darf nur, wem der Haushalt gehört.</Text></Screen>;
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
