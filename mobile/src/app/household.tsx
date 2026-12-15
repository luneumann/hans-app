import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, View } from "react-native";
import { Privacy } from "@/components/privacy";
import { usePanels } from "@/components/panel";
import { Button, Card, ErrorText, Icon, IconButton, Label, Row, Screen, Text } from "@/components/ui";
import type { Invite, Member } from "@/lib/api";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { shortDate } from "@/lib/format";
import { NEW_PANEL } from "@/lib/panel/panel";
import { agoText, splitRooms } from "@/lib/readings";
import { useStore } from "@/lib/store";
import { color, space } from "@/lib/theme";

export default function HouseholdScreen() {
  const { api, radio, probe, startProbe } = useBackend();
  const router = useRouter();
  const { user, household, rooms: all, now, refresh } = useStore();
  const rooms = all && splitRooms(all).ready;
  const [people, setPeople] = useState<{ id: string; members: Member[]; invites: Invite[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const hid = household?.id;
  const owner = household?.role === "owner";

  const panels = usePanels(hid);

  const load = useCallback(async () => {
    if (!hid) return;
    try {
      const [members, invites] = await Promise.all([api.members(hid), owner ? api.invites(hid) : []]);
      setPeople({ id: hid, members, invites });
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, [hid, owner]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!household || !user) return <Screen title="Haushalt"><Text>Gerade ist kein Haushalt ausgewählt.</Text></Screen>;
  const list = people?.id === hid ? people : null;

  async function act(key: string, job: () => Promise<unknown>) {
    setBusy(key);
    try {
      await job();
    } catch (e) {
      Alert.alert("Das hat nicht geklappt", errorText(e));
    }
    setBusy("");
  }

  const removeMember = (m: Member) =>
    Alert.alert(`${m.name ?? "Mitglied"} entfernen?`, "Diese Person sieht eure Werte dann nicht mehr.", [
      { text: "Abbrechen", style: "cancel" },
      { text: "Entfernen", style: "destructive", onPress: () => act(m.userId, async () => { await api.removeMember(household.id, m.userId); await load(); }) },
    ]);

  const revoke = (i: Invite) =>
    Alert.alert(`Einladung für ${i.name} zurückziehen?`, "Der Link funktioniert dann nicht mehr.", [
      { text: "Abbrechen", style: "cancel" },
      { text: "Zurückziehen", style: "destructive", onPress: () => act(i.id, async () => {
        const r = await api.revokeInvite(i.id);
        if (r === "used") Alert.alert("Schon angenommen", `${i.name} ist bereits dabei. Du kannst die Person unter „Personen“ entfernen.`);
        await load();
      }) },
    ]);

  // Frisch nachsehen: davon hängt ab, ob der ganze Verlauf gelöscht wird
  const leave = () => act("leave", async () => {
    const members = await api.members(household.id);
    const alone = members.length === 1;
    const text = alone
      ? `Du bist allein in „${household.name}“. Der Haushalt und sein ganzer Verlauf werden gelöscht. Das lässt sich nicht rückgängig machen.`
      : owner
        ? `„${household.name}“ geht an das Mitglied über, das am längsten dabei ist. Du siehst die Werte dann nicht mehr.`
        : `Du siehst die Werte von „${household.name}“ dann nicht mehr.`;
    Alert.alert(alone ? "Austreten und löschen?" : "Austreten?", text, [
      { text: "Abbrechen", style: "cancel" },
      { text: alone ? "Löschen" : "Austreten", style: "destructive", onPress: () => act("leave", async () => {
        await api.leaveHousehold(household.id);
        router.dismissTo("/");
        await refresh();
      }) },
    ]);
  });

  return (
    <Screen title="Haushalt">
      <Card>
        <Row first title={household.name} detail={owner ? null : "Nur ansehen"}
          right={owner && <IconButton name="pencil" label="Haushalt umbenennen" tint={color.accent} onPress={() => router.push({ pathname: "/rename", params: { what: "household" } })} />} />
      </Card>

      <View style={{ gap: space.m }}>
        <View>
        <Label>Räume</Label>
        {rooms?.length ? (
          <Card>
            {rooms.map((r, i) => (
              <Row key={r.id} first={i === 0} title={r.name} detail={r.outdoor ? "draußen" : null}
                right={owner && <IconButton name="pencil" label={`${r.name} umbenennen`} tint={color.accent} onPress={() => router.push({ pathname: "/rename", params: { what: "room", id: r.id } })} />} />
            ))}
          </Card>
        ) : (
          <Text tone="muted" style={{ paddingHorizontal: space.xs }}>Noch kein Sparrow.</Text>
        )}
        </View>
        {owner && radio && <Button title="Sparrow hinzufügen" kind="quiet" onPress={() => router.push("/setup")} />}
      </View>

      <View style={{ gap: space.m }}>
        <View>
          <Label>Panels</Label>
          {panels.error ? (
            <View style={{ gap: space.m }}>
              <ErrorText>{panels.error}</ErrorText>
              <Button title="Nochmal versuchen" kind="quiet" onPress={panels.load} />
            </View>
          ) : !panels.data ? (
            <ActivityIndicator color={color.accent} style={{ padding: space.l }} accessibilityLabel="Lädt" />
          ) : panels.data.panels.length ? (
            <Card>
              {panels.data.panels.map((p, i) => {
                const unfinished = owner && p.name === NEW_PANEL;
                return (
                  <Row key={p.id} first={i === 0} title={p.name} detail={unfinished ? "Einrichten fortsetzen" : p.imageAt ? `Letztes Bild ${agoText(p.imageAt, now)}` : "Noch kein Bild"}
                    onPress={() => router.push(unfinished ? { pathname: "/panel-setup", params: { resume: p.id } } : { pathname: "/panel/[id]", params: { id: p.id } })}
                    right={<Icon name="right" size={18} tint={color.muted} />} />
                );
              })}
            </Card>
          ) : (
            <Text tone="muted" style={{ paddingHorizontal: space.xs }}>{owner ? "Noch kein Panel." : "Noch kein Panel. Einrichten kann es nur, wem der Haushalt gehört."}</Text>
          )}
        </View>
        {owner && <Button title="Panel einrichten" kind="quiet" onPress={() => router.push("/panel-setup")} />}
      </View>

      <View style={{ gap: space.m }}>
        <View>
          <Label>Personen</Label>
          {list ? (
            <Card>
              {list.members.map((m, i) => {
                const me = m.userId === user.id;
                const role = m.role === "owner" ? "Besitzer" : "Mitglied";
                return (
                  <Row key={m.userId} first={i === 0} title={me ? "Du" : m.name ?? role} detail={me || m.name ? role : null}
                    right={busy === m.userId ? <ActivityIndicator /> : owner && !me && <IconButton name="close" label={`${m.name ?? role} entfernen`} tint={color.muted} onPress={() => removeMember(m)} />} />
                );
              })}
              {list.invites.map((i) => (
                <Row key={i.id} title={i.name} detail={`eingeladen, gilt bis ${shortDate(i.expiresAt)}`}
                  right={busy === i.id ? <ActivityIndicator /> : <IconButton name="close" label={`Einladung für ${i.name} zurückziehen`} tint={color.muted} onPress={() => revoke(i)} />} />
              ))}
            </Card>
          ) : error ? (
            <View style={{ gap: space.m }}>
              <ErrorText>{error}</ErrorText>
              <Button title="Nochmal versuchen" kind="quiet" onPress={load} />
            </View>
          ) : (
            <ActivityIndicator color={color.accent} style={{ padding: space.l }} accessibilityLabel="Lädt" />
          )}
          {list && <View style={{ paddingTop: error ? space.s : 0 }}><ErrorText>{error}</ErrorText></View>}
        </View>
        {owner && <Button title="Jemanden einladen" onPress={() => router.push("/share")} />}
      </View>

      <View>
        <Label>Mehr</Label>
        <Card>
          {owner && radio && !!rooms?.length && <Row first title="WLAN wechseln" detail="für einen Sparrow" onPress={() => router.push({ pathname: "/setup", params: { wifi: "1" } })} right={<Icon name="right" size={18} tint={color.muted} />} />}
          <Row first={!(owner && radio && rooms?.length)} title="Haushalt wechseln oder hinzufügen" onPress={() => router.push("/switch")} right={<Icon name="right" size={18} tint={color.muted} />} />
          {!probe && <Row title="Probe ansehen" detail="Hans wie ein neuer Nutzer erleben" onPress={startProbe} right={<Icon name="right" size={18} tint={color.muted} />} />}
          <Row title="Aus diesem Haushalt austreten" onPress={leave} right={busy === "leave" && <ActivityIndicator />} />
        </Card>
      </View>

      <Privacy />

      <View>
        <Label>Konto</Label>
        <Card>
          <Row first title="Abmelden" detail={user.email} onPress={() => Alert.alert("Abmelden?", "Zum Anmelden brauchst du wieder einen Code per E-Mail.", [
            { text: "Abbrechen", style: "cancel" },
            { text: "Abmelden", onPress: () => { api.signOut(); } },
          ])} />
          <Row title="Konto löschen" tone="bad" onPress={() => router.push("/delete-account")} right={<Icon name="right" size={18} tint={color.muted} />} />
        </Card>
      </View>
    </Screen>
  );
}
