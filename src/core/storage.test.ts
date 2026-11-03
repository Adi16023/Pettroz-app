import { beforeEach, describe, expect, it, vi } from "vitest";
import { readToken, storeToken } from "./storage";
const native = vi.hoisted(() => ({ OS: "ios" }));
const secure = vi.hoisted(() => ({ getItemAsync: vi.fn(), setItemAsync: vi.fn(), deleteItemAsync: vi.fn() }));
vi.mock("react-native", () => ({ Platform: native }));
vi.mock("expo-secure-store", () => secure);
beforeEach(() => {
  vi.resetAllMocks();
  native.OS = "ios";
  secure.getItemAsync.mockResolvedValue(null);
  secure.setItemAsync.mockResolvedValue(undefined);
  secure.deleteItemAsync.mockResolvedValue(undefined);
});
describe("secure storage adapter", () => {
  it("uses native secure storage, not general-purpose app storage", async () => {
    await storeToken("test");
    expect(secure.setItemAsync).toHaveBeenCalledWith("petroz.session", "test");
    secure.getItemAsync.mockResolvedValue("test");
    expect(await readToken()).toBe("test");
  });
  it("deletes the native token on sign out", async () => {
    await storeToken(null);
    expect(secure.deleteItemAsync).toHaveBeenCalledWith("petroz.session");
  });
  it("serializes login and logout writes to avoid restoring an old session", async () => {
    let finish!: () => void;
    secure.setItemAsync.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
    const login = storeToken("test");
    const logout = storeToken(null);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    expect(secure.deleteItemAsync).not.toHaveBeenCalled();
    finish();
    await Promise.all([login, logout]);
    expect(secure.deleteItemAsync).toHaveBeenCalledOnce();
  });
  it("surfaces failures but allows a later token removal", async () => {
    secure.setItemAsync.mockRejectedValue(new Error("Device locked"));
    await expect(storeToken("test")).rejects.toThrow("Device locked");
    await storeToken(null);
    expect(secure.deleteItemAsync).toHaveBeenCalledOnce();
  });
  it("keeps the web preview token session-scoped", async () => {
    native.OS = "web";
    const items = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => { items.set(key, value); },
      removeItem: (key: string) => { items.delete(key); },
    });
    await storeToken("preview");
    expect(await readToken()).toBe("preview");
    await storeToken(null);
    expect(await readToken()).toBeNull();
    expect(secure.setItemAsync).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
