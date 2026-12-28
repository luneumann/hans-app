import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Picker from "expo-image-picker";
import type { Render } from "./photo";

/** Rechnet mit dem Handy um. Die Bibliothek dreht das Bild dabei richtig herum. */
export const render: Render = async (uri, edge, quality) => {
  const full = await ImageManipulator.manipulate(uri).renderAsync();
  const { width, height } = full;
  const image = Math.max(width, height) <= edge ? full
    : await ImageManipulator.manipulate(full).resize(width >= height ? { width: edge } : { height: edge }).renderAsync();
  const { base64 } = await image.saveAsync({ base64: true, compress: quality, format: SaveFormat.JPEG });
  if (!base64) throw new Error("Das Foto ließ sich nicht lesen");
  return base64;
};

export type Picked = { uri: string } | { error: string } | null;

/** null: abgebrochen. Fragt bei der Kamera nach der Erlaubnis, die Fotoauswahl braucht keine. */
export async function pickPhoto(from: "camera" | "library"): Promise<Picked> {
  const options: Picker.ImagePickerOptions = { mediaTypes: ["images"], exif: false, quality: 1 };
  try {
    if (from === "camera") {
      const { granted } = await Picker.requestCameraPermissionsAsync();
      if (!granted) return { error: "Hans darf die Kamera nicht benutzen. Erlaub es in den Einstellungen oder wähl ein Foto aus." };
    }
    const r = from === "camera" ? await Picker.launchCameraAsync(options) : await Picker.launchImageLibraryAsync(options);
    return r.canceled || !r.assets[0] ? null : { uri: r.assets[0].uri };
  } catch {
    return { error: from === "camera" ? "Die Kamera geht gerade nicht. Wähl stattdessen ein Foto aus." : "Deine Fotos lassen sich gerade nicht öffnen. Versuch es gleich noch einmal." };
  }
}
