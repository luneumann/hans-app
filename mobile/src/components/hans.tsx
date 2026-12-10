import { Alert, Image, Pressable } from "react-native";
import type { Mood } from "@/lib/comfort";

const FACES = {
  tired: require("../../assets/hans/tired.png"),
  okay: require("../../assets/hans/okay.png"),
  good: require("../../assets/hans/good.png"),
  glowing: require("../../assets/hans/glowing.png"),
};
const FEEL: Record<Mood, string> = { tired: "müde", okay: "ganz zufrieden", good: "zufrieden", glowing: "strahlend" };

/** Die Topfpflanze. Mit `explain` verrät ein Tipp, wonach sich ihr Gesicht richtet. */
export function Hans({ mood = "good", size = 170, explain }: { mood?: Mood; size?: number; explain?: boolean }) {
  const img = <Image source={FACES[mood]} style={{ width: size, height: size }} resizeMode="contain" accessible={!explain} accessibilityLabel="Hans, eine Topfpflanze" />;
  if (!explain) return img;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Hans ist ${FEEL[mood]}. Antippen erklärt, warum.`}
      onPress={() => Alert.alert(`Hans ist ${FEEL[mood]}`, "Das Gesicht zeigt, wie angenehm es drinnen im Schnitt ist. Ideal sind 21,5 Grad und 45 % Luftfeuchtigkeit.")}
      style={({ pressed }) => pressed && { opacity: 0.7 }}
    >
      {img}
    </Pressable>
  );
}
