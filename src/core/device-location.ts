import * as Location from "expo-location";
import type { GeoPoint } from "./geo";

export interface Reading extends GeoPoint { accuracy: number | null; mocked: boolean }

/** One high-accuracy GPS reading from the phone, asking permission first. */
export async function readPosition(): Promise<Reading> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== "granted") throw new Error("Location permission is off. Allow it in Settings to see where you are.");
  if (!(await Location.hasServicesEnabledAsync())) throw new Error("Turn on the phone's location (GPS) and try again.");
  const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: fix.coords.latitude, lng: fix.coords.longitude, accuracy: fix.coords.accuracy ?? null, mocked: Boolean(fix.mocked) };
}
