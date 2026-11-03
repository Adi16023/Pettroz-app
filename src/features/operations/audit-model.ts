export type AuditNozzle = { id: string; label: string; previous: number | null; current: number | null; testing: number | null };
export type AuditFuel = { id: string; label: string; family: string; opening: number | null; receipts: number | null; actual: number | null; nozzles: AuditNozzle[] };
export type AuditData = {
  dealerName: string; sapCode: string; previousDate: string; auditDate: string; tankId: string;
  fuels: AuditFuel[]; notes: string; verifiedBy: string; designation: string; signature: string;
};
export type StockAudit = { id: string; version: number; status: "draft" | "submitted"; data: AuditData; updatedAt?: string; submittedAt?: string | null };
export type AuditSummary = Omit<StockAudit, "data"> & { auditDate: string; previousDate: string; tankId: string; verifiedBy: string };
export const nozzleSales = (n: AuditNozzle) => n.previous == null || n.current == null || n.testing == null ? null : n.current - n.previous - n.testing;
export function reconcileFuel(f: AuditFuel) {
  const sales = f.nozzles.map(nozzleSales);
  const nozzle = sales.some(n => n == null) ? null : sales.reduce<number>((sum, n) => sum + (n ?? 0), 0);
  const total = f.opening == null || f.receipts == null ? null : f.opening + f.receipts;
  const dip = total == null || f.actual == null ? null : total - f.actual;
  const variation = nozzle == null || dip == null ? null : nozzle - dip;
  const tankAllowance = f.actual == null ? null : f.actual * 0.04;
  const evaporation = variation == null || nozzle == null ? null : variation < 0 ? nozzle * (f.family === "diesel" ? 0.002 : 0.0075) : 0;
  const allowed = tankAllowance == null || evaporation == null || variation == null ? null : variation < 0 ? -(tankAllowance + evaporation) : tankAllowance;
  const within = variation == null || allowed == null ? null : variation >= 0 ? variation <= allowed : variation >= allowed;
  return { nozzle, total, dip, variation, tankAllowance, evaporation, allowed, within };
}
export const AUDIT_STOCK_ROWS = [
  ["opening", "Opening stock on previous visit (A)"], ["receipts", "Receipts (B)"], ["total", "Total stock (A + B)"],
  ["actual", "Actual stock as per dip"], ["dip", "Total sales as per dip (C)"], ["nozzle", "Sales as per DU (D)"],
  ["variation", "Variation (D - C)"], ["tankAllowance", "Allowable tank variation"], ["evaporation", "Allowable evaporation loss"],
  ["allowed", "Total allowable variation"], ["within", "Variation within limits"],
] as const;
export function validateAudit(data: AuditData, submitting: boolean) {
  if (!data.fuels.length) throw new Error("No fuel tanks are available for this audit.");
  if (data.previousDate > data.auditDate) throw new Error("Audit date cannot precede the previous visit.");
  for (const fuel of data.fuels) {
    const values = [fuel.opening, fuel.receipts, fuel.actual, ...fuel.nozzles.flatMap(n => [n.previous, n.current, n.testing])];
    if (values.some(n => n != null && (!Number.isFinite(n) || n < 0 || n > 999999999999))) throw new Error("Enter valid non-negative audit quantities.");
    if (submitting && values.some(n => n == null)) throw new Error("Complete all stock quantities and nozzle readings before submitting.");
    if (fuel.nozzles.some(n => { const sold = nozzleSales(n); return sold != null && sold < 0; })) throw new Error("Current reading must cover previous reading and testing.");
    const dip = reconcileFuel(fuel).dip;
    if (dip != null && dip < 0) throw new Error("Actual stock cannot exceed opening stock plus receipts.");
  }
  if (submitting && !data.verifiedBy.trim()) throw new Error("Verifier name is required.");
}
export function uuid() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const n = Math.floor(Math.random() * 16);
    return (c === "x" ? n : (n & 3) | 8).toString(16);
  });
}
