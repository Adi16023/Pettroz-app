import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, configureAuth, scoped } from "./api";
afterEach(() => { configureAuth(null); vi.unstubAllGlobals(); });
describe("API transport", () => {
  it("preserves scoped query parameters", () => {
    expect(scoped("/api/products?kind=fuel", "outlet/1")).toBe("/api/products?kind=fuel&outletId=outlet%2F1");
  });
  it("sends the existing bearer contract and JSON writes", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    configureAuth("test-token");
    expect(await api("/api/example", { method: "POST", body: { value: 1 } })).toEqual({ ok: true });
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer test-token");
    expect(fetch.mock.calls[0][1].body).toBe('{"value":1}');
    expect(fetch.mock.calls[0][1].cache).toBe("no-store");
  });
  it("surfaces server validation failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"error":"Cashier is required."}', { status: 400 })));
    await expect(api("/api/shifts")).rejects.toThrow("Cashier is required.");
  });
  it("expires only the session that sent the rejected request", async () => {
    const expire = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"error":"Expired"}', { status: 401 })));
    configureAuth("old", expire);
    await expect(api("/api/me")).rejects.toBeInstanceOf(ApiError);
    expect(expire).toHaveBeenCalledOnce();
    expire.mockClear();
    let respond!: (value: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise(resolve => { respond = resolve; })));
    const pending = api("/api/me");
    configureAuth("new", expire);
    respond(new Response('{"error":"Expired"}', { status: 401 }));
    await expect(pending).rejects.toThrow("Expired");
    expect(expire).not.toHaveBeenCalled();
  });
  it("does not expire an existing session for public/login failures", async () => {
    const expire = vi.fn();
    configureAuth("existing", expire);
    const fetch = vi.fn().mockResolvedValue(new Response('{"error":"Invalid login"}', { status: 401 }));
    vi.stubGlobal("fetch", fetch);
    await expect(api("/api/login", { public: true })).rejects.toThrow("Invalid login");
    expect(fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
    expect(expire).not.toHaveBeenCalled();
  });
  it("does not hide invalid successful responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>error</html>", { status: 200 })));
    await expect(api("/api/me")).rejects.toThrow("unreadable response");
  });
  it("handles 204 responses without inventing success data", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    expect(await api("/api/resource", { method: "DELETE" })).toBeNull();
  });
  it("warns about uncertain writes instead of encouraging a blind retry", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network request failed")));
    await expect(api("/api/documents", { method: "POST", body: { amount: 10 } })).rejects.toThrow("may have saved");
    await expect(api("/api/documents")).rejects.toThrow("Network request failed");
  });
});
