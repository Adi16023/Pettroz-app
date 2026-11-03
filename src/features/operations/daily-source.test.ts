import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OverviewShift } from "./daily-model";
const request = vi.hoisted(() => vi.fn());
vi.mock("../../core/api", async () => {
  const actual = await vi.importActual<typeof import("../../core/api")>("../../core/api");
  return { ...actual, api: request };
});
vi.mock("../../core/session", () => ({ useSession: vi.fn() }));
const { loadOperationsBooks } = await import("./daily-overview");
const shift: OverviewShift = {
  id: "s1", label: "Morning", outletId: "outlet", startsAt: "2026-11-03T06:00:00+05:30", endsAt: "2026-11-03T14:00:00+05:30",
  status: "open", expectedCash: 0, declaredCash: null, entry: {},
};
beforeEach(() => { request.mockReset(); });
describe("Underlying day-data API contract", () => {
  it("reads only real book endpoints, hydrates missing credit entry, and flattens nested nozzles", async () => {
    const fixtures: Record<string, unknown> = {
      "/api/dealer": { desk: { businessDayEnd: "06:00" } },
      "/api/shifts": [shift],
      "/api/readings": [{ id: "r1", shiftId: "s1", equipmentId: "n1", kind: "closing", qty: 115, at: "2026-11-03T10:00:00+05:30" }],
      "/api/documents": [],
      "/api/equipment": [{ id: "t1", kind: "tank", nozzles: [{ id: "n1", kind: "nozzle", parentId: "t1" }] }],
      "/api/products": [],
      "/api/shifts/s1/entry": {
        shift: { ...shift, entry: { totals: { cash: 500, credit: 500 } } },
        nozzles: [{ id: "n1", label: "N1", fuel: "Petrol", opening: 100, closing: 115, test: 5, rate: 100 }],
        creditSales: [{ kind: "credit", amount: 500 }],
      },
    };
    request.mockImplementation(async (path: string) => {
      const key = path.split("?")[0];
      if (!(key in fixtures)) throw new Error(`Unexpected API ${key}`);
      return fixtures[key];
    });
    const controller = new AbortController();
    const result = await loadOperationsBooks("outlet", "2026-11-03", "2026-11-03", controller.signal);
    expect(result.cutoff).toBe("06:00");
    expect(result.equipment.map(e => e.id)).toEqual(["t1", "n1"]);
    expect(result.shifts[0].entry.creditSales).toEqual([{ kind: "credit", amount: 500 }]);
    expect(result.sales).toEqual([]);
    expect(request.mock.calls.some(([path]) => /\/api\/(dashboard|dsr)/.test(path))).toBe(false);
    expect(request.mock.calls.every(([, options]) => options.signal === controller.signal)).toBe(true);
    expect(request.mock.calls.some(([path]) => path === "/api/documents?kind=sale,purchase&outletId=outlet")).toBe(true);
  });
  it("does not invent sales when readings and shift meter deltas exist but saved sale documents do not", async () => {
    request.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/dealer")) return { desk: {} };
      if (path.startsWith("/api/shifts/s1/entry")) return {
        shift, creditSales: [], nozzles: [{ id: "n1", label: "N1", fuel: "Petrol", opening: 100, closing: 1100, test: 0, rate: 100 }],
      };
      if (path.startsWith("/api/shifts")) return [shift];
      if (path.startsWith("/api/readings")) return [{ id: "closing", shiftId: "s1", equipmentId: "n1", kind: "closing", qty: 1100, at: "2026-11-03T10:00:00+05:30" }];
      return [];
    });
    const result = await loadOperationsBooks("outlet", "2026-11-03");
    expect(result.sales).toEqual([]);
  });
  it("propagates any failed source instead of yielding success-shaped zero totals", async () => {
    request.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/readings")) throw new Error("Cannot read historical meters");
      if (path.startsWith("/api/dealer")) return { desk: {} };
      return [];
    });
    await expect(loadOperationsBooks("outlet", "2026-11-03")).rejects.toThrow("Cannot read historical meters");
  });
  it("rejects malformed or reversed date ranges before issuing requests", async () => {
    await expect(loadOperationsBooks("outlet", "not-a-date")).rejects.toThrow();
    await expect(loadOperationsBooks("outlet", "2026-11-04", "2026-11-03")).rejects.toThrow("From date");
    expect(request).not.toHaveBeenCalled();
  });
});
