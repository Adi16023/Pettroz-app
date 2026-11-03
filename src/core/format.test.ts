import { describe, expect, it } from "vitest";
import { compactMoney, numberInput, required, validDate } from "./format";
describe("compact money", () => {
  it("abbreviates rupee amounts using Indian units", () => {
    expect(compactMoney(0)).toBe("₹0.00");
    expect(compactMoney(2500)).toBe("₹2.5k");
    expect(compactMoney(350000)).toBe("₹3.5 L");
    expect(compactMoney(25000000)).toBe("₹2.5 Cr");
    expect(compactMoney(-350000)).toBe("-₹3.5 L");
  });
});
describe("form input validation", () => {
  it("accepts finite nonnegative quantities and rejects invalid amounts", () => {
    expect(numberInput("0", "Quantity")).toBe(0);
    expect(numberInput("12.35", "Amount", false)).toBe(12.35);
    for (const value of ["", " ", "NaN", "Infinity", "-1", "12oops"]) expect(() => numberInput(value, "Amount")).toThrow("Amount");
    expect(() => numberInput("0", "Amount", false)).toThrow("greater than zero");
  });
  it("rejects empty required fields", () => {
    expect(required("  Test  ", "Name")).toBe("Test");
    expect(() => required("  ", "Name")).toThrow("Name is required");
  });
  it("rejects impossible dates rather than normalizing them", () => {
    expect(validDate("2028-02-29")).toBe("2028-02-29");
    for (const value of ["2026-02-29", "2026-13-01", "2026-04-31", "2026-1-01", "not a date"]) expect(() => validDate(value)).toThrow("valid date");
  });
});
