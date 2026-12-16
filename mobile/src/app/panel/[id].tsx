import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, View } from "react-native";
import { History, NowValues, PANEL_METRICS, useHistory } from "@/components/measured";
import { LAYOUTS, Preview, usePanels } from "@/components/panel";
import { RemoveDevice } from "@/components/remove";
import { Button, Card, ErrorText, Icon, Row, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { asRoom, mayEdit, roomOptions, shownRooms } from "@/lib/panel/panel";
import { agoText } from "@/lib/readings";
import { useStore } from "@/lib/store";
import { color, space } from "@/lib/theme";

/** Ein Panel des Haushalts: Zustand ansehen, einstellen, entfernen. */
export default function PanelScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { household, rooms, panels, now, refresh } = useStore();
  const { panelRadio } = useBackend();
  const { data, error, load } = usePanels(household?.id);
  const panel = data?.panels.find((p) => p.id === id);
  // Der Speicher lädt jede Minute neu, die Seite nur beim Öffnen
  const own = panels.find((p) => p.id === id) ?? (panel?.latest ? asRoom(panel) : null);
  const history = useHistory(own ? id : null);
  const [pulling, setPulling] = useState(false);

  if (!panel || !household) {
    return (
      <Screen title="Panel">
        {error ? (
          <View style={{ gap: space.m }}>
            <ErrorText>{error}</ErrorText>
            <Button title="Nochmal versuchen" kind="quiet" onPress={load} />
          </View>
        ) : data ? <Text>Dieses Panel gibt es hier nicht mehr.</Text> : <ActivityIndicator color={color.accent} accessibilityLabel="Lädt" />}
      </Screen>
    );
  }
  const owner = mayEdit(household);
  const shown = rooms && shownRooms(roomOptions(rooms), panel.rooms).map((r) => rooms.find((x) => x.id === r)!.name);
  const edit = (what: "room" | "layout" | "rooms" | "place") => (owner ? {
    onPress: () => router.push({ pathname: "/panel-edit", params: { id, what } }),
    right: <Icon name="right" size={18} tint={color.muted} />,
  } : {});

  return (
    <Screen title={`Panel ${panel.name}`} refreshControl={
      <RefreshControl refreshing={pulling} tintColor={color.accent} onRefresh={async () => { setPulling(true); await Promise.all([refresh(), load(), history.load()]); setPulling(false); }} />
    }>
      <ErrorText>{error}</ErrorText>
      {own && <NowValues room={own} metrics={PANEL_METRICS} />}
      {own && <History history={history} kind="display" metrics={PANEL_METRICS} />}
      <Card>
        <Row first title="Letztes Bild" right={<Text tone="muted">{panel.imageAt ? agoText(panel.imageAt, now) : "noch keins"}</Text>} />
        <Row title="Akku" right={<Text tone="muted">{panel.battery === null ? "unbekannt" : `${panel.battery} %`}</Text>} />
      </Card>

      <View style={{ gap: space.m }}>
        <Card>
          <Preview layout={panel.layout} />
          <Row title="Layout" detail={LAYOUTS[panel.layout].name} {...edit("layout")} />
          {panel.layout === 1 && <Row title="Räume" detail={shown?.length ? shown.join(", ") : "Noch kein Sparrow"} {...edit("rooms")} />}
          <Row title="Wetterort" detail={data!.place ? `${data!.place}, für alle Panels` : "Fehlt noch, ohne ihn kein Wetter"} {...edit("place")} />
          <Row title="Steht in" detail={panel.name} {...edit("room")} />
        </Card>
        <Text kind="small" tone="muted" style={{ paddingHorizontal: space.xs }}>{owner ? "Das Bild ist ein Beispiel. Nach einer Änderung kurz eine Taste am Panel drücken, sonst dauert es bis zu 15 Minuten, nachts bis zu einer Stunde." : "Das Bild ist ein Beispiel. Ändern kann das nur, wem der Haushalt gehört."}</Text>
      </View>

      {owner && panelRadio && <Button title="WLAN wechseln" kind="quiet" onPress={() => router.push({ pathname: "/panel-setup", params: { wifi: "1" } })} />}

      {owner && (
        <RemoveDevice id={id} kind="display" title="Panel entfernen" question={`Panel „${panel.name}“ entfernen?`} action={own ? "Entfernen und löschen" : "Entfernen"}
          text={`${own ? "Was es selbst gemessen hat, wird gelöscht. Das lässt sich nicht rückgängig machen. " : ""}Es zeigt eure Werte noch bis zum nächsten Bild, danach einen neuen Code.`} />
      )}
    </Screen>
  );
}
