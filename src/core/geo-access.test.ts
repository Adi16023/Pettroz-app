import { describe, expect, it } from "vitest";
import { canViewMap } from "./geo-access";

describe("canViewMap", () => {
  it("allows only the dealer and managers", () => {
    expect(canViewMap("owner")).toBe(true);
    expect(canViewMap("manager")).toBe(true);
    for (const role of ["staff", "super_admin", "auditor", "accounts_auditor", "credit_customer", "admin", "hr", "employee"] as const) expect(canViewMap(role)).toBe(false);
    expect(canViewMap(null)).toBe(false);
    expect(canViewMap(undefined)).toBe(false);
  });
});
