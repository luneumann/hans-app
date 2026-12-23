import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { RefreshControl } from "react-native";
import { History, NowValues, useHistory } from "@/components/measured";
import { RemoveDevice } from "@/components/remove";
import { Card, Row, Screen, Text } from "@/components/ui";
import { batteryText } from "@/lib/format";
import { batteryLevel } from "@/lib/readings";
import { useStore } from "@/lib/store";
import { color } from "@/lib/theme";

export default function RoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household, rooms, refresh } = useStore();
  const room = rooms?.find((r) => r.id === id);
  const history = useHistory(id);
  const [pulling, setPulling] = useState(false);
  const battery = batteryText(room?.battery);
  // ab 20 % im Warnstil der App
  const low = ["low", "critical"].includes(batteryLevel(room?.battery) ?? "");

  if (!room) return <Screen title="Raum"><Text>Diesen Raum gibt es hier nicht mehr.</Text></Screen>;
  return (
    <Screen title={room.name} refreshControl={
      <RefreshControl refreshing={pulling} tintColor={color.accent} onRefresh={async () => { setPulling(true); await Promise.all([refresh(), history.load()]); setPulling(false); }} />
    }>
      <NowValues room={room} />
      <History history={history} kind={room.kind} />
      {/* Sparrows am Netzteil melden keinen Akku, dann fehlt die Zeile ganz */}
      {battery && <Card><Row first title="Akku" tone={low ? "bad" : undefined} right={<Text tone={low ? "bad" : "muted"}>{battery}</Text>} /></Card>}

      {household?.role === "owner" && (
        <RemoveDevice id={room.id} kind="sparrow" title="Sparrow entfernen" question={`Sparrow „${room.name}“ entfernen?`} action="Entfernen und löschen"
          text="Sein ganzer Verlauf wird gelöscht, für alle im Haushalt. Das lässt sich nicht rückgängig machen." />
      )}
    </Screen>
  );
}
