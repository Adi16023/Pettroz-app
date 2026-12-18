import { describe, expect, it } from "vitest";
import { roleAllowed, roleLoginError } from "./portal";

describe("petrozz portal", () => {
  it("blocks only the attendance role", () => {
    expect(roleAllowed("attendance")).toBe(false);
    expect(roleLoginError("attendance")).toMatch(/Amigozz/);
    for (const role of ["super_admin", "owner", "manager", "staff", "credit_customer", "auditor", "accounts_auditor"] as const) {
      expect(roleAllowed(role)).toBe(true);
      expect(roleLoginError(role)).toBeNull();
    }
  });
});
