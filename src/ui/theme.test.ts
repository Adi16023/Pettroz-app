import { describe, expect, it } from "vitest";
import { colors, fontForWeight, fonts } from "./theme";

describe("operational web app theme", () => {
  it("uses the Petroz application's canvas, text, controls and sidebar colours", () => {
    expect(colors).toMatchObject({
      background: "#f4f1ee", ink: "#333333", muted: "#6b6b6b",
      surface: "#ffffff", border: "#e5e5e5", subtle: "#eeeeee",
      primary: "#e63425", danger: "#e63425", secondary: "#1a1c29",
      secondaryForeground: "#f3f3f3",
    });
  });

  it.each([
    [undefined, fonts.regular], ["normal", fonts.regular], ["400", fonts.regular],
    [500, fonts.medium], ["600", fonts.semibold], ["bold", fonts.bold],
    [700, fonts.bold], ["800", fonts.extrabold], [900, fonts.black],
  ])("maps weight %s to the bundled Inter face", (weight, family) => {
    expect(fontForWeight(weight)).toBe(family);
  });
});
