import { api, scoped } from "./api";
import { queryClient } from "./cache";
import type { Document, Equipment, Outlet, Party, Product, Shift } from "./types";

/** Desk list endpoints that `fetchDesk` can pull independently. */
export type DeskApiKey =
  | "outlets"
  | "dealer"
  | "parties"
  | "products"
  | "tanks"
  | "nozzles"
  | "shifts"
  | "readings"
  | "documents"
  | "attendance"
  | "activity"
  | "notifications"
  | "payments"
  | "banks"
  | "vendors"
  | "tempCredit"
  | "queries"
  | "capital";

export const ALL_DESK_KEYS: DeskApiKey[] = [
  "outlets", "dealer", "parties", "products", "tanks", "nozzles", "shifts", "readings",
  "documents", "attendance", "activity", "notifications", "payments", "banks", "vendors",
  "tempCredit", "queries", "capital",
];

/** Always loaded for shell / alerts when an outlet boots. */
export const SHELL_KEYS: DeskApiKey[] = ["outlets", "dealer", "shifts", "notifications", "tanks", "products", "parties"];

/** Keys that must not paint from a previous visit — refetch on every page that needs them. */
export const VOLATILE_DESK_KEYS: readonly DeskApiKey[] = ["tanks", "readings", "notifications", "shifts"];

export function isVolatileDeskKey(key: string) {
  return (VOLATILE_DESK_KEYS as readonly string[]).includes(key);
}

export type DeskBundle = {
  keys?: DeskApiKey[];
  outlets?: Outlet[];
  dealer?: unknown;
  parties?: Party[];
  products?: Product[];
  tanks?: Equipment[];
  nozzles?: Equipment[];
  shifts?: Shift[];
  readings?: unknown[];
  documents?: Document[];
  attendance?: unknown[];
  activity?: unknown[];
  notifications?: unknown[];
  payments?: unknown[];
  banks?: unknown[];
  vendors?: unknown[];
  tempCredit?: unknown[];
  queries?: unknown[];
  capital?: unknown[] | null;
};

async function skipDeskKey<T>(want: Set<string>, key: DeskApiKey, load: () => Promise<T>, fallback: T): Promise<T> {
  if (!want.has(key)) return fallback;
  try { return await load(); }
  catch { return fallback; }
}

/** One `/api/desk` GET when the API supports it; otherwise parallel list GETs (no shift N+1). */
export async function fetchDeskBundle(
  outletId: string,
  keys: DeskApiKey[] = SHELL_KEYS,
  signal?: AbortSignal,
): Promise<DeskBundle> {
  const fetchedKeys = [...new Set(keys.length ? keys : ALL_DESK_KEYS)];
  const want = new Set(fetchedKeys);
  try {
    const bundle = await api<DeskBundle>(
      `/api/desk?outletId=${encodeURIComponent(outletId)}&keys=${encodeURIComponent(fetchedKeys.join(","))}`,
      { signal },
    );
    if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
      throw new Error("Desk bundle unavailable.");
    }
    return { ...bundle, keys: fetchedKeys };
  } catch {
    const [outlets, dealer, parties, products, tanks, nozzles, shifts, readings, documents, attendance, activity, notifications, payments, banks, vendors, tempCredit, queries, capital] = await Promise.all([
      skipDeskKey(want, "outlets", () => api<Outlet[]>("/api/outlets", { signal }), [] as Outlet[]),
      skipDeskKey(want, "dealer", () => api(scoped("/api/dealer", outletId), { signal }), {}),
      skipDeskKey(want, "parties", () => api<Party[]>(scoped("/api/parties", outletId), { signal }), [] as Party[]),
      skipDeskKey(want, "products", () => api<Product[]>(scoped("/api/products", outletId), { signal }), [] as Product[]),
      skipDeskKey(want, "tanks", () => api<Equipment[]>(scoped("/api/equipment?kind=tank", outletId), { signal }), [] as Equipment[]),
      skipDeskKey(want, "nozzles", () => api<Equipment[]>(scoped("/api/equipment?kind=nozzle", outletId), { signal }), [] as Equipment[]),
      skipDeskKey(want, "shifts", () => api<Shift[]>(scoped("/api/shifts", outletId), { signal }), [] as Shift[]),
      skipDeskKey(want, "readings", () => api<unknown[]>(scoped("/api/readings", outletId), { signal }), [] as unknown[]),
      skipDeskKey(want, "documents", () => api<Document[]>(scoped("/api/documents", outletId), { signal }), [] as Document[]),
      skipDeskKey(want, "attendance", () => api<unknown[]>(scoped("/api/attendance", outletId), { signal }), [] as unknown[]),
      skipDeskKey(want, "activity", () => api<unknown[]>(scoped("/api/activity", outletId), { signal }), [] as unknown[]),
      skipDeskKey(want, "notifications", () => api<unknown[]>(scoped("/api/notifications", outletId), { signal }), [] as unknown[]),
      skipDeskKey(want, "payments", () => api<unknown[]>(scoped("/api/payment-methods", outletId), { signal }), [] as unknown[]),
      skipDeskKey(want, "banks", () => api<unknown[]>(scoped("/api/bank-accounts", outletId), { signal }), [] as unknown[]),
      skipDeskKey(want, "vendors", () => api<unknown[]>(scoped("/api/vendors", outletId), { signal }), [] as unknown[]),
      skipDeskKey(want, "tempCredit", () => api<unknown[]>(scoped("/api/temp-credit-customers", outletId), { signal }), [] as unknown[]),
      skipDeskKey(want, "queries", () => api<unknown[]>(scoped("/api/queries", outletId), { signal }), [] as unknown[]),
      skipDeskKey(want, "capital", () => api<unknown[] | null>(scoped("/api/capital", outletId), { signal }), null as unknown[] | null),
    ]);
    return { keys: fetchedKeys, outlets, dealer, parties, products, tanks, nozzles, shifts, readings, documents, attendance, activity, notifications, payments, banks, vendors, tempCredit, queries, capital };
  }
}

function seed(userId: string, path: string, data: unknown) {
  queryClient.setQueryData([userId, path], data);
}

/** Map a desk bundle into the same query keys `useResource` uses. */
export function seedDeskQueries(userId: string, outletId: string, bundle: DeskBundle) {
  if (bundle.outlets) queryClient.setQueryData([userId, "/api/outlets"], bundle.outlets);
  if (bundle.dealer !== undefined) seed(userId, scoped("/api/dealer", outletId), bundle.dealer);
  if (bundle.parties) seed(userId, scoped("/api/parties", outletId), bundle.parties);
  if (bundle.products) seed(userId, scoped("/api/products", outletId), bundle.products);
  if (bundle.tanks) seed(userId, scoped("/api/equipment?kind=tank", outletId), bundle.tanks);
  if (bundle.nozzles) seed(userId, scoped("/api/equipment?kind=nozzle", outletId), bundle.nozzles);
  if (bundle.shifts) seed(userId, scoped("/api/shifts", outletId), bundle.shifts);
  if (bundle.readings) seed(userId, scoped("/api/readings", outletId), bundle.readings);
  if (bundle.documents) seed(userId, scoped("/api/documents", outletId), bundle.documents);
  if (bundle.attendance) seed(userId, scoped("/api/attendance", outletId), bundle.attendance);
  if (bundle.activity) seed(userId, scoped("/api/activity", outletId), bundle.activity);
  if (bundle.notifications) queryClient.setQueryData([userId, outletId, "notifications"], bundle.notifications);
  if (bundle.payments) seed(userId, scoped("/api/payment-methods", outletId), bundle.payments);
  if (bundle.banks) seed(userId, scoped("/api/bank-accounts", outletId), bundle.banks);
  if (bundle.vendors) seed(userId, scoped("/api/vendors", outletId), bundle.vendors);
  if (bundle.tempCredit) seed(userId, scoped("/api/temp-credit-customers", outletId), bundle.tempCredit);
  if (bundle.queries) seed(userId, scoped("/api/queries", outletId), bundle.queries);
  if (bundle.capital !== undefined) seed(userId, scoped("/api/capital", outletId), bundle.capital);
}

/** Boot desk lists for an outlet via one `/api/desk` GET (or list-GET fallback). */
export async function warmDesk(userId: string, outletId: string, keys: DeskApiKey[] = SHELL_KEYS) {
  if (!userId || !outletId) return;
  try {
    const bundle = await fetchDeskBundle(outletId, keys);
    seedDeskQueries(userId, outletId, bundle);
  } catch {
    /* keep empty cache — screens will fetch on demand */
  }
}
