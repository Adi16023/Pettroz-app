import { describe, expect, it } from "vitest";
import { ALL_DESK_KEYS, SHELL_KEYS, VOLATILE_DESK_KEYS, isVolatileDeskKey } from "./desk";

describe("desk keys", () => {
  it("marks tanks as volatile so Dip never paints stale live_qty", () => {
    expect(isVolatileDeskKey("tanks")).toBe(true);
    expect(VOLATILE_DESK_KEYS).toEqual(expect.arrayContaining(["tanks", "readings", "notifications", "shifts"]));
  });

  it("boots shell with tanks so book stock is warm after login", () => {
    expect(SHELL_KEYS).toEqual(expect.arrayContaining(["outlets", "dealer", "shifts", "notifications", "tanks"]));
    expect(ALL_DESK_KEYS).toContain("capital");
  });
});
