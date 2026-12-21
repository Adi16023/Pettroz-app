import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { readToken, storeToken } from "./storage";
import { useSession } from "./session";
vi.mock("./storage", () => ({ readToken: vi.fn(), storeToken: vi.fn() }));
vi.mock("./api", async importOriginal => {
  const original = await importOriginal<typeof import("./api")>();
  return { ...original, api: vi.fn() };
});
const user = { id: "owner", name: "Test", role: "owner", outletIds: ["one"], permissionGrants: [], permissionRevokes: [] };
const outlets = [{ id: "one", name: "First", code: "ONE" }, { id: "two", name: "Second", code: "TWO" }];
const token = () => `h.${btoa(JSON.stringify({ iat: Date.now() / 1000, exp: Date.now() / 1000 + 43200 }))}.s`;
beforeEach(async () => {
  await useSession.getState().logout();
  vi.resetAllMocks();
  vi.mocked(storeToken).mockResolvedValue(undefined);
  vi.mocked(readToken).mockResolvedValue(null);
});
describe("secure session lifecycle", () => {
  it("restores a valid stored session and authorized outlets", async () => {
    const jwt = token();
    vi.mocked(readToken).mockResolvedValue(jwt);
    vi.mocked(api).mockImplementation(async path => path === "/api/me" ? user : outlets);
    await useSession.getState().restore();
    expect(useSession.getState().user?.id).toBe("owner");
    expect(useSession.getState().outletId).toBe("one");
    expect(useSession.getState().ready).toBe(true);
    expect(useSession.getState().landingSplash).toBe(false);
  });
  it("does not accept an invalid role returned by the API", async () => {
    vi.mocked(readToken).mockResolvedValue(token());
    vi.mocked(api).mockResolvedValue({ ...user, role: "invented" });
    await useSession.getState().restore();
    expect(useSession.getState().user).toBeNull();
    expect(useSession.getState().error).toBeTruthy();
  });
  it("only switches to an authorized outlet", async () => {
    vi.mocked(api).mockImplementation(async path => path === "/api/login" ? { token: token(), user } : outlets);
    await useSession.getState().login("123", "test");
    expect(useSession.getState().landingSplash).toBe(true);
    useSession.getState().setOutlet("two");
    expect(useSession.getState().outletId).toBe("two");
    expect(() => useSession.getState().setOutlet("other")).toThrow("access");
  });
  it("does not establish a session when secure persistence fails", async () => {
    vi.mocked(api).mockImplementation(async path => path === "/api/login" ? { token: token(), user } : outlets);
    vi.mocked(storeToken).mockRejectedValue(new Error("Secure storage unavailable"));
    await expect(useSession.getState().login("123", "test")).rejects.toThrow("Secure storage");
    expect(useSession.getState().user).toBeNull();
    expect(useSession.getState().busy).toBe(false);
  });
  it("does not resurrect a session after logout during restoration", async () => {
    vi.mocked(readToken).mockResolvedValue(token());
    let respond!: (value: unknown) => void;
    vi.mocked(api).mockImplementation(path => path === "/api/me" ? new Promise(resolve => { respond = resolve; }) : Promise.resolve(outlets));
    const pending = useSession.getState().restore();
    await vi.waitFor(() => expect(respond).toBeTypeOf("function"));
    await useSession.getState().logout();
    respond(user);
    await pending;
    expect(useSession.getState().user).toBeNull();
    expect(useSession.getState().token).toBeNull();
  });
  it("surfaces logout storage failures while still ending the active session", async () => {
    vi.mocked(storeToken).mockRejectedValue(new Error("Storage failed"));
    await useSession.getState().logout();
    expect(useSession.getState().user).toBeNull();
    expect(useSession.getState().error).toContain("could not be cleared");
  });
});

describe("petrozz blocks admin, hr and employee sign in", () => {
  it("rejects admin accounts at login", async () => {
    vi.mocked(api).mockResolvedValueOnce({ token: token(), user: { ...user, role: "admin" } });
    await expect(useSession.getState().login("9999999999", "pw")).rejects.toThrow(/Amigozz/);
    expect(useSession.getState().user).toBeNull();
  });
});
