import type { Document, Equipment, Product, Shift } from "../../core/types";

export type SaleDocument = Document & { createdAt: string };
export type MeterReading = { id: string; equipmentId: string; equipmentKind?: string; shiftId?: string | null; kind: string; qty: number | null; bookQty?: number | null; at: string; status?: string | null; remarks?: string | null };
export type OverviewShift = Shift & {
  entry: Shift["entry"] & { totals?: Record<string, number>; creditSales?: { kind: string; amount: number }[] };
};
export type OverviewBundle = {
  shift: OverviewShift;
  nozzles: { id: string; label: string; fuel: string; opening: number; closing: number; test: number; rate: number }[];
  creditSales: { kind: string; amount: number }[];
};
export type OverviewSale = {
  id: string; shiftId: string; nozzleId?: string; at: string; amount: number; litres: number;
  tender: string; product: "MS" | "HSD" | "POWER" | "LUBE" | "FMCG"; cancelled: boolean;
};
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function cutoffOf(value: unknown): string {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : "00:00";
}
export function businessDayKey(value: string, cutoff = "00:00") {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "";
  const [hours, minutes] = cutoffOf(cutoff).split(":").map(Number);
  return new Date(timestamp + (330 - hours * 60 - minutes) * 60000).toISOString().slice(0, 10);
}
export function overlapsDay(shift: Pick<Shift, "startsAt" | "endsAt">, day: string, cutoff = "00:00") {
  const start = Date.parse(`${day}T${cutoffOf(cutoff)}:00+05:30`);
  const a = Date.parse(shift.startsAt), b = Date.parse(shift.endsAt);
  return Number.isFinite(a) && Number.isFinite(b) && a < b && a < start + 86400000 && b > start;
}
// Same bucket fallback as load-desk.saleProduct; shift_lube categorisation wins.
export function productBucket(name?: string | null, category?: string | null): OverviewSale["product"] {
  const label = name ?? "";
  const key = label.trim().toLowerCase().replace(/\s+/g, " ");
  const diesel = ["diesel", "hsd", "diesel / hsd", "diesel (hsd)", "xtramile", "xtragreen", "hi-speed diesel", "turbojet", "shell diesel", "shell v-power diesel"];
  const regular = ["petrol", "ms", "petrol / ms", "petrol (ms)", "shell petrol"];
  const premium = ["xtrapremium", "xp95", "xp100", "speed", "speed 97", "speed 100", "power", "power95", "power99", "power100", "shell v-power petrol"];
  let product: OverviewSale["product"];
  if (diesel.includes(key)) product = "HSD";
  else if (regular.includes(key)) product = "MS";
  else if (premium.includes(key) || premium.includes(key.replace(/\s+/g, ""))) product = "POWER";
  else if (/kinley|fmcg/i.test(label)) product = "FMCG";
  else if (/servo|castrol|lube|\boil\b/i.test(label)) product = "LUBE";
  else if (/diesel|hsd|xtramile|xtragreen|turbojet/i.test(label)) product = "HSD";
  else if (/power|xtra|xp\d+|speed/i.test(label)) product = "POWER";
  else product = "MS";
  return category === "shift_lube" ? product === "FMCG" ? "FMCG" : "LUBE" : product;
}
export function mapOverviewSales(documents: SaleDocument[]): OverviewSale[] {
  return documents.filter(d => d.kind === "sale" && d.category !== "other_income" && d.category !== "shift_credit").map(d => ({
    id: d.id, shiftId: d.shiftId ?? "", nozzleId: d.lines[0]?.equipmentId ?? undefined,
    at: d.createdAt, amount: d.net, litres: d.lines[0]?.qty ?? 0,
    tender: d.mode?.trim().toLowerCase() || "cash", cancelled: d.status === "cancelled",
    product: productBucket(d.lines[0]?.productName, d.category),
  }));
}
export function isCreditBookCopy(sale: OverviewSale) {
  return !sale.cancelled && ["credit", "temp_credit"].includes(sale.tender) && !sale.nozzleId && !["LUBE", "FMCG"].includes(sale.product);
}
export function shiftTakesMoney(shift: OverviewShift, sales: OverviewSale[]) {
  return sales.filter(s => !s.cancelled && s.shiftId === shift.id).reduce((sum, s) => sum + s.amount, 0) > 0
    || (shift.entry.creditSales ?? []).reduce((sum, row) => sum + row.amount, 0) > 0;
}
export function paymentBooked(shifts: OverviewShift[], sales: OverviewSale[], code: string) {
  const ids = new Set(shifts.map(s => s.id));
  const loose = sales.filter(s => !s.cancelled && s.tender === code && !ids.has(s.shiftId)).reduce((sum, s) => sum + s.amount, 0);
  const booked = shifts.reduce((sum, s) => sum + (shiftTakesMoney(s, sales) ? Number(s.entry.totals?.[code]) || 0 : 0), 0);
  return round2(booked + loose);
}
export function tenderBooked(shifts: OverviewShift[], sales: OverviewSale[], code: string) {
  const ids = new Set(shifts.map(s => s.id));
  const booked = shifts.reduce((sum, s) => {
    const lined = round2((s.entry.creditSales ?? []).filter(l => l.kind === code).reduce((n, l) => n + l.amount, 0));
    const declared = round2(Number(s.entry.totals?.[code]) || 0);
    const billed = round2(sales.filter(sale => !sale.cancelled && sale.shiftId === s.id && sale.tender === code).reduce((n, sale) => n + sale.amount, 0));
    return sum + Math.max(lined, declared, billed);
  }, 0);
  return round2(booked + sales.filter(s => !s.cancelled && !ids.has(s.shiftId) && s.tender === code).reduce((sum, s) => sum + s.amount, 0));
}
export function dailyOverview(day: string, shifts: OverviewShift[], sales: OverviewSale[], cutoff = "00:00") {
  const dayShifts = shifts.filter(s => overlapsDay(s, day, cutoff));
  const ids = new Set(dayShifts.map(s => s.id));
  const bills = sales.filter(s => !s.cancelled && ids.has(s.shiftId) && businessDayKey(s.at, cutoff) === day);
  const sold = bills;
  const fuel = round2(sold.filter(s => ["MS", "HSD", "POWER"].includes(s.product)).reduce((sum, s) => sum + s.amount, 0));
  const shop = round2(sold.filter(s => ["LUBE", "FMCG"].includes(s.product)).reduce((sum, s) => sum + s.amount, 0));
  return { sales: round2(fuel + shop), fuel, shop, cash: paymentBooked(dayShifts, bills, "cash"),
    credit: round2(tenderBooked(dayShifts, bills, "credit") + tenderBooked(dayShifts, bills, "temp_credit")) };
}
export type OperationsBooks = {
  shifts: OverviewShift[]; sales: OverviewSale[]; documents: SaleDocument[];
  equipment: Equipment[]; products: Product[]; readings: MeterReading[]; cutoff: string;
};
