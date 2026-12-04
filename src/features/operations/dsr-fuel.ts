import { businessDayKey, overlapsDay, productBucket, round2, type OverviewSale, type OverviewShift } from "./daily-model";

export type FuelSummaryRow = {
  id: string;
  day: string;
  gun: string;
  staff: string;
  shift: string;
  opening: number;
  closing: number;
  testing: number;
  bowser: number;
  litres: number;
  rate: number;
  amount: number;
};

type Nozzle = { id: string; label: string; fuel: string };
type Reading = { shiftId?: string | null; equipmentId: string; kind: string; qty: number | null };
type Assignment = { shiftId: string; staffName?: string; nozzleIds: string[] };
type FuelProduct = { name: string; sellingPrice?: number | null; outletId?: string };

function eachDay(from: string, to: string) {
  const days: string[] = [];
  const cursor = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  while (cursor <= end) {
    const month = String(cursor.getMonth() + 1).padStart(2, "0");
    const day = String(cursor.getDate()).padStart(2, "0");
    days.push(`${cursor.getFullYear()}-${month}-${day}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function rateForFuel(name: string, products: FuelProduct[]) {
  const needle = name.trim().toLowerCase();
  const match = products.find(product => product.name.trim().toLowerCase() === needle);
  return match?.sellingPrice && match.sellingPrice > 0 ? match.sellingPrice : 0;
}

export function buildFuelSummaryRows(input: {
  from: string;
  to: string;
  shifts: OverviewShift[];
  sales: OverviewSale[];
  readings: Reading[];
  nozzles: Nozzle[];
  assignments?: Assignment[];
  fuelProducts?: FuelProduct[];
  cutoff?: string;
  shiftPick?: string;
  staffPick?: string;
}): FuelSummaryRow[] {
  const {
    from, to, shifts, sales, readings, nozzles,
    assignments = [], fuelProducts = [], cutoff = "00:00",
    shiftPick = "All", staffPick = "All staff",
  } = input;
  const days = eachDay(from, to);
  const rows: FuelSummaryRow[] = [];
  const fuelSales = sales.filter(sale => !sale.cancelled && ["MS", "HSD", "POWER"].includes(sale.product));

  for (const day of days) {
    const dayShifts = shifts.filter(shift => overlapsDay(shift, day, cutoff)
      && (shiftPick === "All" || shift.label === shiftPick));
    const fuelSaleByNozzle = new Map<string, { litres: number; amount: number; rate: number; testQty: number }>();
    for (const sale of fuelSales) {
      if (!sale.nozzleId) continue;
      if (businessDayKey(sale.at, cutoff) !== day && !dayShifts.some(shift => shift.id === sale.shiftId)) continue;
      const key = `${sale.shiftId}:${sale.nozzleId}`;
      const prior = fuelSaleByNozzle.get(key);
      fuelSaleByNozzle.set(key, {
        litres: (prior?.litres ?? 0) + sale.litres,
        amount: (prior?.amount ?? 0) + sale.amount,
        rate: sale.amount && sale.litres ? sale.amount / sale.litres : prior?.rate ?? 0,
        testQty: prior?.testQty ?? 0,
      });
    }

    for (const shift of dayShifts) {
      const shiftReadings = readings.filter(row => row.shiftId === shift.id);
      const nozzleIds = new Set<string>([
        ...shiftReadings.map(row => row.equipmentId),
        ...assignments.filter(row => row.shiftId === shift.id).flatMap(row => row.nozzleIds),
        ...[...fuelSaleByNozzle.keys()].filter(key => key.startsWith(`${shift.id}:`)).map(key => key.slice(shift.id.length + 1)),
      ]);
      for (const nozzleId of nozzleIds) {
        const nozzle = nozzles.find(row => row.id === nozzleId);
        if (!nozzle) continue;
        if (!["MS", "HSD", "POWER"].includes(productBucket(nozzle.fuel))) continue;
        const opening = shiftReadings.find(row => row.equipmentId === nozzleId && row.kind === "opening")?.qty;
        const closing = shiftReadings.find(row => row.equipmentId === nozzleId && row.kind === "closing")?.qty;
        const sale = fuelSaleByNozzle.get(`${shift.id}:${nozzleId}`);
        const testing = sale?.testQty ?? 0;
        const bowser = 0;
        const openingValue = opening ?? 0;
        const closingValue = closing ?? openingValue;
        const litresFromMeter = Math.max(0, round2(closingValue - openingValue - testing - bowser));
        const litres = sale && sale.litres > 0 ? round2(sale.litres) : litresFromMeter;
        const rate = sale?.rate && sale.rate > 0 ? sale.rate : rateForFuel(nozzle.fuel, fuelProducts);
        const amount = sale && sale.amount > 0 ? round2(sale.amount) : round2(litres * rate);
        const assigned = assignments
          .filter(row => row.shiftId === shift.id && row.nozzleIds.includes(nozzleId))
          .map(row => row.staffName)
          .filter((name): name is string => Boolean(name));
        const fallbackCashiers = Array.isArray((shift.entry as { cashierNames?: string[] }).cashierNames)
          ? (shift.entry as { cashierNames?: string[] }).cashierNames ?? []
          : [];
        const staffNames = assigned.length ? [...new Set(assigned)] : fallbackCashiers;
        const staff = staffNames.join(", ") || "Unassigned";
        if (staffPick !== "All staff" && !staffNames.includes(staffPick)) continue;
        if (opening == null && closing == null && !sale) continue;
        rows.push({
          id: `${day}:${shift.id}:${nozzleId}`,
          day,
          gun: nozzle.label,
          staff,
          shift: shift.label,
          opening: openingValue,
          closing: closingValue,
          testing,
          bowser,
          litres,
          rate,
          amount,
        });
      }
    }
  }
  return rows.sort((a, b) => a.day.localeCompare(b.day) || a.gun.localeCompare(b.gun) || a.shift.localeCompare(b.shift));
}
