import { describe, expect, it } from "vitest";
import { SESSION_DURATION_MS, sessionExpiresAt } from "./session-time";
const token = (payload: unknown) => `header.${btoa(JSON.stringify(payload))}.signature`;
describe("absolute session expiry", () => {
  it("caps legacy tokens at twelve hours", () => {
    expect(sessionExpiresAt(token({ iat: 1000, exp: 1000 + 7 * 86400 }))).toBe(1000 * 1000 + SESSION_DURATION_MS);
  });
  it("respects earlier server expiration", () => {
    expect(sessionExpiresAt(token({ iat: 1000, exp: 1100 }))).toBe(1100000);
  });
  it("rejects malformed or missing timestamps", () => {
    for (const value of ["bad", "a.b.c", token({}), token({ iat: "1", exp: 5 }), token({ iat: 0, exp: null })]) expect(sessionExpiresAt(value)).toBe(0);
  });
  it("never expires a mobile token that was issued without an expiry", () => {
    expect(sessionExpiresAt(token({ iat: 1000, client: "mobile" }))).toBe(Number.POSITIVE_INFINITY);
    expect(sessionExpiresAt(token({ iat: 1000 }))).toBe(0);
  });
});
