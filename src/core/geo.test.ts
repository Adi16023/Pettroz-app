import { describe, expect, it } from "vitest";
import { checkFence, distanceLabel, distanceMeters, fenceOf, pointOf, validPoint, withinRange } from "./geo";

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

  it("reads the server's check-in area", () => {
    expect(fenceOf({ geo: { lat: 17.385, lng: 78.4867, radius: 100, enforce: true } })).toEqual({ ...pump, enforce: true });
    expect(fenceOf({ geo: null })).toBeNull();
    expect(fenceOf({ geo: { lat: 0, lng: 0, radius: 100 } })).toBeNull();
    expect(fenceOf({ geo: { lat: 17.385, lng: 78.4867, radius: 0 } })).toBeNull();
    expect(fenceOf(undefined)).toBeNull();
  });

  it("only allows check-in when safely inside the range", () => {
    expect(withinRange({ lat: 17.3851, lng: 78.4867 }, pump, 10).ok).toBe(true);
    expect(withinRange({ lat: 17.39, lng: 78.4867 }, pump, 5)).toMatchObject({ ok: false, reason: "outside" });
    // ~89 m away with a 30 m accuracy circle could really be outside the 100 m fence
    expect(withinRange({ lat: 17.3858, lng: 78.4867 }, pump, 30)).toMatchObject({ ok: false, reason: "weak" });
    expect(withinRange({ lat: 17.385, lng: 78.4867 }, pump, 5, true)).toMatchObject({ ok: false, reason: "mocked" });
  });
});
