import { describe, expect, it } from "vitest";
import { allowedModuleIds, canVisit, hasPermission, homeModule, modules, modulesFor } from "./navigation";
import type { Role, User } from "./types";
const base: User = { id: "test", name: "Test", role: "owner", outletIds: [], permissionGrants: [], permissionRevokes: [] };
describe("web navigation parity", () => {
  it("only exposes currently active modules", () => {
    const owner = allowedModuleIds(base);
    expect(owner).toContain("billing");
    expect(owner).toContain("stock-variation");
    expect(owner).toContain("contacts");
    expect(owner).toContain("offers");
    for (const parked of ["energy", "accounts", "compliance", "sos", "ideas", "rewards", "admin-tenants"]) expect(owner).not.toContain(parked);
  });
  it("keeps customer and attendance roles isolated", () => {
    expect(allowedModuleIds({ ...base, role: "credit_customer" })).toEqual(["ledger", "support"]);
    for (const role of ["admin", "hr", "employee"] as const) expect(allowedModuleIds({ ...base, role })).toEqual(["attendance", "support"]);
    expect(modulesFor({ ...base, role: "credit_customer" })[0].label).toBe("My account");
  });
  it("only exposes current platform admin tools", () => {
    expect(allowedModuleIds({ ...base, role: "super_admin" })).toEqual(["admin-users", "admin-support"]);
    expect(canVisit(base, "admin-users")).toBe(false);
  });
  it("matches cashier defaults and honors individual revocations", () => {
    const cashier: User = { ...base, role: "staff", staffType: "cashier" };
    expect(canVisit(cashier, "shifts")).toBe(true);
    expect(canVisit(cashier, "credit")).toBe(true);
    expect(canVisit(cashier, "dip")).toBe(false);
    expect(canVisit({ ...cashier, permissionRevokes: ["shift_closing"] }, "shifts")).toBe(false);
    expect(canVisit({ ...cashier, permissionGrants: ["tank_dip"] }, "dip")).toBe(true);
  });
  it("revocation wins over a grant", () => {
    expect(hasPermission({ ...base, role: "staff", staffType: "custom", permissionGrants: ["tank_dip"], permissionRevokes: ["tank_dip"] }, "tank_dip")).toBe(false);
  });
  it("keeps basic pump staff on their shift and support", () => {
    expect(allowedModuleIds({ ...base, role: "staff", staffType: "pump_boy" })).toEqual(["my-shift", "support"]);
  });
  it("keeps manager settings hidden and lets auditors see the appropriate tools", () => {
    expect(canVisit({ ...base, role: "manager" }, "settings")).toBe(false);
    expect(canVisit({ ...base, role: "auditor" }, "dip")).toBe(true);
    expect(canVisit({ ...base, role: "accounts_auditor" }, "banking")).toBe(true);
    expect(canVisit({ ...base, role: "accounts_auditor" }, "staff")).toBe(false);
  });
  it("defines a valid, permitted landing screen for every role", () => {
    const roles: Role[] = ["owner", "manager", "staff", "credit_customer", "auditor", "accounts_auditor", "admin", "hr", "employee", "super_admin"];
    for (const role of roles) {
      expect(canVisit({ ...base, role }, homeModule(role))).toBe(true);
      for (const id of allowedModuleIds({ ...base, role })) expect(modules.some(module => module.id === id)).toBe(true);
    }
  });
});
