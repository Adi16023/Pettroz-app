import type { Equipment, Shift } from "../../core/types";
import type { FinanceDoc } from "./shared";
import { businessKey } from "./cash-model";

type Fuel = "petrol" | "diesel" | "premium" | "power";
type Bucket = "MS" | "HSD" | "POWER" | "LUBE" | "FMCG";
export interface StockDip {
  id?: string; equipmentId: string; at?: string; qty?: number | null; bookQty?: number | null;
  status?: string; shiftLabel?: string;
}
const round2 = (n: number) => Math.round(n * 100) / 100;
/** Tank stock is KL. Liquid figures are litres when |amount| ≥ 1000 (legacy mis-saves), otherwise KL. */
export function stockKl(value?: number | null) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.abs(n) < 1000 ? n : n / 1000 : 0;
}
/** Alias matching web `storedKl` — product name is unused; kept for call-site parity. */
export function storedKl(_name: string | null | undefined, amount: number | null | undefined) {
  return stockKl(amount);
}
/** Fuel purchase / sale line qty entered as litres → KL for tank books. */
export function litresAsKl(litres: number | null | undefined) {
  const value = Number(litres);
  if (!Number.isFinite(value)) return 0;
  return value / 1000;
}
export function klAsLitres(kl: number | null | undefined) {
  return round2(stockKl(kl) * 1000);
}
function bucket(name?: string | null): Bucket {
  const text = (name ?? "").toLowerCase();
  if (/kinley|fmcg/.test(text)) return "FMCG";
  if (/servo|castrol|lube|\boil\b/.test(text)) return "LUBE";
  if (/diesel|hsd|xtramile|xtragreen|turbojet/.test(text)) return "HSD";
  if (/power|xtra|xp\d+|speed/.test(text)) return "POWER";
  return "MS";
}
function fuelOf(name?: string | null, product?: Bucket): Fuel | null {
  const text = (name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (/power diesel|premium diesel|xtragreen|turbojet|v-power diesel|hi-speed diesel/.test(text)) return "power";
  if (/diesel|hsd|xtramile/.test(text)) return "diesel";
  if (/premium|xtra|xp\d+|speed|power/.test(text)) return "premium";
  if (/\bms\b|petrol/.test(text)) return "petrol";
  return product === "HSD" ? "diesel" : product === "POWER" ? "premium" : product === "MS" ? "petrol" : null;
}
function shiftOrder(label: string, at: string) {
  const text = label.toLowerCase();
  if (text.includes("night")) return 2;
  if (text.includes("even")) return 1;
  if (text.includes("morn")) return 0;
  const hour = new Date(Date.parse(at) + 330 * 60000).getUTCHours();
  return hour >= 6 && hour < 14 ? 0 : hour >= 14 && hour < 22 ? 1 : 2;
}
interface Event { at: string; day: string; shift: number; actual?: number; received?: number; sold?: number }
/**
 * Quantity-only port of load-desk.withLiveTankStock -> readingsFromDesk -> currentTankStockLitres.
 * The synthetic opening/cost rows do not affect current stock: latest dip resets the base, then only
 * strictly later receipts/sales apply; without a dip the server snapshot is the fallback base.
 */
export function reconstructedFuelStock(input: {
  tanks: Equipment[]; nozzles: Equipment[]; shifts: Shift[]; documents: FinanceDoc[];
  dips: StockDip[]; businessDayEnd?: string; now?: string;
}): Equipment[] {
  const cutoff = input.businessDayEnd ?? "00:00";
  const to = businessKey(input.now ?? new Date().toISOString(), cutoff);
  const tanks = input.tanks.filter(tank => tank.active !== false).map((tank, index, active) => {
    const product = bucket(tank.productName || tank.label);
    const fuel = fuelOf(tank.productName, product);
    const labels = { petrol: "Petrol", diesel: "Diesel", premium: "Premium Petrol", power: "Power Diesel" };
    const same = active.filter(item => fuelOf(item.productName, bucket(item.productName || item.label)) === fuel);
    return { ...tank, fuel, title: tank.label?.trim() || (fuel ? same.length > 1 ? `${labels[fuel]} ${index + 1}` : labels[fuel] : "") };
  });
  const events = new Map(tanks.map(tank => [tank.id, [] as Event[]]));
  const target = (name: string | undefined, fuel: Fuel) => {
    const needle = name?.trim().toLowerCase();
    return (needle ? tanks.find(tank => tank.title.toLowerCase() === needle || tank.id === name || tank.productName?.toLowerCase() === needle) : undefined)
      ?? tanks.find(tank => tank.fuel === fuel);
  };
  const add = (tankId: string | undefined, event: Event) => {
    if (tankId && event.day >= "1970-01-01" && event.day <= to) events.get(tankId)?.push(event);
  };
  for (const doc of input.documents) {
    if (doc.kind !== "purchase" || doc.category === "lube" || doc.status.toLowerCase() === "cancelled") continue;
    const tankName = /^Tank:\s*(.+)$/m.exec(doc.note ?? "")?.[1]?.trim();
    const date = doc.docDate.slice(0, 10);
    const when = /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T12:00:00+05:30` : doc.createdAt || doc.docDate;
    for (const line of doc.lines.filter(line => ["MS", "HSD", "POWER"].includes(bucket(line.productName)))) {
      const fuel = fuelOf(line.productName, bucket(line.productName));
      if (!fuel) continue;
      const litres = round2(stockKl(line.qtyReceived ?? line.qty) * 1000);
      if (litres <= 0) continue;
      add(target(tankName, fuel)?.id, { at: when, day: date || businessKey(when, cutoff), shift: shiftOrder("", when), received: litres });
    }
  }
  for (const doc of input.documents) {
    if (doc.kind !== "sale" || doc.status === "cancelled" || ["other_income", "shift_credit"].includes(doc.category ?? "")) continue;
    const line = doc.lines[0];
    if (!line || line.qty <= 0) continue;
    const nozzle = input.nozzles.find(nozzle => nozzle.id === line.equipmentId);
    const product = doc.category === "shift_lube" ? bucket(line.productName) === "FMCG" ? "FMCG" : "LUBE" : bucket(line.productName);
    const fuel = fuelOf(nozzle?.productName, nozzle ? bucket(nozzle.productName) : undefined) ?? fuelOf(null, product);
    if (!fuel) continue;
    const tank = nozzle ? tanks.find(tank => tank.id === nozzle.parentId) ?? target(undefined, fuel) : target(undefined, fuel);
    const at = doc.createdAt || doc.docDate;
    const shift = input.shifts.find(shift => shift.id === doc.shiftId) as (Shift & { type?: string }) | undefined;
    add(tank?.id, { at, day: businessKey(at, cutoff), shift: shiftOrder(`${shift?.type ?? ""} ${shift?.label ?? ""}`, at), sold: round2(line.qty) });
  }
  const lastDips = new Map<string, StockDip>();
  for (const dip of [...input.dips].sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""))) {
    if (!dip.at || dip.status?.toLowerCase() === "rejected" || businessKey(dip.at, cutoff) < "1970-01-01" || businessKey(dip.at, cutoff) > to) continue;
    lastDips.set(dip.equipmentId, dip);
  }
  for (const dip of lastDips.values()) {
    if (!dip.at || !tanks.find(tank => tank.id === dip.equipmentId)?.fuel) continue;
    add(dip.equipmentId, { at: dip.at, day: businessKey(dip.at, cutoff), shift: shiftOrder(dip.shiftLabel ?? "", dip.at), actual: round2(stockKl(dip.qty ?? 0) * 1000) });
  }
  return tanks.map(tank => {
    const ordered = (events.get(tank.id) ?? []).sort((a, b) => a.day.localeCompare(b.day) || a.shift - b.shift || a.at.localeCompare(b.at));
    const dip = [...ordered].reverse().find(event => event.actual != null);
    const movements = dip ? ordered.filter(event => event.at > dip.at) : ordered;
    const stock = movements.reduce((n, event) => n + (event.received ?? 0) - (event.sold ?? 0), dip?.actual ?? stockKl(tank.liveQty) * 1000);
    return { id: tank.id, label: tank.label, productName: tank.productName, kind: tank.kind, productId: tank.productId,
      active: tank.active, capacity: stockKl(tank.capacity), liveQty: Math.max(0, stock) / 1000 };
  });
}
