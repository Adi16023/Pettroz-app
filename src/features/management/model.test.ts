import { describe, expect, it } from "vitest";
import type { Role, User } from "../../core/types";
import { canOpenManagement, equipmentLitres, isReadOnly, leaveBody, localDateTime, payrollBody, punchTime, workedHours } from "./model";

const user = (role: Role, overrides: Partial<User> = {}): User => ({
  id: "actor", name: "Actor", role, outletIds: ["outlet"], permissionGrants: [], permissionRevokes: [], ...overrides,
});
const modules = ["staff", "attendance", "contacts", "offers", "settings", "support", "audit", "admin-users", "admin-support"];
const seats: { role: Role; allowed: string[] }[] = [
  { role: "super_admin", allowed: ["staff", "attendance", "offers", "settings", "support", "audit", "admin-users", "admin-support"] },
  { role: "owner", allowed: ["staff", "attendance", "contacts", "offers", "settings", "support", "audit"] },
  { role: "manager", allowed: ["staff", "attendance", "contacts", "support", "audit"] },
  { role: "staff", allowed: ["support"] },
  { role: "credit_customer", allowed: ["support"] },
  { role: "auditor", allowed: ["attendance", "support", "audit"] },
  { role: "accounts_auditor", allowed: ["support"] },
  { role: "admin", allowed: ["attendance", "support"] },
  { role: "hr", allowed: ["attendance", "support"] },
  { role: "employee", allowed: ["attendance", "support"] },
];

describe("management role access", () => {
  for (const seat of seats) {
    it(`matches the active web module access for ${seat.role}`, () => {
      expect(modules.filter(module => canOpenManagement(module, user(seat.role)))).toEqual(seat.allowed);
    });
  }
  it("uses supervisor attendance defaults", () => {
    expect(canOpenManagement("attendance", user("staff", { staffType: "supervisor" }))).toBe(true);
  });
  it("honours explicit permission grants", () => {
    expect(canOpenManagement("attendance", user("staff", { permissionGrants: ["attendance"] }))).toBe(true);
  });
  it("gives revocations precedence over defaults and grants", () => {
    expect(canOpenManagement("attendance", user("staff", { staffType: "supervisor", permissionGrants: ["attendance"], permissionRevokes: ["attendance"] }))).toBe(false);
  });
  it("rejects unknown modules", () => {
    expect(canOpenManagement("admin-system", user("super_admin"))).toBe(false);
  });
  it("keeps both auditor roles read-only", () => {
    expect(isReadOnly("auditor")).toBe(true);
    expect(isReadOnly("accounts_auditor")).toBe(true);
    expect(isReadOnly("owner")).toBe(false);
  });
});

describe("equipment stock units", () => {
  it.each(["Petrol", "Diesel / HSD", "XP95", "Shell V-Power Petrol", "TurboJet", "MS"])("converts stored KL to litres for %s", fuel => {
    expect(equipmentLitres(fuel, 20.25)).toBe(20250);
  });
  it("does not multiply old values already stored in litres", () => {
    expect(equipmentLitres("Petrol", 20000)).toBe(20000);
  });
  it("does not scale CNG or EV quantities", () => {
    expect(equipmentLitres("CNG", 20)).toBe(20);
    expect(equipmentLitres("EV", 20)).toBe(20);
  });
  it("handles absent quantities", () => {
    expect(equipmentLitres("Petrol", null)).toBe(0);
  });
});

describe("manual attendance", () => {
  const now = Date.parse("2026-11-03T08:30:00Z");
  it("normalizes explicit local-zone input to an ISO server payload", () => {
    expect(punchTime("2026-11-03T12:00:00+05:30", now)).toBe("2026-11-03T06:30:00.000Z");
  });
  it("rejects future punch times", () => {
    expect(() => punchTime("2026-11-03T08:33:00Z", now)).toThrow("future");
  });
  it("rejects missing and malformed punch times", () => {
    expect(() => punchTime("", now)).toThrow();
    expect(() => punchTime("not a date", now)).toThrow();
  });
  it("allows the backend's two minute clock tolerance", () => {
    expect(punchTime("2026-11-03T08:32:00Z", now)).toBe("2026-11-03T08:32:00.000Z");
  });
  it("formats native datetime inputs without losing the minute", () => {
    expect(localDateTime(new Date(2026, 10, 3, 8, 5))).toBe("2026-11-03T08:05");
    expect(localDateTime("bad date")).toBe("");
  });
  it("excludes unclosed punches from completed hours", () => {
    expect(workedHours({ checkIn: "2026-11-03T08:00:00Z", checkOut: null })).toBe(0);
    expect(workedHours({ checkIn: "2026-11-03T08:00:00Z", checkOut: "2026-11-03T16:30:00Z" })).toBe(8.5);
  });
});

describe("leave requests", () => {
  const draft = { partyId: "employee", reference: "Casual Leave", note: "Family event", docDate: "2026-11-03", dueDate: "2026-11-05" };
  it("uses the web adjustment payload with inclusive leave days", () => {
    expect(leaveBody(draft, "outlet")).toEqual({
      outletId: "outlet", kind: "adjustment", category: "leave", partyId: "employee",
      reference: "Casual Leave", note: "Family event", docDate: "2026-11-03", dueDate: "2026-11-05", amount: 3, net: 3, status: "pending",
    });
  });
  it("counts a same-day request as one day", () => {
    expect(leaveBody({ ...draft, dueDate: draft.docDate }, "outlet").amount).toBe(1);
  });
  it("rejects reversed dates", () => {
    expect(() => leaveBody({ ...draft, dueDate: "2026-11-02" }, "outlet")).toThrow();
  });
  it("rejects impossible dates", () => {
    expect(() => leaveBody({ ...draft, docDate: "2026-02-30" }, "outlet")).toThrow();
  });
  it("requires a real employee and reason", () => {
    expect(() => leaveBody({ ...draft, partyId: "" }, "outlet")).toThrow();
    expect(() => leaveBody({ ...draft, note: "" }, "outlet")).toThrow();
  });
});

describe("payroll payloads", () => {
  const draft = { partyId: "abcdef12-0000-0000-0000-000000000000", month: "2026-11", days: 26, basic: 18000, allowances: 2000, ot: 500, deductions: 500, advance: 1000 };
  it("creates the exact salary components and document numbering used on web", () => {
    const body = payrollBody(draft, "outlet");
    expect(body).toMatchObject({ outletId: "outlet", kind: "salary", partyId: draft.partyId, note: "2026-11", amount: 19000, net: 19000, status: "paid", docNo: "SAL/202611-ABCDEF12" });
    expect(body.lines).toEqual([
      { description: "basic", amount: 18000, qty: 26 }, { description: "allowances", amount: 2000 },
      { description: "ot", amount: 500 }, { description: "deductions", amount: 500 }, { description: "advance", amount: 1000 },
    ]);
  });
  it("does not overwrite payroll status, date or number on edit", () => {
    const body = payrollBody(draft, "outlet", true);
    expect(body).not.toHaveProperty("status");
    expect(body).not.toHaveProperty("docDate");
    expect(body).not.toHaveProperty("docNo");
  });
  it("rejects deductions that exceed pay", () => {
    expect(() => payrollBody({ ...draft, deductions: 90000 }, "outlet")).toThrow("Deductions");
  });
  it("requires positive basic pay", () => {
    expect(() => payrollBody({ ...draft, basic: 0 }, "outlet")).toThrow("Basic");
  });
  it("rejects unsupported months and impossible payable day counts", () => {
    expect(() => payrollBody({ ...draft, month: "2026-13" }, "outlet")).toThrow();
    expect(() => payrollBody({ ...draft, days: 32 }, "outlet")).toThrow();
  });
  it("rejects non-numeric and negative components", () => {
    expect(() => payrollBody({ ...draft, ot: Number.NaN }, "outlet")).toThrow();
    expect(() => payrollBody({ ...draft, advance: -1 }, "outlet")).toThrow();
  });
});
