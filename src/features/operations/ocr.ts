import * as ImagePicker from "expo-image-picker";

export type ScanSource = "camera" | "library";

const UNAVAILABLE = "Scanning needs the installed Petrozz app or a development build. It is not available in Expo Go.";

/** Lets the user take or choose a photo of a bill and runs on-device ML Kit text recognition on it. */
export async function scanBillText(source: ScanSource): Promise<string | null> {
  if (source === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error("Allow camera access in Settings to scan a bill.");
  }
  const result = source === "camera"
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
  if (result.canceled || !result.assets[0]?.uri) return null;
  let recognize: (uri: string) => Promise<{ text: string }>;
  try {
    // Loaded lazily so Expo Go (no native ML Kit) fails with a clear message instead of at app start.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    recognize = (require("@react-native-ml-kit/text-recognition") as { default: { recognize: typeof recognize } }).default.recognize;
    if (typeof recognize !== "function") throw new Error(UNAVAILABLE);
  } catch { throw new Error(UNAVAILABLE); }
  const uri = result.assets[0].uri;
  try { return (await recognize(uri)).text; }
  catch (e) {
    // Include the native error so a missing native module or a bad image can be told apart while testing.
    const detail = e instanceof Error ? e.message : String(e);
    throw new Error(`Could not read text from that image. Try a clearer, well-lit photo.\n\nDetails: ${detail}\nImage: ${uri}`);
  }
}
