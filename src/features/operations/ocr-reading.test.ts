import { describe, expect, it } from "vitest";
import { readingCandidates } from "./ocr-reading";

describe("readingCandidates", () => {
  it("ranks readings at or above opening first, closest to opening first", () => {
    const out = readingCandidates("Nozzle 1\nTotaliser 12,845.50\nPrev 12,300.00\nVolume 45.20", 12345);
    expect(out.map(c => c.value)).toEqual([12845.5, 12300, 45.2]);
    expect(out.map(c => c.valid)).toEqual([true, false, false]);
  });
  it("flags readings below the opening as invalid and places them last", () => {
    const out = readingCandidates("5000 20000", 10000);
    expect(out.map(c => [c.value, c.valid])).toEqual([[20000, true], [5000, false]]);
  });
  it("ignores short numbers, phone-like ids and duplicates", () => {
    const out = readingCandidates("Rate 98 Ph 9876543210123 Total 4500 4500 No 12", 0);
    expect(out.map(c => c.value)).toEqual([4500]);
  });
  it("returns nothing for text without numbers", () => {
    expect(readingCandidates("no digits here", 100)).toEqual([]);
  });
  it("ranks the printed opening reading below the real closing on a slip", () => {
    const out = readingCandidates("Opening : 12,300.00\nClosing : 12,845.50\nVolume : 545.50 L\n21-12-2026", 12300);
    expect(out[0].value).toBe(12845.5);
    expect(out[1].value).toBe(12300);
  });
});
