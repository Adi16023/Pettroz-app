import { z } from "zod";

export type FieldErrors = Record<string, string>;

const MOBILE_RE = /^[6-9]\d{9}$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/i;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

export function normalizeIndianMobile(value: string): string {
  let digits = digitsOnly(value);
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

export function isIndianMobile(value: string): boolean {
  return MOBILE_RE.test(normalizeIndianMobile(value));
}

export function isEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

export function isGstin(value: string): boolean {
  return GSTIN_RE.test(value.trim());
}

export function isIfsc(value: string): boolean {
  return IFSC_RE.test(value.trim());
}

export function parseMoney(value: string): number | null {
  const cleaned = value.replace(/,/g, "").trim();
  if (!cleaned) return null;
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return n;
}

export const indianMobile = z
  .string()
  .transform(v => normalizeIndianMobile(v))
  .pipe(z.string().regex(MOBILE_RE, "Enter a 10-digit mobile starting with 6–9."));

export const optionalIndianMobile = z
  .string()
  .transform(v => v.trim())
  .superRefine((v, ctx) => {
    if (!v) return;
    if (!MOBILE_RE.test(normalizeIndianMobile(v))) {
      ctx.addIssue({ code: "custom", message: "Enter a 10-digit mobile starting with 6–9." });
    }
  });

export const optionalGstin = z
  .string()
  .transform(v => v.trim().toUpperCase())
  .superRefine((v, ctx) => {
    if (!v) return;
    if (!GSTIN_RE.test(v)) ctx.addIssue({ code: "custom", message: "Enter a valid 15-character GSTIN." });
  });

export const optionalIfsc = z
  .string()
  .transform(v => v.trim().toUpperCase())
  .superRefine((v, ctx) => {
    if (!v) return;
    if (!IFSC_RE.test(v)) ctx.addIssue({ code: "custom", message: "Enter a valid IFSC (e.g. SBIN0001234)." });
  });

export const optionalEmail = z
  .string()
  .transform(v => v.trim())
  .superRefine((v, ctx) => {
    if (!v) return;
    if (!EMAIL_RE.test(v)) ctx.addIssue({ code: "custom", message: "Enter a valid email address." });
  });

export function mobileError(value: string) {
  if (!value.trim()) return null;
  return isIndianMobile(value) ? null : "Enter a 10-digit mobile starting with 6–9.";
}

export function gstinError(value: string) {
  if (!value.trim()) return null;
  return isGstin(value) ? null : "Enter a valid 15-character GSTIN.";
}

export function emailError(value: string) {
  if (!value.trim()) return null;
  return isEmail(value) ? null : "Enter a valid email address.";
}

/** Convenience checks for controlled forms (inline live errors). */
export function checkIndianMobile(value: string, label = "mobile"): string | null {
  if (!value.trim()) return `Enter a ${label}.`;
  if (!isIndianMobile(value)) return `Enter a 10-digit ${label} starting with 6–9.`;
  return null;
}

export function checkOptionalIndianMobile(value: string, label = "mobile"): string | null {
  if (!value.trim()) return null;
  if (!isIndianMobile(value)) return `Enter a 10-digit ${label} starting with 6–9.`;
  return null;
}

export function checkOptionalEmail(value: string): string | null {
  if (!value.trim()) return null;
  if (!isEmail(value)) return "Enter a valid email address.";
  return null;
}

export function checkOptionalGstin(value: string): string | null {
  const v = value.trim();
  if (!v || /^gstin$/i.test(v) || v === "—") return null;
  if (!isGstin(v)) return "Enter a valid 15-character GSTIN.";
  return null;
}

export function checkOptionalIfsc(value: string): string | null {
  if (!value.trim()) return null;
  if (!isIfsc(value)) return "Enter a valid 11-character IFSC.";
  return null;
}

export function checkRequiredText(value: string, label: string, max = 500): string | null {
  const v = value.trim();
  if (!v) return `Enter ${label.toLowerCase()}.`;
  if (v.length > max) return `${label} must be at most ${max} characters.`;
  return null;
}

export function checkVehicleNumber(value: string): string | null {
  const v = value.trim().toUpperCase();
  if (!v) return "Enter a vehicle number.";
  if (v.length < 4) return "Vehicle number looks too short.";
  if (v.length > 16) return "Vehicle number must be at most 16 characters.";
  return null;
}
