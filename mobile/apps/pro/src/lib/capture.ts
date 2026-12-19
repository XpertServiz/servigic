// Picks a picture for a verification document. When the verified-pro feature is on, ID cards and the selfie must be taken
// with the camera (no gallery), so an old or someone else's photo cannot be used.
import * as ImagePicker from "expo-image-picker";

export type Picked = { uri: string; fileName?: string | null; mimeType?: string | null };

/** null = cancelled; "denied" = no camera permission. */
export async function captureImage(cameraOnly: boolean): Promise<Picked | null | "denied"> {
  if (cameraOnly) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return "denied";
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7 });
    return res.canceled || !res.assets[0] ? null : res.assets[0];
  }
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
  return res.canceled || !res.assets[0] ? null : res.assets[0];
}
