import { describe, expect, it } from "vitest";
import { checkIndianMobile, checkRequiredText, checkVehicleNumber } from "./validation";

describe("live validation helpers", () => {
  it("requires Indian mobiles and vehicle numbers with clear messages", () => {
    expect(checkIndianMobile("")).toMatch(/mobile/i);
    expect(checkIndianMobile("123")).toMatch(/10-digit/i);
    expect(checkIndianMobile("9876543210")).toBeNull();
    expect(checkRequiredText("", "Customer name")).toMatch(/customer name/i);
    expect(checkVehicleNumber("AB")).toMatch(/short/i);
    expect(checkVehicleNumber("KA01AB1234")).toBeNull();
  });
});
