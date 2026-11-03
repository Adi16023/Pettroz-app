import { describe, expect, it } from "vitest";
import { businessDayKey, cutoffOf, dailyOverview, mapOverviewSales, overlapsDay, paymentBooked, tenderBooked, type OperationsBooks, type OverviewSale, type OverviewShift, type SaleDocument } from "./daily-model";
import { stockLitres, stockPeriod, dateSpan, reconstructLiveTankStocks } from "./stock-trend";

const shift = (patch: Partial<OverviewShift> = {}): OverviewShift => ({
  id: "s1", outletId: "outlet", label: "Morning", startsAt: "2026-11-03T06:00:00+05:30", endsAt: "2026-11-03T14:00:00+05:30",
  status: "open", expectedCash: 0, declaredCash: null, entry: {}, ...patch,
});
const sale = (patch: Partial<OverviewSale> = {}): OverviewSale => ({
  id: "sale", shiftId: "s1", at: "2026-11-03T09:00:00+05:30", litres: 10, amount: 1000, tender: "cash", product: "MS", nozzleId: "n1", cancelled: false, ...patch,
});
const doc = (patch: Partial<SaleDocument> = {}): SaleDocument => ({
  id: "sale", outletId: "outlet", kind: "sale", status: "paid", docDate: "2026-11-03", createdAt: "2026-11-03T09:00:00+05:30",
  net: 1000, amount: 1000, shiftId: "s1", category: "shift_fuel", mode: null, lines: [{ equipmentId: "n1", qty: 10, rate: 100, amount: 1000, productName: "Petrol / MS" }], ...patch,
});
describe("Web-compatible business-day selection", () => {
  it("uses outlet cutoff in IST independent of handset timezone", () => {
    expect(businessDayKey("2026-11-04T00:29:00Z", "06:00")).toBe("2026-11-03");
    expect(businessDayKey("2026-11-04T00:30:00Z", "06:00")).toBe("2026-11-04");
    expect(businessDayKey("2026-11-03", "06:00")).toBe("2026-11-03");
    expect(cutoffOf("25:10")).toBe("00:00");
  });
  it("includes overnight overlapping shifts but not endpoint-only overlaps", () => {
    const night = shift({ startsAt: "2026-11-03T22:00:00+05:30", endsAt: "2026-11-04T06:00:00+05:30" });
    expect(overlapsDay(night, "2026-11-03")).toBe(true);
    expect(overlapsDay(night, "2026-11-04")).toBe(true);
    expect(overlapsDay(night, "2026-11-04", "06:00")).toBe(false);
  });
});
describe("Exact load-desk saved-sale mapping", () => {
  it("excludes other income and shift_credit duplicates, preserving temporary-credit book records", () => {
    const rows = mapOverviewSales([doc(), doc({ id: "income", category: "other_income" }), doc({ id: "credit", category: "shift_credit" }),
      doc({ id: "temp", category: "shift_temp_credit", mode: "temp_credit", lines: [] })]);
    expect(rows.map(r => r.id)).toEqual(["sale", "temp"]);
  });
  it("uses shop category override instead of treating arbitrary lube names as fuel", () => {
    expect(mapOverviewSales([doc({ category: "shift_lube", lines: [{ productName: "Mystery Brand", qty: 1, rate: 1000, amount: 1000 }] })])[0].product).toBe("LUBE");
    expect(mapOverviewSales([doc({ category: "shift_lube", lines: [{ productName: "Kinley", qty: 1, rate: 1000, amount: 1000 }] })])[0].product).toBe("FMCG");
  });
  it("does not create physical sales when no sale documents exist", () => {
    expect(mapOverviewSales([])).toEqual([]);
    expect(dailyOverview("2026-11-03", [shift()], [])).toEqual({ sales: 0, fuel: 0, shop: 0, cash: 0, credit: 0 });
  });
  it("preserves saved draft values without recalculating amounts from meter quantities", () => {
    expect(mapOverviewSales([doc({ status: "draft" })])).toHaveLength(1);
    expect(mapOverviewSales([doc({ net: 999 })])[0].amount).toBe(999);
  });
});
describe("Ported cash and shift-credit booking rules", () => {
  it("ignores idle-shift cash but counts declared cash if the day has sales or credit", () => {
    const s = shift({ entry: { totals: { cash: 15000 }, creditSales: [] } });
    expect(paymentBooked([s], [], "cash")).toBe(0);
    expect(paymentBooked([s], [sale()], "cash")).toBe(15000);
    expect(paymentBooked([{ ...s, entry: { ...s.entry, creditSales: [{ kind: "credit", amount: 100 }] } }], [], "cash")).toBe(15000);
  });
  it("never adds same-shift cash bills to declared cash and includes loose cash", () => {
    const s = shift({ entry: { totals: { cash: 1000 } } });
    expect(paymentBooked([s], [sale(), sale({ id: "loose", shiftId: "", amount: 200 })], "cash")).toBe(1200);
  });
  it("takes max of credit lines, declared tender and matching bills rather than summing copies", () => {
    const s = shift({ entry: { totals: { credit: 2500 }, creditSales: [{ kind: "credit", amount: 2500 }] } });
    expect(tenderBooked([s], [sale({ tender: "credit", amount: 2500 })], "credit")).toBe(2500);
    expect(tenderBooked([s], [sale({ tender: "credit", amount: 4331 })], "credit")).toBe(4331);
    expect(tenderBooked([s], [sale({ shiftId: "", tender: "credit", amount: 700 }), sale({ shiftId: "", tender: "credit", amount: 900, cancelled: true })], "credit")).toBe(3200);
  });
  it("matches dashboard saved-sales totals including its temp-credit book representation", () => {
    const s = shift({ entry: { totals: { cash: 500, credit: 100, temp_credit: 40 }, creditSales: [{ kind: "credit", amount: 100 }, { kind: "temp_credit", amount: 40 }] } });
    const summary = dailyOverview("2026-11-03", [s], [sale(), sale({ id: "shop", product: "LUBE", amount: 200, nozzleId: undefined, litres: 1 }), sale({ id: "temp", tender: "temp_credit", amount: 40, nozzleId: undefined, litres: 0 })]);
    expect(summary).toEqual({ sales: 1240, fuel: 1040, shop: 200, cash: 500, credit: 140 });
  });
  it("matches dashboard liveBills by excluding loose sales without an overlapping shift", () => {
    expect(dailyOverview("2026-11-03", [shift()], [sale({ shiftId: "", amount: 700 })])).toEqual({ sales: 0, fuel: 0, shop: 0, cash: 0, credit: 0 });
  });
  it("does not count cancelled physical sales or borrow sales from a different business day", () => {
    expect(dailyOverview("2026-11-03", [shift()], [sale({ cancelled: true }), sale({ at: "2026-11-04T09:00:00+05:30" })]).sales).toBe(0);
  });
});
function books(): OperationsBooks {
  return { cutoff: "00:00", shifts: [shift()], products: [{ id: "p1", name: "Petrol", kind: "fuel", purchasePrice: 80 }],
    equipment: [{ id: "t1", label: "Tank 1", kind: "tank", productName: "Petrol" }, { id: "n1", label: "N1", kind: "nozzle", parentId: "t1", productName: "Petrol" }],
    documents: [], readings: [{ id: "prior", equipmentId: "t1", kind: "dip", qty: 10, bookQty: 10, at: "2026-11-02T18:00:00+05:30", status: "normal" },
      { id: "actual", equipmentId: "t1", kind: "dip", qty: 9, bookQty: 9, at: "2026-11-03T18:00:00+05:30", status: "normal" }],
    sales: [sale({ litres: 1000, amount: 100000 })] };
}
describe("Stock register and trend reconciliation", () => {
  it("normalizes historical KL and litre storage exactly as storedKl", () => {
    expect(stockLitres(10)).toBe(10000); expect(stockLitres(10000)).toBe(10000);
  });
  it("carries prior physical opening, matches nozzle sales to its parent tank, and calculates expected stock", () => {
    expect(stockPeriod(books(), "2026-11-03", "2026-11-03")[0]).toMatchObject({ opening: 10000, receipts: 0, sold: 1000, expected: 9000, actual: 9000, variation: 0, status: "matched" });
  });
  it("uses qtyReceived over invoiced quantity and receipt costs for weighted average", () => {
    const input = books();
    input.documents = [doc({ kind: "purchase", note: "Tank: Tank 1", lines: [{ productName: "Petrol", qty: 3, qtyReceived: 2, rate: 90, amount: 180000 } as SaleDocument["lines"][number]] }),
      doc({ id: "older-purchase", kind: "purchase", docDate: "2026-11-02", lines: [{ productName: "Petrol", qty: 1, rate: 80, amount: 80000 }] })];
    expect(stockPeriod(input, "2026-11-03", "2026-11-03")[0]).toMatchObject({ opening: 10000, receipts: 2000, expected: 11000, actual: 9000, variation: -2000, cost: 81.67, status: "shortage" });
  });
  it("retains pending/unknown dips rather than reporting false zero loss", () => {
    const input = books(); input.readings = input.readings.filter(r => r.id !== "actual");
    expect(stockPeriod(input, "2026-11-03", "2026-11-03")[0]).toMatchObject({ actual: null, variation: null, status: "pending" });
    input.readings.push({ id: "pending", equipmentId: "t1", kind: "dip", qty: 8, at: "2026-11-03T18:00:00+05:30", status: "pending" });
    expect(stockPeriod(input, "2026-11-03", "2026-11-03")[0]).toMatchObject({ actual: 8000, variation: -1000, status: "pending" });
  });
  it("bounds trend calculation work", () => {
    expect(dateSpan("2026-11-01", "2026-11-03")).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
    expect(() => dateSpan("2026-01-01", "2026-11-03")).toThrow("at most 93");
  });
  it("reconstructs current tank stocks using the last dip and only subsequent actual movements", () => {
    const input = books();
    input.documents = [doc({ id: "after-dip", createdAt: "2026-11-03T19:00:00+05:30", lines: [{ equipmentId: "n1", productName: "Petrol", qty: 100, rate: 100, amount: 10000 }] }),
      doc({ id: "before-dip", createdAt: "2026-11-03T17:00:00+05:30", lines: [{ equipmentId: "n1", productName: "Petrol", qty: 1000, rate: 100, amount: 100000 }] })];
    expect(reconstructLiveTankStocks(input, "2026-11-03")[0].liveQty).toBe(8.9);
  });
});
