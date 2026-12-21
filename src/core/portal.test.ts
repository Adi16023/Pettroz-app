import { describe, expect, it } from "vitest";
import { roleAllowed, roleLoginError } from "./portal";

describe("petrozz portal", () => {
  it("blocks admin, HR and employee", () => {
    for (const role of ["admin", "hr", "employee"] as const) {
      expect(roleAllowed(role)).toBe(false);
      expect(roleLoginError(role)).toMatch(/sign in on the Amigozz app/);
    }
    for (const role of ["super_admin", "owner", "manager", "staff", "credit_customer", "auditor", "accounts_auditor"] as const) {
      expect(roleAllowed(role)).toBe(true);
      expect(roleLoginError(role)).toBeNull();
    }
  });
});
