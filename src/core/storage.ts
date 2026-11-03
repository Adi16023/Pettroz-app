import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const key = "petroz.session";
let pendingWrite = Promise.resolve();
export async function readToken(): Promise<string | null> {
  await pendingWrite;
  if (Platform.OS === "web") return sessionStorage.getItem(key);
  return SecureStore.getItemAsync(key);
}
export async function storeToken(token: string | null): Promise<void> {
  const write = pendingWrite.then(async () => {
    if (Platform.OS === "web") {
      if (token) sessionStorage.setItem(key, token); else sessionStorage.removeItem(key);
      return;
    }
    if (token) await SecureStore.setItemAsync(key, token); else await SecureStore.deleteItemAsync(key);
  });
  pendingWrite = write.then(() => undefined, () => undefined);
  await write;
}
