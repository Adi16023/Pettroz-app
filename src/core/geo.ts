export interface GeoPoint { lat: number; lng: number }
export interface Fence extends GeoPoint { radius: number; enforce?: boolean }

export const DEFAULT_RADIUS = 100;
export const RADIUS_CHOICES = [50, 100, 200, 500] as const;

const EARTH_METERS = 6371008.8;
const rad = (deg: number) => deg * Math.PI / 180;

export function validPoint(point: GeoPoint | null | undefined): point is GeoPoint {
  if (!point) return false;
  const { lat, lng } = point;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  return !(lat === 0 && lng === 0);
}

/** Great-circle distance in metres (haversine). */
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface FenceCheck { distance: number; inside: boolean; margin: number }

export function checkFence(point: GeoPoint, fence: Fence): FenceCheck {
  const distance = distanceMeters(point, fence);
  return { distance, inside: distance <= fence.radius, margin: fence.radius - distance };
}

export type RangeReason = "inside" | "outside" | "weak" | "mocked";
export interface RangeCheck { ok: boolean; reason: RangeReason; distance: number; margin: number }

/**
 * Whether someone is safely inside the check-in area. The GPS accuracy is added to the distance,
 * so a vague fix near the edge is refused (the server checks the plain distance, so this is stricter).
 */
export function withinRange(point: GeoPoint, fence: Fence, accuracy: number | null = null, mocked = false): RangeCheck {
  const distance = distanceMeters(point, fence);
  const margin = fence.radius - distance;
  if (mocked) return { ok: false, reason: "mocked", distance, margin };
  if (distance > fence.radius) return { ok: false, reason: "outside", distance, margin };
  const worst = distance + Math.max(0, accuracy ?? 0);
  if (worst > fence.radius) return { ok: false, reason: "weak", distance, margin };
  return { ok: true, reason: "inside", distance, margin };
}

export function distanceLabel(meters: number): string {
  if (!Number.isFinite(meters)) return "—";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
}

const num = (value: unknown): number | null => {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

const LAT_KEYS = ["lat", "latitude", "gpsLat", "checkInLat"];
const LNG_KEYS = ["lng", "lon", "longitude", "gpsLng", "checkInLng"];

/** Reads coordinates from an API record, tolerating the common field spellings. */
export function pointOf(record: Record<string, unknown> | null | undefined): GeoPoint | null {
  if (!record) return null;
  const nested = record.location ?? record.gps ?? record.coords;
  const source = nested && typeof nested === "object" ? { ...record, ...(nested as Record<string, unknown>) } : record;
  const lat = LAT_KEYS.map(k => num(source[k])).find(v => v !== null) ?? null;
  const lng = LNG_KEYS.map(k => num(source[k])).find(v => v !== null) ?? null;
  if (lat === null || lng === null) return null;
  const point = { lat, lng };
  return validPoint(point) ? point : null;
}

/** The check-in area the server stores on an outlet (`outlet.geo`), or null when none is set. */
export function fenceOf(outlet: Record<string, unknown> | null | undefined): Fence | null {
  const geo = outlet?.geo;
  if (!geo || typeof geo !== "object") return null;
  const g = geo as Record<string, unknown>;
  const point = { lat: Number(g.lat), lng: Number(g.lng) };
  const radius = Number(g.radius);
  if (!validPoint(point) || !Number.isFinite(radius) || radius <= 0) return null;
  return { ...point, radius, enforce: g.enforce === true };
}
