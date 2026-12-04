import { describe, expect, it, vi } from "vitest";
import { reconcileFuel, validateAudit, type AuditData, type AuditFuel, type StockAudit } from "./audit-model";
import { interpolateDip } from "./dip-model";
import { buildReviewPayload, buildShiftPayload } from "./shift-payload";
import { publicBillLink } from "./public-bill";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { entryFreshness } from "./shift-entry-query";

it("refreshes shift entry prices on opening even when its cache is fresh", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  const key = ["cashier", "/api/shifts/shift-1/entry"];
  client.setQueryData(key, { nozzles: [{ rate: 100 }] });
  const fetchEntry = vi.fn(async () => ({ nozzles: [{ rate: 105 }] }));
  const observer = new QueryObserver(client, { queryKey: key, queryFn: fetchEntry, ...entryFreshness });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await vi.waitFor(() => {
      expect(observer.getCurrentResult().isFetchedAfterMount).toBe(true);
      expect(observer.getCurrentResult().data?.nozzles[0].rate).toBe(105);
    });
    expect(fetchEntry).toHaveBeenCalledTimes(1);
  } finally { unsubscribe(); client.clear(); }
});

describe("Public customer bill links", () => {
  it("uses only the explicitly configured web origin and the existing public page", () => {
    expect(publicBillLink("a".repeat(64), "https://web.example.com/")).toBe(`https://web.example.com/bill/${"a".repeat(64)}`);
  });
  it("rejects missing configuration, local origins, API paths and missing tokens", () => {
    for (const origin of ["", "http://localhost:8081", "https://localhost", "https://web.example.com/api", "https://web.example.com?key=secret"]) {
      expect(() => publicBillLink("a".repeat(64), origin)).toThrow();
    }
    expect(() => publicBillLink(undefined, "https://web.example.com")).toThrow("token");
  });
});

vi.mock("expo-file-system", () => ({ File: class {}, Paths: {} }));
vi.mock("expo-sharing", () => ({}));
const { auditWorkbookBytes } = await import("./stock-export");

const fuel = (): AuditFuel => ({
  id: "diesel", label: "HSD", family: "diesel", opening: 10000, receipts: 2000, actual: 10000,
  nozzles: [{ id: "ae53b6e2-5603-41cb-922c-3b70711227ea", label: "HSD Nozzle", previous: 100, current: 2005, testing: 5 }],
});
const data = (): AuditData => ({
  dealerName: "Dealer <North> & Co", sapCode: "123", previousDate: "2026-10-01", auditDate: "2026-11-03",
  tankId: "all", fuels: [fuel()], notes: "Verified", verifiedBy: "Auditor", designation: "Officer", signature: "",
});
const audit = (): StockAudit => ({ id: "349e03e8-911c-4bfd-a014-5207e584f7d8", version: 1, status: "draft", data: data() });
function unzip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files: Record<string, Uint8Array> = {};
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true), nameLength = view.getUint16(at + 26, true), extraLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.slice(at + 30, at + 30 + nameLength));
    const start = at + 30 + nameLength + extraLength;
    files[name] = bytes.slice(start, start + size); at = start + size;
  }
  expect(view.getUint32(at, true)).toBe(0x02014b50);
  expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  return files;
}
describe("Stock audit calculations and validation", () => {
  it("uses the original nozzle-minus-dip sign and diesel allowance", () => {
    expect(reconcileFuel(fuel())).toEqual({ nozzle: 1900, total: 12000, dip: 2000, variation: -100, tankAllowance: 400, evaporation: 3.8000000000000003, allowed: -403.8, within: true });
  });
  describe("Native shift entry contract", () => {
    const input = () => ({
      pumps: [{ id: "pump", label: "Nozzle 1", opening: 100, closing: 205, test: 5, rate: 100 }],
      lubes: [{ productId: "product", qty: 1, rate: 50, mode: "cash", at: "2026-11-03T03:30:00Z", docNo: "L/123" }],
      payments: [{ mode: "upi", amount: 100, reference: "ref", at: "2026-11-03T03:30:00Z" }],
      expenses: [{ category: "Tea", amount: 10, mode: "cash" }], adjustment: null,
      entry: { totals: { cash: 10000, upi: 100 }, cashCount: { "500": 20 }, incident: { description: "Preserve me" }, handover: { notes: "Verified" }, attachments: ["invoice"], creditSales: [], creditReceipts: [] },
    });
    describe("Existing shift lifecycle payloads", () => {
      it("approves as closed with the reviewer and returns as open without inventing an approval-clear API", () => {
        expect(buildReviewPayload("approve", "owner-id", "", "open", "")).toEqual({ status: "closed", approvedBy: "owner-id", detail: "Approved shift" });
        expect(buildReviewPayload("return", "manager-id", "", "open", "")).toEqual({ status: "open", detail: "Returned shift" });
        expect(buildReviewPayload("return", "manager-id", "", "open", "")).not.toHaveProperty("approvedBy");
      });
      it("requires and records a force-unlock reason independently of DSR status", () => {
        expect(() => buildReviewPayload("reopen", "owner-id", "  ", "open", "")).toThrow("reason");
        expect(buildReviewPayload("reopen", "owner-id", " Correct count ", "open", "")).toEqual({ status: "open", unlockReason: "Correct count", detail: "Correct count" });
      });
      it("uses only the three actual investigation statuses and preserves a meaningful note", () => {
        expect(buildReviewPayload("investigate", "manager-id", "", "proof_requested", " Upload receipt ")).toEqual({ investigation: "proof_requested", investigationNote: "Upload receipt", detail: "proof_requested · Upload receipt" });
        expect(() => buildReviewPayload("investigate", "manager-id", "", "approved", "Note")).toThrow("valid");
        expect(() => buildReviewPayload("investigate", "manager-id", "", "resolved", "")).toThrow("note");
      });
    });
    it("preserves opening and gross quantity, leaves testing separate, and never closes on submit", () => {
      const payload = buildShiftPayload(input(), true, ["receipt-id"]);
      expect(payload.pumps[0]).toEqual({ equipmentId: "pump", opening: 100, closing: 205, qty: 105, test: 5, rate: 100, offerId: null, discount: 0 });
      expect(payload.submit).toBe(true);
      expect(payload).not.toHaveProperty("status");
      expect(payload).not.toHaveProperty("closedBy");
      expect(payload.entry.cashReceiptIds).toEqual(["receipt-id"]);
      expect(payload.entry.incident).toEqual({ description: "Preserve me" });
      expect(payload.entry.cashCount).toEqual({ "500": 20 });
      expect(payload.lubes[0].time).toBe("09:00");
      expect(payload.lubes[0].docNo).toBe("L/123");
      expect(payload.payments[0].at).toBe("2026-11-03T03:30:00Z");
    });
    it("does not mutate loaded meter baselines or receipt metadata when drafting", () => {
      const source = input(), snapshot = JSON.stringify(source);
      const payload = buildShiftPayload(source, false, []);
      expect(payload.submit).toBe(false);
      expect(JSON.stringify(source)).toBe(snapshot);
    });
    it("rejects backwards meters, excessive testing, and non-finite quantities", () => {
      const source = input();
      source.pumps[0].closing = 99;
      expect(() => buildShiftPayload(source, true, [])).toThrow("Closing");
      source.pumps[0].closing = 205; source.pumps[0].test = 106;
      expect(() => buildShiftPayload(source, true, [])).toThrow("testing");
      source.pumps[0].test = 5; source.lubes[0].rate = Infinity;
      expect(() => buildShiftPayload(source, true, [])).toThrow("product sale");
    });
  });
  it("preserves missing history instead of inventing zeros", () => {
    const f = fuel(); f.nozzles[0].previous = null;
    expect(reconcileFuel(f).nozzle).toBeNull();
    const d = data(); d.fuels = [f];
    expect(() => validateAudit(d, false)).not.toThrow();
    expect(() => validateAudit(d, true)).toThrow("Complete all");
  });
  it("rejects stock creation, reversed meters, and missing verifier", () => {
    const d = data(); d.fuels[0].actual = 13000;
    expect(() => validateAudit(d, false)).toThrow("Actual stock");
    d.fuels[0] = fuel(); d.fuels[0].nozzles[0].current = 99;
    expect(() => validateAudit(d, false)).toThrow("Current reading");
    d.fuels[0] = fuel(); d.verifiedBy = "";
    expect(() => validateAudit(d, true)).toThrow("Verifier");
  });
  it("uses petrol-family evaporation only for losses", () => {
    const f = fuel(); f.family = "petrol";
    expect(reconcileFuel(f).evaporation).toBe(14.25);
    f.actual = 10150;
    expect(reconcileFuel(f).evaporation).toBe(0);
    expect(reconcileFuel(f).variation).toBe(50);
  });
});
describe("Configured dip interpolation", () => {
  const points = [{ mm: 0, litres: 0 }, { mm: 500, litres: 1000 }, { mm: 1000, litres: 3000 }];
  it("interpolates non-linear calibration points and reverses them", () => {
    expect(interpolateDip(750, points, "mm")).toBe(2000);
    expect(interpolateDip(2000, points, "litres")).toBe(750);
    expect(interpolateDip(0, points, "mm")).toBe(0);
  });
  it("never substitutes a fabricated tank chart or clamps an invalid reading", () => {
    expect(() => interpolateDip(30, [], "mm")).toThrow("configured");
    expect(() => interpolateDip(1001, points, "mm")).toThrow("outside");
    expect(() => interpolateDip(-1, points, "mm")).toThrow("outside");
  });
});
describe("Original-layout XLSX audit export", () => {
  it("writes a real OOXML ZIP with the original worksheet, formulas, print setup and styles", () => {
    const files = unzip(auditWorkbookBytes(audit()));
    const sheet = new TextDecoder().decode(files["xl/worksheets/sheet1.xml"]);
    const book = new TextDecoder().decode(files["xl/workbook.xml"]);
    expect(files["[Content_Types].xml"]).toBeDefined();
    expect(book).toContain('name="STOCK VARIATION"');
    expect(book).toContain("fullCalcOnLoad");
    expect(sheet).toContain("Dealer &lt;North&gt; &amp; Co");
    expect(sheet).toContain("<f>B8-B7-B9</f>");
    expect(sheet).toContain("<f>SUM(B10:I10)</f>");
    expect(sheet).toContain("0.2%");
    expect(sheet).toContain("4%");
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain('orientation="landscape"');
    expect(new TextDecoder().decode(files["xl/styles.xml"])).toContain("#,##0.00");
  });
  it("embeds an existing signature image in the workbook package", () => {
    const a = audit(); a.data.signature = "data:image/png;base64,iVBORw0KGgo=";
    const files = unzip(auditWorkbookBytes(a));
    expect(Array.from(files["xl/media/signature.png"])).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(files["xl/drawings/drawing1.xml"]).toBeDefined();
    expect(new TextDecoder().decode(files["xl/worksheets/sheet1.xml"])).toContain('<drawing r:id="rId1"/>');
  });
});
