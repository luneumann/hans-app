import { Tabs } from "expo-router";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Segments, useBigText } from "@/components/ui";
import { usePlants } from "@/lib/plants/store";
import { color, space } from "@/lib/theme";

type Tab = "index" | "plants";

/** Klima und Pflanzen. Der Umschalter erscheint erst, wenn es einen Haushalt gibt und die Datenbank Pflanzen kennt. */
export default function TabsLayout() {
  const { available } = usePlants();
  const big = useBigText();
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.bg } }}
      tabBar={({ state, navigation }) => available && (
        <SafeAreaView edges={["bottom"]} style={{ backgroundColor: color.bg }}>
          <View style={{ width: big ? "88%" : 248, alignSelf: "center", paddingVertical: space.s }}>
            <Segments<Tab> value={state.routes[state.index].name as Tab} onChange={(k) => navigation.navigate(k)}
              options={[{ key: "index", text: "Klima" }, { key: "plants", text: "Pflanzen" }]} />
          </View>
        </SafeAreaView>
      )}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="plants" />
    </Tabs>
  );
}
