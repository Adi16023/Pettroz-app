import type { Shift } from "../../core/types";
import type { Capital, FinanceDoc } from "./shared";

const rounded = (n: number) => Math.round(n * 100) / 100;
export function businessKey(value: string, endTime = "00:00") {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "";
  const [hours, minutes] = endTime.split(":").map(Number);
  return new Date(timestamp + (330 - hours * 60 - minutes) * 60_000).toISOString().slice(0, 10);
}
export function overlaps(shift: Shift, date: string, endTime: string) {
  const from = Date.parse(`${date}T${endTime}:00+05:30`);
  return Date.parse(shift.startsAt) < from + 86_400_000 && Date.parse(shift.endsAt) > from;
}
const activeSales = (docs: FinanceDoc[]) => docs.filter(doc => doc.kind === "sale" && doc.category !== "other_income"
  && doc.category !== "shift_credit" && doc.status !== "cancelled");
function takesMoney(shift: Shift, sales: FinanceDoc[]) {
  const sold = sales.filter(sale => sale.shiftId === shift.id).reduce((total, sale) => total + sale.net, 0);
  const credit = Array.isArray(shift.entry.creditSales) ? shift.entry.creditSales.reduce((total: number, line: { amount?: number }) => total + (Number(line.amount) || 0), 0) : 0;
  return sold > 0 || credit > 0;
}
export function paymentBooked(shifts: Shift[], sales: FinanceDoc[], code: string) {
  const ids = new Set(shifts.map(shift => shift.id));
  const loose = sales.filter(sale => sale.mode === code && !ids.has(sale.shiftId ?? "")).reduce((n, sale) => n + sale.net, 0);
  const booked = shifts.reduce((n, shift) => {
    const totals = shift.entry.totals as Record<string, unknown> | undefined;
    return n + (takesMoney(shift, sales) ? Number(totals?.[code]) || 0 : 0);
  }, 0);
  return rounded(loose + booked);
}
export function drawerSummary(shifts: Shift[], documents: FinanceDoc[], capital: Capital[], from: string, to: string, endTime = "00:00") {
  const sales = activeSales(documents);
  const counts = documents.filter(doc => doc.kind === "adjustment" && doc.category === "drawer_cash_count")
    .sort((a, b) => b.docDate.localeCompare(a.docDate) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const prior = counts.find(doc => doc.docDate.slice(0, 10) < from);
  const openings = documents.filter(doc => doc.kind === "adjustment" && doc.category === "opening_cash")
    .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  const deposits = documents.filter(doc => doc.kind === "receipt" && doc.category === "cash_deposit");
  const withdrawals = capital.filter(entry => entry.kind === "withdrawal" && entry.mode.trim().toLowerCase() === "cash");
  let systemCash = prior?.net ?? 0;
  let cashOpening = systemCash, cashSales = 0, deposited = 0, withdrawn = 0;
  const counted = new Set<string>();
  const cursor = new Date(`${from}T12:00:00Z`);
  while (cursor.toISOString().slice(0, 10) <= to) {
    const date = cursor.toISOString().slice(0, 10);
    const dayShifts = shifts.filter(shift => !counted.has(shift.id) && overlaps(shift, date, endTime));
    const daySales = sales.filter(sale => !counted.has(sale.shiftId ?? "") && businessKey(sale.createdAt || sale.docDate, endTime) === date);
    const cash = paymentBooked(dayShifts, daySales, "cash");
    dayShifts.forEach(shift => { if (takesMoney(shift, daySales)) counted.add(shift.id); });
    const opening = openings.filter(doc => doc.docDate.slice(0, 10) === date).at(-1)?.net ?? systemCash;
    if (date === from) cashOpening = opening;
    const deposit = deposits.filter(doc => businessKey(doc.createdAt || doc.docDate, endTime) === date).reduce((n, doc) => n + doc.net, 0);
    const withdrawal = withdrawals.filter(entry => businessKey(entry.docDate, endTime) === date).reduce((n, entry) => n + entry.amount, 0);
    cashSales += cash; deposited += deposit; withdrawn += withdrawal;
    systemCash = rounded(opening + cash - deposit - withdrawal);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  const latestCount = counts.find(doc => doc.docDate.slice(0, 10) === to);
  return { cashOpening, cashSales: rounded(cashSales), deposited: rounded(deposited), withdrawn: rounded(withdrawn), systemCash, latestCount };
}
export function parseCounts(note?: string | null): Record<string, number> {
  try { const result = JSON.parse(note ?? "{}"); return result && typeof result === "object" && !Array.isArray(result) ? result : {}; }
  catch { return {}; }
}
export function countTotal(counts: Record<string, number | string>) {
  return rounded([10, 20, 50, 100, 200, 500].reduce((n, denomination) => n + denomination * (Number(counts[String(denomination)]) || 0), 0) + (Number(counts.coins) || 0));
}
