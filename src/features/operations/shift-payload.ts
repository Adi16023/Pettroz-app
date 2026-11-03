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
  pumps: { id: string; label: string; opening: number; closing: number; test: number; rate: number }[];
  lubes: { productId: string; qty: number; rate: number; at?: string; time?: string }[];
  payments: { amount: number }[];
  expenses: { category: string; amount: number }[];
  adjustment: { amount: number } | null;
  entry: Record<string, unknown> & { totals?: Record<string, number>; creditSales?: CreditAllocation[]; creditReceipts?: CreditAllocation[] };
};
export function buildShiftPayload<T extends EntryInput>(input: T, submit: boolean, receiptIds: string[]) {
  for (const p of input.pumps) {
    if (![p.opening, p.closing, p.test, p.rate].every(Number.isFinite) || p.opening < 0 || p.closing < p.opening || p.test < 0 || p.test > p.closing - p.opening || p.rate <= 0) {
      throw new Error(`Check closing, testing and rate for ${p.label}. Closing cannot be below opening.`);
    }
  }
  if (Object.values(input.entry.totals ?? {}).some(v => !Number.isFinite(v) || v < 0)) throw new Error("Enter valid non-negative collection totals.");
  if (input.lubes.some(l => !l.productId || !Number.isFinite(l.qty) || !(l.qty > 0) || !Number.isFinite(l.rate) || !(l.rate >= 0))) throw new Error("Complete product sale quantities and rates.");
  if (input.expenses.some(e => !e.category.trim() || !Number.isFinite(e.amount) || !(e.amount > 0))) throw new Error("Complete expense categories and positive amounts.");
  if (input.payments.some(p => !Number.isFinite(p.amount) || !(p.amount > 0))) throw new Error("Complete payment amounts.");
  if ([...(input.entry.creditSales ?? []), ...(input.entry.creditReceipts ?? [])].some(c => !c.customerId || !Number.isFinite(c.amount) || !(c.amount > 0))) throw new Error("Complete all credit customer allocations with positive amounts.");
  if (input.adjustment && (!Number.isFinite(input.adjustment.amount) || input.adjustment.amount <= 0)) throw new Error("Enter a positive adjustment amount or choose None.");
  return {
    submit,
    pumps: input.pumps.map(p => ({ equipmentId: p.id, opening: p.opening, closing: p.closing, qty: p.closing - p.opening, test: p.test, rate: p.rate })),
    lubes: input.lubes.map(l => ({ ...l, ...(l.time || !l.at ? {} : { time: new Date(l.at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }) }) })) as (T["lubes"][number] & { time?: string })[],
    payments: input.payments as T["payments"], expenses: input.expenses as T["expenses"], adjustment: input.adjustment as T["adjustment"],
    entry: { ...input.entry, cashReceiptIds: receiptIds } as T["entry"] & { cashReceiptIds: string[] },
  };
}
