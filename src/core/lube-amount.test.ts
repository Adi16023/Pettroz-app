import { describe, expect, it } from "vitest";
import { lubeLineAmount } from "./lube-amount";

describe("lubeLineAmount", () => {
  it("matches web: net times (1 + GST%)", () => {
    expect(lubeLineAmount(100, 450, 18, 0)).toBe(53100);
    expect(lubeLineAmount(2, 100, 18, 20)).toBe(212.4);
  });

  it("treats missing GST as zero", () => {
    expect(lubeLineAmount(1, 50, 0, 0)).toBe(50);
    expect(lubeLineAmount(1, 50, "", 0)).toBe(50);
  });

  it("never goes below zero after discount", () => {
    expect(lubeLineAmount(1, 50, 18, 100)).toBe(0);
  });
});
