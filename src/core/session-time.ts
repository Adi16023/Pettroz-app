export const SESSION_DURATION_MS = 12 * 60 * 60 * 1000;
export function sessionExpiresAt(token: string): number {
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded: unknown = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")));
    if (typeof decoded !== "object" || decoded === null) return 0;
    const payload = decoded as Record<string, unknown>;
    // Mobile app sessions are issued without an expiry and last until the user signs out.
    if (payload.client === "mobile" && payload.exp === undefined) return Number.POSITIVE_INFINITY;
    if (typeof payload.iat !== "number" || typeof payload.exp !== "number" || !Number.isFinite(payload.iat) || !Number.isFinite(payload.exp)) return 0;
    return Math.min(payload.exp * 1000, payload.iat * 1000 + SESSION_DURATION_MS);
  } catch { return 0; }
}
