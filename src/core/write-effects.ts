/**
 * What a write can dirty in the client cache.
 * After mutations we invalidate only the current user + matching path prefixes.
 */
export type WriteEffect =
  | "fuel-stock"
  | "shop-stock"
  | "documents"
  | "parties"
  | "shifts"
  | "readings"
  | "attendance"
  | "vendors"
  | "products"
  | "payments"
  | "banks"
  | "capital"
  | "notifications"
  | "dashboard"
  | "all";

const EFFECT_PATHS: Record<WriteEffect, readonly string[]> = {
  "fuel-stock": ["/api/equipment", "/api/products", "/api/documents", "/api/readings", "/api/dashboard"],
  "shop-stock": ["/api/products", "/api/documents", "/api/dashboard"],
  documents: ["/api/documents", "/api/dashboard"],
  parties: ["/api/parties"],
  shifts: ["/api/shifts", "/api/readings", "/api/documents", "/api/attendance", "/api/dashboard", "/api/dsr"],
  readings: ["/api/readings", "/api/equipment", "/api/dashboard"],
  attendance: ["/api/attendance", "/api/parties"],
  vendors: ["/api/vendors"],
  products: ["/api/products"],
  payments: ["/api/payment-methods", "/api/documents"],
  banks: ["/api/bank-accounts"],
  capital: ["/api/capital", "/api/transactions", "/api/documents"],
  notifications: ["/api/notifications"],
  dashboard: ["/api/dashboard"],
  all: [
    "/api/outlets", "/api/dealer", "/api/parties", "/api/products", "/api/equipment",
    "/api/shifts", "/api/readings", "/api/documents", "/api/attendance", "/api/notifications",
    "/api/payment-methods", "/api/bank-accounts", "/api/vendors", "/api/capital", "/api/transactions",
    "/api/dashboard", "/api/dsr", "/api/billing", "/api/offers", "/api/expense-categories",
  ],
};

export function pathsForWriteEffects(effects: readonly WriteEffect[]): string[] {
  const paths = new Set<string>();
  for (const effect of effects) {
    for (const path of EFFECT_PATHS[effect] ?? []) paths.add(path);
  }
  return [...paths];
}

/** Infer effects from the write URL + method so callers need not pass them every time. */
export function effectsForPath(path: string, method = "POST"): WriteEffect[] {
  const verb = method.toUpperCase();
  if (verb === "GET" || verb === "HEAD") return [];
  if (path.startsWith("/api/shifts")) return ["shifts", "notifications"];
  if (path.startsWith("/api/readings")) return ["readings", "fuel-stock"];
  if (path.startsWith("/api/billing")) return ["documents", "notifications"];
  if (path.startsWith("/api/capital") || path.startsWith("/api/transactions")) return ["capital"];
  if (path.startsWith("/api/cash-drawer-count")) return ["documents"];
  if (path.startsWith("/api/bank-accounts")) return ["banks"];
  if (path.startsWith("/api/vendors")) return ["vendors"];
  if (path.startsWith("/api/products") || path.startsWith("/api/offers")) return ["products", "shop-stock"];
  if (path.startsWith("/api/parties") || path.startsWith("/api/attendance")) return ["parties", "attendance"];
  if (path.startsWith("/api/notifications")) return ["notifications"];
  if (path.startsWith("/api/documents")) {
    return ["documents", "fuel-stock", "shop-stock", "dashboard"];
  }
  return ["all"];
}
