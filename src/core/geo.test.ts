import { describe, expect, it } from "vitest";
import { checkFence, distanceLabel, distanceMeters, parseFence, pointOf, validPoint } from "./geo";

const pump = { lat: 17.385, lng: 78.4867, radius: 100 };

describe("geo", () => {
  it("measures distance between nearby points", () => {
    // ~0.001 degrees of latitude is ~111 m
    const d = distanceMeters(pump, { lat: 17.386, lng: 78.4867 });
    expect(d).toBeGreaterThan(105);
    expect(d).toBeLessThan(117);
    expect(distanceMeters(pump, pump)).toBe(0);
  });

  it("decides inside and outside the fence", () => {
    expect(checkFence({ lat: 17.3855, lng: 78.4867 }, pump).inside).toBe(true);
    const far = checkFence({ lat: 17.39, lng: 78.4867 }, pump);
    expect(far.inside).toBe(false);
    expect(far.margin).toBeLessThan(0);
  });

  it("formats distances", () => {
    expect(distanceLabel(42.4)).toBe("42 m");
    expect(distanceLabel(1500)).toBe("1.5 km");
    expect(distanceLabel(25000)).toBe("25 km");
  });

  it("rejects impossible or empty coordinates", () => {
    expect(validPoint({ lat: 0, lng: 0 })).toBe(false);
    expect(validPoint({ lat: 91, lng: 10 })).toBe(false);
    expect(validPoint({ lat: NaN, lng: 10 })).toBe(false);
    expect(validPoint({ lat: 17.3, lng: 78.4 })).toBe(true);
  });

  it("reads coordinates from different record shapes", () => {
    expect(pointOf({ latitude: "17.38", longitude: 78.48 })).toEqual({ lat: 17.38, lng: 78.48 });
    expect(pointOf({ gps: { lat: 17.38, lng: 78.48 } })).toEqual({ lat: 17.38, lng: 78.48 });
    expect(pointOf({ name: "x" })).toBeNull();
    expect(pointOf(null)).toBeNull();
  });

  it("parses a stored fence safely", () => {
    expect(parseFence(JSON.stringify(pump))).toEqual(pump);
    expect(parseFence("not json")).toBeNull();
    expect(parseFence(JSON.stringify({ ...pump, radius: 5 }))).toBeNull();
    expect(parseFence(null)).toBeNull();
  });
});
