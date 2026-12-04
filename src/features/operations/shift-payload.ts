type CreditAllocation = { customerId: string | null; amount: number };
export type ShiftReviewAction = "approve" | "return" | "reopen" | "investigate";
export function buildReviewPayload(action: ShiftReviewAction, userId: string, reason: string, investigation: string, note: string) {
  if (action === "approve") return { status: "closed", approvedBy: userId, detail: "Approved shift" };
  if (action === "return") return { status: "open", detail: "Returned shift" };
  if (action === "reopen") {
    if (!reason.trim()) throw new Error("A reopening reason is required.");
    return { status: "open", unlockReason: reason.trim(), detail: reason.trim() };
  }
  if (!["open", "proof_requested", "resolved"].includes(investigation)) throw new Error("Choose a valid investigation status.");
  if (!note.trim()) throw new Error("An investigation note is required.");
  return { investigation, investigationNote: note.trim(), detail: `${investigation} · ${note.trim()}` };
}
type EntryInput = {
  pumps: { id: string; label: string; opening: number; closing: number; test: number; rate: number; offerId?: string | null; discount?: number }[];
  lubes: {
    productId: string; qty: number; rate: number; discount?: number; gst?: number;
    customerId?: string | null; customerName?: string; phone?: string;
    vehicle?: string; at?: string; time?: string; note?: string; docNo?: string; mode?: string;
  }[];
  payments: { amount: number }[];
  expenses: { category: string; amount: number }[];
  adjustment?: { type?: string; amount: number; note?: string } | null;
  adjustments?: { type: string; amount: number; note?: string }[];
  entry: Record<string, unknown> & { totals?: Record<string, number>; creditSales?: CreditAllocation[]; creditReceipts?: CreditAllocation[] };
};
export function buildShiftPayload<T extends EntryInput>(input: T, submit: boolean, receiptIds: string[]) {
  for (const p of input.pumps) {
    if (![p.opening, p.closing, p.test, p.rate].every(Number.isFinite) || p.opening < 0 || p.closing < p.opening || p.test < 0 || p.test > p.closing - p.opening || p.rate <= 0) {
      throw new Error(`Check closing, testing and rate for ${p.label}. Closing cannot be below opening.`);
    }
  }
  if (Object.values(input.entry.totals ?? {}).some(v => !Number.isFinite(v) || v < 0)) throw new Error("Enter valid non-negative collection totals.");
  if (input.lubes.some(l => !l.productId || !Number.isFinite(l.qty) || !(l.qty > 0) || !Number.isFinite(l.rate) || !(l.rate >= 0) || (l.discount != null && (!Number.isFinite(l.discount) || l.discount < 0 || l.discount > l.qty * l.rate)) || (l.gst != null && (!Number.isFinite(l.gst) || l.gst < 0 || l.gst > 100)))) {
    throw new Error("Complete product sale quantities, rates, discount, and GST amounts.");
  }
  if (input.lubes.some(l => {
    const name = (l.customerName ?? "").trim();
    if (!name) return false;
    const phone = (l.phone ?? "").replace(/\D/g, "");
    return !(phone.length === 10 && /^[6-9]/.test(phone));
  })) {
    throw new Error("Enter a valid 10-digit mobile for each product sale that has a customer name.");
  }
  if (input.expenses.some(e => !e.category.trim() || !Number.isFinite(e.amount) || !(e.amount > 0))) throw new Error("Complete expense categories and positive amounts.");
  if (input.payments.some(p => !Number.isFinite(p.amount) || !(p.amount > 0))) throw new Error("Complete payment amounts.");
  if ([...(input.entry.creditSales ?? []), ...(input.entry.creditReceipts ?? [])].some(c => !c.customerId || !Number.isFinite(c.amount) || !(c.amount > 0))) throw new Error("Complete all credit customer allocations with positive amounts.");
  const adjustments = (input.adjustments ?? []).filter(row => row.type === "in" || row.type === "out");
  if (adjustments.some(row => !Number.isFinite(row.amount) || !(row.amount > 0))) throw new Error("Enter a positive amount for each cash adjustment.");
  if (input.adjustment && (!Number.isFinite(input.adjustment.amount) || input.adjustment.amount <= 0)) throw new Error("Enter a positive adjustment amount or choose None.");
  return {
    submit,
    pumps: input.pumps.map(p => ({
      equipmentId: p.id, opening: p.opening, closing: p.closing, qty: p.closing - p.opening, test: p.test, rate: p.rate,
      offerId: p.offerId ?? null, discount: Number(p.discount) || 0,
    })),
    lubes: input.lubes.map(l => ({
      ...l,
      discount: Number(l.discount) || 0,
      gst: Number(l.gst) || 0,
      ...(l.time || !l.at ? {} : { time: new Date(l.at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }) }),
    })) as (T["lubes"][number] & { time?: string; discount: number; gst: number })[],
    payments: input.payments as T["payments"],
    expenses: input.expenses as T["expenses"],
    adjustments: adjustments.map(row => ({ type: row.type, amount: row.amount, note: row.note ?? "" })),
    adjustment: null,
    entry: { ...input.entry, cashReceiptIds: receiptIds } as T["entry"] & { cashReceiptIds: string[] },
  };
}
