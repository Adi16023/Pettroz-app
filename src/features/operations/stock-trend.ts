import { businessDayKey, mapOverviewSales, round2, type OperationsBooks } from "./daily-model";
import type { Equipment } from "../../core/types";

export type StockPeriod = {
  tankId: string; label: string; product: string; opening: number; receipts: number; sold: number; expected: number;
  actual: number | null; variation: number | null; cost: number; impact: number | null;
  status: "pending" | "shortage" | "excess" | "matched"; warning: string | null;
};
export const stockLitres = (value: number | null | undefined) => round2(Math.abs(Number(value)) < 1000 ? Number(value || 0) * 1000 : Number(value || 0));
function fuelKey(name: string | null | undefined) {
  const text = (name ?? "").toLowerCase();
  if (/premium.*diesel|power.*diesel|xtragreen|turbojet|v-power diesel|hi-speed diesel/.test(text)) return "power";
  if (/diesel|hsd|xtramile/.test(text)) return "diesel";
  if (/premium|xtra|xp\d+|speed|power/.test(text)) return "premium";
  if (/petrol|\bms\b/.test(text)) return "petrol";
  return null;
}
type Receipt = { tankId: string; day: string; at: string; litres: number; cost: number };
function tankReceipts(books: OperationsBooks, tanks: Equipment[]): Receipt[] {
  const receipts: Receipt[] = [];
  for (const doc of books.documents.filter(d => d.kind === "purchase" && d.status !== "cancelled")) {
    const assigned = /^Tank:\s*(.+)$/im.exec(doc.note ?? "")?.[1]?.trim().toLowerCase();
    for (const line of doc.lines) {
      const family = fuelKey(line.productName);
      if (!family) continue;
      const named = assigned ? tanks.find(t => t.id === assigned || t.label.toLowerCase() === assigned || t.productName?.toLowerCase() === assigned) : undefined;
      const tank = tanks.find(t => t.id === line.equipmentId) ?? named ?? tanks.find(t => fuelKey(t.productName) === family);
      if (!tank) continue;
      const receivedLine = line as typeof line & { qtyReceived?: number | null };
      const litres = stockLitres(receivedLine.qtyReceived ?? line.qty);
      if (!(litres > 0)) continue;
      const day = doc.docDate.slice(0, 10);
      const fuelLines = doc.lines.filter(l => fuelKey(l.productName));
      const lineValue = line.amount || (fuelLines.length === 1 ? doc.net : 0);
      const cost = lineValue > 0 ? round2(lineValue / litres) : line.rate;
      receipts.push({ tankId: tank.id, day, at: `${day}T12:00:00+05:30`, litres, cost });
    }
  }
  return receipts;
}
export function stockPeriod(books: OperationsBooks, from: string, to: string, tankId = "all"): StockPeriod[] {
  const tanks = books.equipment.filter(e => e.kind === "tank" && fuelKey(e.productName));
  const nozzles = books.equipment.filter(e => e.kind === "nozzle");
  const receipts = tankReceipts(books, tanks);
  return tanks.filter(t => tankId === "all" || t.id === tankId).map(tank => {
    const dips = books.readings.filter(r => r.kind === "dip" && r.equipmentId === tank.id && r.status !== "rejected" && r.qty != null).sort((a, b) => a.at.localeCompare(b.at));
    const day = (at: string) => businessDayKey(at, books.cutoff);
    const prior = dips.filter(d => day(d.at) < from).at(-1);
    const mine = dips.filter(d => day(d.at) >= from && day(d.at) <= to);
    const first = mine[0], last = mine.at(-1);
    const received = receipts.filter(r => r.tankId === tank.id);
    const sales = books.sales.filter(s => {
      if (s.cancelled || !(s.litres > 0) || !["MS", "HSD", "POWER"].includes(s.product)) return false;
      const nozzle = nozzles.find(n => n.id === s.nozzleId);
      const target = nozzle?.parentId ? tanks.find(t => t.id === nozzle.parentId) : tanks.find(t => fuelKey(t.productName) === fuelKey(nozzle?.productName ?? s.product));
      return target?.id === tank.id && day(s.at) >= from && day(s.at) <= to;
    });
    const periodReceipts = received.filter(r => r.day >= from && r.day <= to);
    const before = first ? periodReceipts.filter(r => r.at < first.at).reduce((sum, r) => sum + r.litres, 0) : 0;
    const soldBefore = first ? sales.filter(s => s.at < first.at).reduce((sum, s) => sum + s.litres, 0) : 0;
    const opening = prior ? stockLitres(prior.qty) : first ? round2(Math.max(0, stockLitres(first.bookQty) - before + soldBefore)) : 0;
    const activeFuels = books.products.filter(p => p.kind === "fuel" && p.active !== false && (p.purchasePrice ?? 0) > 0);
    const product = activeFuels.find(p => p.name.trim().toLowerCase() === tank.productName?.trim().toLowerCase())
      ?? activeFuels.find(p => fuelKey(p.name) === fuelKey(tank.productName));
    const initialCost = received.filter(r => r.day <= from && r.cost > 0).at(-1)?.cost ?? received.find(r => r.cost > 0)?.cost ?? product?.purchasePrice ?? 0;
    const receivedQty = round2(periodReceipts.reduce((sum, r) => sum + r.litres, 0));
    const receivedValue = round2(periodReceipts.reduce((sum, r) => sum + r.litres * r.cost, 0));
    const cost = opening + receivedQty > 0 ? round2((opening * initialCost + receivedValue) / (opening + receivedQty)) : initialCost;
    const sold = round2(sales.reduce((sum, s) => sum + s.litres, 0));
    const expected = round2(opening + receivedQty - sold);
    const actual = last ? stockLitres(last.qty) : null;
    const variation = actual == null ? null : round2(actual - expected);
    const pending = !last || last.status === "pending";
    return {
      tankId: tank.id, label: tank.label, product: tank.productName ?? "", opening, receipts: receivedQty, sold, expected, actual, variation, cost,
      impact: variation == null ? null : round2(variation * cost),
      status: pending || variation == null ? "pending" : Math.abs(variation) < 0.5 ? "matched" : variation < 0 ? "shortage" : "excess",
      warning: !prior && !first ? "Opening history missing; opening is zero as in the web register. Do not treat this as a verified balance." : null,
    };
  });
}
/** Matches load-desk.withLiveTankStock: latest non-rejected dip plus subsequent recorded receipts/sales. */
export function reconstructLiveTankStocks(books: OperationsBooks, to: string): Equipment[] {
  const tanks = books.equipment.filter(e => e.kind === "tank" && fuelKey(e.productName));
  const nozzles = books.equipment.filter(e => e.kind === "nozzle");
  const receipts = tankReceipts(books, tanks).filter(r => r.day <= to);
  const sales = mapOverviewSales(books.documents).filter(s => !s.cancelled && s.litres > 0 && businessDayKey(s.at, books.cutoff) <= to);
  return tanks.map(tank => {
    const dip = books.readings.filter(r => r.equipmentId === tank.id && r.kind === "dip" && r.status !== "rejected" && r.qty != null && businessDayKey(r.at, books.cutoff) <= to).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
    const base = dip ? stockLitres(dip.qty) : stockLitres(tank.liveQty);
    const received = receipts.filter(r => r.tankId === tank.id && (!dip || r.at > dip.at)).reduce((sum, r) => sum + r.litres, 0);
    const sold = sales.filter(s => {
      if (dip && s.at <= dip.at) return false;
      const nozzle = nozzles.find(n => n.id === s.nozzleId);
      const target = nozzle?.parentId ? tanks.find(t => t.id === nozzle.parentId) : tanks.find(t => fuelKey(t.productName) === fuelKey(nozzle?.productName ?? s.product));
      return target?.id === tank.id;
    }).reduce((sum, s) => sum + s.litres, 0);
    return { ...tank, liveQty: round2(Math.max(0, base + received - sold)) / 1000, capacity: stockLitres(tank.capacity) / 1000 };
  });
}
export function dateSpan(from: string, to: string, limit = 93) {
  const days: string[] = [];
  for (let at = Date.parse(`${from}T12:00:00Z`), end = Date.parse(`${to}T12:00:00Z`); at <= end; at += 86400000) {
    if (days.length >= limit) throw new Error(`Choose at most ${limit} days for the trend.`);
    days.push(new Date(at).toISOString().slice(0, 10));
  }
  return days;
}
