import { create } from "zustand";
import { z } from "zod";
import { api, configureAuth, messageOf } from "./api";
import { readToken, storeToken } from "./storage";
import type { Outlet, User } from "./types";
import { sessionExpiresAt } from "./session-time";
import { clearPrivateCache } from "./cache";
import { warmDesk } from "./desk";
import { useTabBarStore } from "./tab-bar";
import { roleLoginError } from "./portal";

interface Session {
  user: User | null; token: string | null; outlets: Outlet[]; outletId: string;
  ready: boolean; busy: boolean; error: string | null; landingSplash: boolean;
  /** Full-app BrandLoader overlay (outside screen chrome / tab bar). */
  brandSplash: boolean;
  restore: () => Promise<void>;
  login: (phone: string, password: string) => Promise<void>;
  logout: (reason?: string) => Promise<void>;
  finishLandingSplash: () => void;
  showBrandSplash: () => void;
  hideBrandSplash: () => void;
  setOutlet: (id: string) => void;
  refreshIdentity: () => Promise<void>;
}
let attempt = 0;
const userSchema = z.object({
  id: z.string().min(1), name: z.string(),
  role: z.enum(["super_admin", "owner", "manager", "staff", "credit_customer", "auditor", "accounts_auditor", "admin", "hr", "employee"]),
  phone: z.string().nullable().optional(), email: z.string().nullable().optional(),
  designation: z.string().nullable().optional(),
  staffType: z.enum(["cashier", "pump_boy", "supervisor", "air_boy", "dsm", "custom"]).nullable().optional(),
  outletIds: z.array(z.string()).default([]),
  permissionGrants: z.array(z.string()).default([]),
  permissionRevokes: z.array(z.string()).default([]),
  managerCanAssign: z.boolean().optional(),
  dealerId: z.string().nullable().optional(),
  businessType: z.string().nullable().optional(),
  businessName: z.string().nullable().optional(),
  officeAddress: z.string().nullable().optional(),
});
const outletsSchema = z.array(z.object({
  id: z.string(), name: z.string(), code: z.string(), brand: z.string().nullable().optional(), city: z.string().nullable().optional(),
}));
async function loadIdentity(token: string, suppliedUser?: User) {
  if (sessionExpiresAt(token) <= Date.now()) throw new Error("Your session has expired. Please sign in again.");
  configureAuth(token, () => { void useSession.getState().logout("Your session has expired. Please sign in again."); });
  const user = userSchema.parse(suppliedUser ?? await api<unknown>("/api/me"));
  const roleError = roleLoginError(user.role);
  if (roleError) throw new Error(roleError);
  const outlets = outletsSchema.parse(await api<unknown>("/api/outlets"));
  if (sessionExpiresAt(token) <= Date.now()) throw new Error("Your session has expired. Please sign in again.");
  return { user, outlets };
}
export const useSession = create<Session>((set, get) => ({
  user: null, token: null, outlets: [], outletId: "", ready: false, busy: false, error: null, landingSplash: false, brandSplash: false,
  restore: async () => {
    const activeAttempt = ++attempt;
    set({ ready: false, error: null });
    try {
      const token = await readToken();
      if (attempt !== activeAttempt) return;
      if (!token) { set({ ready: true }); return; }
      const { user, outlets } = await loadIdentity(token);
      if (attempt !== activeAttempt) return;
      clearPrivateCache();
      const outletId = outlets[0]?.id ?? "";
      set({ user, token, outlets, outletId, ready: true });
      if (outletId) void warmDesk(user.id, outletId);
    } catch (error) {
      if (attempt !== activeAttempt) return;
      configureAuth(null);
      set({ ready: true, error: messageOf(error) });
    }
  },
  login: async (phone, password) => {
    if (get().busy) return;
    const activeAttempt = ++attempt;
    set({ busy: true, error: null });
    try {
      const result = await api<{ token: string; user: User }>("/api/login", { method: "POST", body: { phone: phone.trim(), password }, public: true });
      if (attempt !== activeAttempt) return;
      const identity = await loadIdentity(result.token, result.user);
      if (attempt !== activeAttempt) return;
      await storeToken(result.token);
      if (attempt !== activeAttempt) return;
      clearPrivateCache();
      const outletId = identity.outlets[0]?.id ?? "";
      set({ ...identity, token: result.token, outletId, ready: true, landingSplash: true });
      if (outletId) void warmDesk(identity.user.id, outletId);
    } catch (error) {
      if (attempt !== activeAttempt) return;
      configureAuth(null);
      set({ error: messageOf(error) });
      throw error;
    } finally { if (attempt === activeAttempt) set({ busy: false }); }
  },
  logout: async (reason) => {
    ++attempt;
    configureAuth(null);
    clearPrivateCache();
    useTabBarStore.setState({ holders: {} });
    set({ user: null, token: null, outlets: [], outletId: "", busy: false, ready: true, error: reason ?? null, landingSplash: false, brandSplash: false });
    try { await storeToken(null); }
    catch (error) { set({ error: `Signed out, but secure storage could not be cleared: ${messageOf(error)}` }); }
  },
  finishLandingSplash: () => set({ landingSplash: false }),
  showBrandSplash: () => set({ brandSplash: true }),
  hideBrandSplash: () => set({ brandSplash: false }),
  setOutlet: (id) => {
    if (!get().outlets.some(outlet => outlet.id === id)) throw new Error("You do not have access to that outlet.");
    clearPrivateCache();
    set({ outletId: id });
    const userId = get().user?.id;
    if (userId) void warmDesk(userId, id);
  },
  refreshIdentity: async () => {
    const token = get().token;
    if (!token) return;
    const { user, outlets } = await loadIdentity(token);
    const previous = get().outletId;
    const outletId = outlets.some(item => item.id === previous) ? previous : (outlets[0]?.id ?? "");
    clearPrivateCache();
    set({ user, outlets, outletId });
    if (outletId) void warmDesk(user.id, outletId);
  },
}));
