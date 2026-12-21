import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { parseFence, type Fence } from "./geo";

// Stored on this device only, per outlet, until the backend has fence fields.
const keyFor = (outletId: string) => `petroz.fence.${outletId.replace(/[^A-Za-z0-9._-]/g, "_")}`;

export async function readFence(outletId: string): Promise<Fence | null> {
  if (!outletId) return null;
  const key = keyFor(outletId);
  const raw = Platform.OS === "web" ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  return parseFence(raw);
}

export async function saveFence(outletId: string, fence: Fence | null): Promise<void> {
  if (!outletId) return;
  const key = keyFor(outletId);
  if (Platform.OS === "web") {
    if (fence) localStorage.setItem(key, JSON.stringify(fence)); else localStorage.removeItem(key);
    return;
  }
  if (fence) await SecureStore.setItemAsync(key, JSON.stringify(fence)); else await SecureStore.deleteItemAsync(key);
}
