import { describe, expect, it } from "vitest";
import type { Equipment, Shift } from "../../core/types";
import type { Capital, Customer, Draft, FinanceDoc } from "./shared";
import { businessKey, countTotal, drawerSummary, paymentBooked } from "./cash-model";
import { creditBooks, creditHealthOf, creditReminderBody, mergeVehicles, movementSign, ownCreditShifts } from "./credit-model";
import { packPurchaseNote, postPurchaseBatch, purchasePayload, purchasePayloads, unpackPurchaseNote } from "./purchase-model";
import { reportHtml, workbookBytes } from "./workbook";
import { bankingPayload } from "./banking-model";
import { catalogReport, reportCatalog, type CatalogSource } from "./catalog";
import { reconstructedFuelStock } from "./fuel-stock";

const doc = (values: Partial<FinanceDoc> = {}): FinanceDoc => ({
  id: "doc", outletId: "outlet", kind: "sale", status: "paid", docDate: "2026-11-03",
  createdAt: "2026-11-03T08:00:00Z", amount: 100, net: 100, mode: "cash", lines: [], ...values,
});
const shift = (values: Partial<Shift> = {}): Shift => ({
  id: "shift", outletId: "outlet", label: "Day", startsAt: "2026-11-03T00:30:00Z", endsAt: "2026-11-03T12:30:00Z",
  status: "open", expectedCash: 0, declaredCash: null, entry: {}, ...values,
});
const customer = (values: Partial<Customer> = {}): Customer => ({
  id: "customer", name: "Fleet", phone: "9999999999", role: "credit_customer",
  outletIds: ["outlet"], permissionGrants: [], permissionRevokes: [], outstanding: 100, ...values,
});
describe("drawer calculations adapted from the live web books", () => {
  it("uses Indian business-day boundaries independent of device timezone", () => {
    expect(businessKey("2026-11-02T22:29:00Z", "04:00")).toBe("2026-11-02");
    expect(businessKey("2026-11-02T22:30:00Z", "04:00")).toBe("2026-11-03");
    expect(businessKey("2026-11-03", "04:00")).toBe("2026-11-03");
  });
  it("counts declared shift cash once rather than adding the sale cash again", () => {
    expect(paymentBooked([shift({ entry: { totals: { cash: 80 } } })], [doc({ shiftId: "shift" })], "cash")).toBe(80);
  });
  it("ignores an empty shift's declared payment total", () => {
    expect(paymentBooked([shift({ entry: { totals: { cash: 80 } } })], [], "cash")).toBe(0);
  });
  it("recognizes credit-book-only shifts and adds loose sales separately", () => {
    expect(paymentBooked([shift({ entry: { totals: { cash: 80 }, creditSales: [{ amount: 50 }] } })], [doc()], "cash")).toBe(180);
  });
  it("uses the last opening as a replacement, not an additive movement", () => {
    const docs = [doc({ id: "new", kind: "adjustment", category: "opening_cash", net: 500, createdAt: "2026-11-03T09:00:00Z" }),
      doc({ id: "old", kind: "adjustment", category: "opening_cash", net: 300, createdAt: "2026-11-03T08:00:00Z" }), doc()];
    const result = drawerSummary([], docs, [], "2026-11-03", "2026-11-03");
    expect(result.cashOpening).toBe(500);
    expect(result.systemCash).toBe(600);
  });
  it("carries a prior drawer count and subtracts only deposits and cash withdrawals", () => {
    const entries = [{ kind: "withdrawal", amount: 40, mode: "cash", docDate: "2026-11-03" },
      { kind: "withdrawal", amount: 400, mode: "bank", docDate: "2026-11-03" },
      { kind: "investment", amount: 2000, mode: "cash", docDate: "2026-11-03" }] as Capital[];
    const docs = [doc({ kind: "adjustment", category: "drawer_cash_count", docDate: "2026-11-02", net: 200 }),
      doc(), doc({ kind: "receipt", category: "cash_deposit", net: 50 }),
      doc({ kind: "expense", net: 20 }), doc({ kind: "receipt", category: "credit_collection", net: 20 })];
    expect(drawerSummary([], docs, entries, "2026-11-03", "2026-11-03").systemCash).toBe(210);
  });
  it("does not count an overnight shift twice across a multi-day range", () => {
    const overnight = shift({ startsAt: "2026-11-03T16:30:00Z", endsAt: "2026-11-04T02:30:00Z", entry: { totals: { cash: 800 } } });
    const docs = [doc({ shiftId: "shift", createdAt: "2026-11-03T18:00:00Z" }), doc({ id: "next", shiftId: "shift", createdAt: "2026-11-04T01:00:00Z" })];
    const result = drawerSummary([overnight], docs, [], "2026-11-03", "2026-11-04");
    expect(result.cashSales).toBe(800);
  });
  it("excludes cancelled and credit-book-copy sales", () => {
    const docs = [doc({ status: "cancelled" }), doc({ category: "shift_credit" }), doc({ category: "other_income" }), doc({ id: "cash", net: 25 })];
    expect(drawerSummary([], docs, [], "2026-11-03", "2026-11-03").cashSales).toBe(25);
  });
  it("keeps end-date physical counts separate from system expected cash", () => {
    const docs = [doc(), doc({ kind: "adjustment", category: "drawer_cash_count", net: 75 })];
    const result = drawerSummary([], docs, [], "2026-11-03", "2026-11-03");
    expect(result.systemCash).toBe(100);
    expect(result.latestCount?.net).toBe(75);
    expect(countTotal({ "500": "2", "20": 3, coins: "4.5" })).toBe(1064.5);
  });
});
describe("credit shift-book folding", () => {
  it("adds unposted shift lifts without mutating server responses", () => {
    const person = customer();
    const result = creditBooks([person], [], [shift({ entry: { creditSales: [{ customerId: person.id, amount: 50 }] } })]);
    expect(result.accounts[0].outstanding).toBe(150);
    expect(result.movements[0].virtual).toBe(true);
    expect(person.outstanding).toBe(100);
  });
  it("claims a posted shift lift instead of double-counting it", () => {
    const entry = shift({ entry: { creditSales: [{ customerId: "customer", amount: 50 }] } });
    const result = creditBooks([customer()], [doc({ partyId: "customer", mode: "credit", category: "shift_credit", shiftId: "shift", net: 50 })], [entry]);
    expect(result.accounts[0].outstanding).toBe(100);
    expect(result.movements).toHaveLength(1);
  });
  it("claims one posted amount at most once when equal amounts repeat", () => {
    const entry = shift({ entry: { creditSales: [{ customerId: "customer", amount: 50 }, { customerId: "customer", amount: 50 }] } });
    const result = creditBooks([customer()], [doc({ partyId: "customer", mode: "credit", category: "shift_credit", shiftId: "shift", net: 50 })], [entry]);
    expect(result.accounts[0].outstanding).toBe(150);
    expect(result.movements).toHaveLength(2);
    expect(result.movements[1].id).toBe("shift-credit:shift:credit:customer:1");
  });
  it("folds receipt lines once and floors additional unposted receipt reductions", () => {
    const result = creditBooks([customer({ outstanding: 20 })], [], [shift({ entry: { creditReceipts: [{ customerId: "customer", amount: 50 }] } })]);
    expect(result.accounts[0].outstanding).toBe(0);
    expect(movementSign(result.movements[0])).toBe(-50);
  });
  it("matches legacy lines by normalized name and mobile", () => {
    const result = creditBooks([customer()], [], [shift({ entry: { creditSales: [{ name: " FLEET ", phone: "99999 99999", amount: 50 }] } })]);
    expect(result.accounts).toHaveLength(1);
    expect(result.accounts[0].outstanding).toBe(150);
  });
  it("keeps temporary credit separate and uses the greater server or shift due", () => {
    const result = creditBooks([customer()], [], [shift({ entry: { creditSales: [{ kind: "temp_credit", customerId: "temporary", amount: 80 }] } })],
      [{ id: "temporary", name: "Driver", phone: "", vehicle: "", outstanding: 30 }]);
    expect(result.accounts[0].outstanding).toBe(100);
    expect(result.temps[0].outstanding).toBe(80);
    expect(result.movements).toHaveLength(0);
  });
  it("shows unknown credit customers as shift-only, not writable fake records", () => {
    const result = creditBooks([], [], [shift({ entry: { creditSales: [{ name: "Unknown", phone: "1111111111", amount: 50 }] } })]);
    expect(result.accounts[0].virtual).toBe(true);
    expect(result.accounts[0].outstanding).toBe(50);
  });
  it("does not include unrelated customers' documents", () => {
    const result = creditBooks([customer()], [doc({ partyId: "other", mode: "credit" })], []);
    expect(result.movements).toHaveLength(0);
  });
  it("isolates own shift sale and receipt lines before folding, never synthesizing other customers", () => {
    const raw = shift({ entry: { creditSales: [{ customerId: "other", name: "Other", amount: 500 }, { customerId: "customer", amount: 50 }],
      creditReceipts: [{ customerId: "other", amount: 100 }, { name: "Fleet", phone: "9999999999", amount: 20 }] } });
    const filtered = ownCreditShifts([raw], customer());
    const books = creditBooks([customer()], [], filtered);
    expect(books.accounts).toHaveLength(1);
    expect(books.accounts[0].outstanding).toBe(130);
    expect(books.movements).toHaveLength(2);
    expect(books.movements.every(txn => txn.accountId === "customer")).toBe(true);
    expect(JSON.stringify(filtered)).not.toContain("Other");
  });
  it("classifies credit health and merges vehicle numbers case-insensitively", () => {
    expect(creditHealthOf(10_000, 100_000)).toBe("healthy");
    expect(creditHealthOf(50_000, 100_000)).toBe("watch");
    expect(creditHealthOf(90_000, 100_000)).toBe("critical");
    expect(mergeVehicles("ka01ab1234", ["KA01AB1234", "MH12CD5678"], null)).toEqual(["KA01AB1234", "MH12CD5678"]);
    expect(creditReminderBody({ name: "Fleet", outstanding: 1500, overdue: 200, overdueDays: 5 })).toContain("Fleet");
  });
});
const purchase = (values: Draft = {}): Draft => ({ type: "fuel", vendor: "Vendor", docNo: "INV-1", docDate: "2026-11-03",
  product: "Petrol", qty: "2000", received: "1990", rate: "80", sellingPrice: "100", amount: "160000", pay: "bank", bank: "Bank", ...values });
describe("purchase API contracts", () => {
  it("posts fuel litres converted to KL with litre prices without local stock commands", () => {
    expect(purchasePayload(purchase(), "outlet")).toMatchObject({ outletId: "outlet", kind: "purchase", status: "received", reference: "Vendor",
      partyName: "Vendor", mode: "bank", amount: 160000, net: 160000, lines: [{ productName: "Petrol", qty: 2, qtyReceived: 1.99, rate: 80, sellingPrice: 100, amount: 160000 }] });
    expect(purchasePayload(purchase(), "outlet")).not.toHaveProperty("stockQty");
  });
  describe("banking API contracts and independent gross/net amounts", () => {
    const entry = (values: Draft = {}): Draft => ({ type: "pos", party: "POS provider", docDate: "2026-11-03",
      amount: "5100", charges: "120", net: "4800", reference: "UTR", note: "Settlement", mode: "neft", ...values });
    it("preserves settlement differences instead of forcing net to gross minus fees", () => {
      expect(bankingPayload(entry(), "outlet", "owner")).toMatchObject({ kind: "settlement", category: "pos", status: "settled",
        amount: 5100, charges: 120, net: 4800, partyName: "POS provider", docNo: "POS provider", reference: "UTR" });
    });
    it("allows pending gross collections with zero received net", () => {
      expect(bankingPayload(entry({ net: "0", charges: "0", status: "pending" }), "outlet", "owner")).toMatchObject({ net: 0, amount: 5100, status: "pending" });
    });
    it("preserves existing settlement modes when editing", () => {
      expect(bankingPayload(entry(), "outlet", "owner", doc({ mode: "custom_wallet", kind: "settlement" })))
        .toMatchObject({ mode: "custom_wallet" });
    });
    it("uses the chosen transfer mode and does not normalize away bank rails", () => {
      expect(bankingPayload(entry({ type: "transfer", mode: "imps" }), "outlet", "manager"))
        .toMatchObject({ kind: "transfer", mode: "imps", status: "completed", net: 5100 });
    });
    it("posts cash deposits with the bank saved in reference and no supplier identity", () => {
      expect(bankingPayload(entry({ type: "deposit", reference: "Current account" }), "outlet", "owner"))
        .toMatchObject({ kind: "receipt", category: "cash_deposit", partyName: null, reference: "Current account", mode: "cash", amount: 5100, net: 5100 });
    });
    it("keeps new wallet settlements pending by default", () => {
      expect(bankingPayload(entry({ type: "wallet" }), "outlet", "owner")).toMatchObject({ kind: "settlement", category: "wallet", status: "pending" });
    });
    it("does not erase original charges or identifiers when editing a deposit or transfer", () => {
      const deposit = bankingPayload(entry({ type: "deposit" }), "outlet", "owner", doc({ charges: 12, docNo: "DEP-1" }));
      expect(deposit).not.toHaveProperty("charges");
      expect(deposit).not.toHaveProperty("docNo");
      expect(bankingPayload(entry({ type: "transfer" }), "outlet", "owner", doc({ charges: 12 }))).not.toHaveProperty("charges");
    });
  });
  it("posts shop selling price as a FIFO batch field", () => {
    expect(purchasePayload(purchase({ type: "shop", product: "Oil", qty: "10", received: "10", rate: "20", sellingPrice: "25", amount: "200" }), "outlet"))
      .toMatchObject({ category: "lube", lines: [{ qty: 10, qtyReceived: 10, sellingPrice: 25 }] });
    expect(purchasePayload(purchase({ type: "shop" }), "outlet")).not.toHaveProperty("mode");
  });
  it("creates draft orders with no received stock or price update", () => {
    const result = purchasePayload(purchase({ type: "order", received: "", sellingPrice: "" }), "outlet");
    expect(result).toMatchObject({ kind: "purchase_order", status: "draft" });
    expect("lines" in result && result.lines?.[0]).not.toHaveProperty("qtyReceived");
    expect("lines" in result && result.lines?.[0]).not.toHaveProperty("sellingPrice");
  });
  it("uses the backend first-line edit shape and does not invent price edits", () => {
    const result = purchasePayload(purchase(), "outlet", true);
    expect(result).toMatchObject({ line: { description: "Petrol", qty: 2, qtyReceived: 1.99, rate: 80 }, reference: "Vendor", docDate: "2026-11-03" });
    expect(result).not.toHaveProperty("lines");
    expect("line" in result && result.line).not.toHaveProperty("sellingPrice");
  });
  it("preserves structured purchase metadata and attachment identifiers", () => {
    const value = { driver: "Driver", fileId: "file-1", fileName: "invoice.pdf", remarks: "Received", pay: "bank", bank: "Bank" };
    expect(unpackPurchaseNote(packPurchaseNote(value))).toMatchObject(value);
  });
  it("rejects malformed or negative amounts before posting", () => {
    expect(() => purchasePayload(purchase({ amount: "-1" }), "outlet")).toThrow("Invoice amount");
    expect(() => purchasePayload(purchase({ docDate: "2026-02-30" }), "outlet")).toThrow("valid date");
    expect(() => purchasePayload(purchase({ sellingPrice: "" }), "outlet")).toThrow("Selling price");
  });
  it("validates and creates all product documents in one draft without client stock mutations", () => {
    const draft = purchase({ lineCount: "2", "line0.product": "Petrol", "line0.qty": "2000", "line0.received": "1990",
      "line0.rate": "80", "line0.sellingPrice": "100", "line0.amount": "160000", "line1.product": "Diesel",
      "line1.qty": "3000", "line1.received": "3000", "line1.rate": "70", "line1.sellingPrice": "90", "line1.amount": "210000" });
    const payloads = purchasePayloads(draft, "outlet");
    expect(payloads).toHaveLength(2);
    expect(payloads[1]).toMatchObject({ kind: "purchase", docNo: "INV-1", amount: 210000, lines: [{ productName: "Diesel", qty: 3, qtyReceived: 3, sellingPrice: 90 }] });
    expect(() => purchasePayloads({ ...draft, "line1.amount": "" }, "outlet")).toThrow("Invoice amount");
  });
  it("uses shop invoice quantities as received quantities on every multi-line receipt", () => {
    const payloads = purchasePayloads(purchase({ type: "shop", lineCount: "1", "line0.product": "Oil", "line0.qty": "5", "line0.rate": "20",
      "line0.sellingPrice": "25", "line0.amount": "100" }), "outlet");
    expect(payloads[0]).toMatchObject({ category: "lube", lines: [{ qty: 5, qtyReceived: 5 }] });
  });
  it("retries a partially posted invoice from the failed line without resending acknowledged lines", async () => {
    const draft = purchase({ type: "shop", lineCount: "2", "line0.product": "Oil", "line0.qty": "5", "line0.rate": "20",
      "line0.sellingPrice": "25", "line0.amount": "100", "line1.product": "Grease", "line1.qty": "4", "line1.rate": "30",
      "line1.sellingPrice": "40", "line1.amount": "120" });
    const cursor = { current: 0 };
    const acknowledged: unknown[] = [];
    await expect(postPurchaseBatch(draft, "outlet", cursor, async payload => {
      if (cursor.current === 1) throw new Error("Server rejected second line");
      acknowledged.push(payload);
    }, () => {})).rejects.toThrow("second line");
    expect(cursor.current).toBe(1);
    await postPurchaseBatch(draft, "outlet", cursor, async payload => { acknowledged.push(payload); }, () => {});
    expect(cursor.current).toBe(2);
    expect(acknowledged).toHaveLength(2);
  });
  it("sends no product if any later line fails validation", async () => {
    let calls = 0;
    await expect(postPurchaseBatch(purchase({ type: "shop", lineCount: "2", "line0.product": "Oil", "line0.qty": "5",
      "line0.rate": "20", "line0.sellingPrice": "25", "line0.amount": "100" }), "outlet", { current: 0 }, async () => { calls++; }, () => {})).rejects.toThrow();
    expect(calls).toBe(0);
  });
});
describe("complete web export catalog", () => {
  const source: CatalogSource = { from: "2026-11-01", to: "2026-11-30", documents: [], customers: [], people: [],
    products: [], tanks: [], dips: [], attendance: [], shifts: [] };
  it("builds every exact web report name with a typed empty source", () => {
    const titles = Object.values(reportCatalog).flat();
    expect(titles).toHaveLength(35);
    titles.forEach(title => {
      const report = catalogReport(title, source);
      expect(report.title).toBe(title);
      expect(report.columns.length).toBeGreaterThan(0);
      expect(report.rows).toEqual([]);
    });
  });
    describe("Fuel stock reconstruction from original web quantity flow", () => {
      const tank: Equipment = { id: "tank", kind: "tank", label: "Petrol tank", productName: "Petrol / MS", capacity: 20, liveQty: 19 };
      const nozzle: Equipment = { id: "nozzle", kind: "nozzle", label: "Nozzle", parentId: tank.id, productName: "Petrol / MS" };
      const sale = (values: Partial<FinanceDoc> = {}) => doc({ lines: [{ equipmentId: nozzle.id, productName: "Petrol / MS", qty: 100, rate: 100, amount: 10000 }], ...values });
      const receipt = (values: Partial<FinanceDoc> = {}) => doc({ kind: "purchase", docDate: "2026-11-03", lines: [{ productName: "Petrol / MS", qty: 2, qtyReceived: 1.99, rate: 80, amount: 159200 }], ...values });
      const base = { tanks: [tank], nozzles: [nozzle], shifts: [], documents: [], dips: [], now: "2026-11-03T18:00:00Z" };
      it("uses the last dip plus strictly later receipt and sale movements, not the snapshot", () => {
        const result = reconstructedFuelStock({ ...base, dips: [{ equipmentId: tank.id, at: "2026-11-03T01:00:00Z", qty: 10, status: "normal" }],
          documents: [sale({ createdAt: "2026-11-03T02:00:00Z" }), receipt()] });
        expect(result[0].liveQty).toBe(11.89);
        expect(result[0].capacity).toBe(20);
      });
      it("resets prior movements at the latest dip and does not apply simultaneous sales twice", () => {
        const result = reconstructedFuelStock({ ...base, dips: [
          { equipmentId: tank.id, at: "2026-11-02T03:00:00Z", qty: 15 },
          { equipmentId: tank.id, at: "2026-11-03T04:00:00Z", qty: 9.5 },
        ], documents: [sale({ createdAt: "2026-11-03T04:00:00Z" }), sale({ id: "later", createdAt: "2026-11-03T05:00:00Z" })] });
        expect(result[0].liveQty).toBe(9.4);
      });
      it("uses pending dips as physical bases as the web does, while rejecting rejected dips", () => {
        const result = reconstructedFuelStock({ ...base, dips: [{ equipmentId: tank.id, at: "2026-11-03T03:00:00Z", qty: 8, status: "pending" },
          { equipmentId: tank.id, at: "2026-11-03T04:00:00Z", qty: 15, status: "rejected" }] });
        expect(result[0].liveQty).toBe(8);
      });
      it("falls back to stored stock and applies historical movements when there is no dip", () => {
        const result = reconstructedFuelStock({ ...base, documents: [sale(), receipt()] });
        expect(result[0].liveQty).toBe(20.89);
      });
      it("keeps historical litre-encoded tanks and dip readings in correct KL units", () => {
        const result = reconstructedFuelStock({ ...base, tanks: [{ ...tank, capacity: 20000, liveQty: 19000 }],
          dips: [{ equipmentId: tank.id, at: "2026-11-03T03:00:00Z", qty: 9500 }] });
        expect(result[0]).toMatchObject({ capacity: 20, liveQty: 9.5 });
      });
      it("honors nozzle parent tank and purchase note tank in a same-fuel multi-tank outlet", () => {
        const second = { ...tank, id: "second", label: "Second petrol", liveQty: 5 };
        const result = reconstructedFuelStock({ ...base, tanks: [tank, second], nozzles: [{ ...nozzle, parentId: second.id }],
          documents: [sale(), receipt({ note: "Tank: Second petrol" })] });
        expect(result[0].liveQty).toBe(19);
        expect(result[1].liveQty).toBe(6.89);
      });
      it("excludes cancelled, other income and shift credit copy sales; ignores cancelled receipts", () => {
        const result = reconstructedFuelStock({ ...base, documents: [sale({ status: "cancelled" }), sale({ category: "other_income" }),
          sale({ category: "shift_credit" }), receipt({ status: "cancelled" })] });
        expect(result[0].liveQty).toBe(19);
      });
      it("uses current business date rather than selected export range and ignores future receipts", () => {
        const result = reconstructedFuelStock({ ...base, businessDayEnd: "04:00", now: "2026-11-02T22:29:00Z",
          documents: [receipt({ docDate: "2026-11-03" })] });
        expect(result[0].liveQty).toBe(19);
      });
  });
  it("preserves the web's non-obvious vendor-payments and wallet-settlement semantics with explicit notes", () => {
    const reportSource = { ...source, documents: [doc({ kind: "purchase", category: "lube", reference: "Vendor", net: 120 }),
      doc({ id: "card", mode: "card", net: 55 }), doc({ id: "settlement", kind: "settlement", net: 900 })] };
    expect(catalogReport("Vendor payments", reportSource).rows).toEqual([["Vendor", 120]]);
    expect(catalogReport("Wallet / card settlement", reportSource).rows[0][3]).toBe(55);
    expect(catalogReport("Wallet / card settlement", reportSource).rows).toHaveLength(1);
  });
});
function unzipStored(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map<string, string>();
  let offset = 0;
  while (view.getUint32(offset, true) === 0x04034b50) {
    expect(view.getUint16(offset + 8, true)).toBe(0);
    const size = view.getUint32(offset + 18, true), nameLength = view.getUint16(offset + 26, true), extraLength = view.getUint16(offset + 28, true);
    const start = offset + 30 + nameLength + extraLength;
    entries.set(new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameLength)), new TextDecoder().decode(bytes.slice(start, start + size)));
    offset = start + size;
  }
  expect(view.getUint32(offset, true)).toBe(0x02014b50);
  expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  return entries;
}
describe("native financial XLSX and PDF source", () => {
  const report = { title: "₹ Finance", subtitle: "Outlet", columns: ["Name", "Amount", "Note"], rows: [["Fleet", 1234.5, "=HYPERLINK(\"bad\")"]] };
  it("creates a complete real XLSX package with styles, relationships and numeric cells", () => {
    const entries = unzipStored(workbookBytes(report));
    expect([...entries.keys()]).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]);
    expect(entries.get("xl/worksheets/sheet1.xml")).toContain('<c r="B5" s="2"><v>1234.5</v></c>');
    expect(entries.get("xl/worksheets/sheet1.xml")).toContain("₹ Finance");
  });
  it("uses literal inline strings, not executable Excel formulas", () => {
    const xml = unzipStored(workbookBytes(report)).get("xl/worksheets/sheet1.xml")!;
    expect(xml).not.toContain("<f>");
    expect(xml).toContain("=HYPERLINK(&quot;bad&quot;)");
  });
  it("supports columns beyond Z and an empty but valid workbook", () => {
    const entries = unzipStored(workbookBytes({ title: "Wide", columns: Array.from({ length: 28 }, (_, i) => `Column ${i}`), rows: [] }));
    expect(entries.get("xl/worksheets/sheet1.xml")).toContain('ref="A4:AB4"');
  });
  it("escapes untrusted report content before printing HTML", () => {
    const html = reportHtml({ title: "<script>", columns: ["<Name>"], rows: [['<img src="bad">']] });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('<img src="bad">');
    expect(html).toContain("&lt;Name&gt;");
  });
});
