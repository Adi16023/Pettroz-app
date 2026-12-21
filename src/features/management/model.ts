import type { User } from "../../core/types";
import { required, today, validDate } from "../../core/format";

type Data = Record<string, unknown> & { id?: string };
const text = (value: unknown) => value == null ? "" : String(value);
export const STAFF_TYPES = ["cashier", "pump_boy", "supervisor", "air_boy", "dsm", "custom"];
export const PERMISSIONS = ["fuel_sales", "nozzle_readings", "tank_dip", "cng_readings", "ev_readings", "lubricant_sales", "fmcg_sales", "cash_handling", "payment_entry", "cash_reconciliation", "credit_sale", "invoice_generation", "thermal_printing", "customer_service", "expenses", "salary_advance", "shift_closing", "attendance", "sos", "idea_bank", "rewards", "reports"];
export const STAFF_DEFAULTS: Record<string, string[]> = {
  cashier: ["nozzle_readings", "fuel_sales", "payment_entry", "cash_handling", "cash_reconciliation", "credit_sale", "invoice_generation", "thermal_printing", "shift_closing", "expenses", "salary_advance"],
  pump_boy: ["customer_service"], supervisor: ["attendance", "customer_service", "reports"], air_boy: ["customer_service"],
  dsm: ["fuel_sales", "lubricant_sales", "fmcg_sales", "customer_service", "invoice_generation"], custom: [],
};
export const isReadOnly = (role: string | undefined) => role === "auditor" || role === "accounts_auditor";

export function canOpenManagement(module: string, user: User): boolean {
  const { role } = user;
  if (module === "support") return true;
  if (module === "admin-users" || module === "admin-support") return role === "super_admin";
  if (module === "settings" || module === "offers") return role === "owner" || role === "super_admin";
  if (module === "contacts") return role === "owner" || role === "manager";
  if (module === "staff") return role === "owner" || role === "manager" || role === "super_admin";
  if (module === "audit") return role === "owner" || role === "manager" || role === "auditor" || role === "super_admin";
  if (module === "attendance") {
    if (["owner", "manager", "auditor", "admin", "hr", "employee", "super_admin"].includes(role)) return true;
    return role === "staff" && !user.permissionRevokes.includes("attendance")
      && (user.permissionGrants.includes("attendance") || (STAFF_DEFAULTS[user.staffType ?? "custom"] ?? []).includes("attendance"));
  }
  return false;
}

const LIQUID_FUELS = new Set(["ms", "hsd", "power", "petrol (ms)", "diesel (hsd)", "power95", "power99", "power100",
  "petrol / ms", "xtrapremium", "xp95", "xp100", "diesel / hsd", "xtramile", "xtragreen", "speed", "speed 97", "speed 100",
  "hi-speed diesel", "turbojet", "petrol", "diesel", "shell petrol", "shell v-power petrol", "shell diesel", "shell v-power diesel"]);
export function equipmentLitres(fuel: unknown, value: unknown) {
  const n = Number(value ?? 0);
  return LIQUID_FUELS.has(text(fuel).trim().toLowerCase()) && Math.abs(n) < 1000 ? n * 1000 : n;
}

export function localDateTime(value: unknown = new Date()) {
  const d = value instanceof Date ? value : new Date(text(value));
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function punchTime(value: unknown, now = Date.now()): string {
  const date = new Date(required(text(value), "Punch time"));
  if (!Number.isFinite(date.getTime())) throw new Error("Enter a valid punch time.");
  if (date.getTime() > now + 120000) throw new Error("Punch time cannot be in the future.");
  return date.toISOString();
}
export const workedHours = (row: Data) => row.checkOut ? Math.max(0, (Date.parse(text(row.checkOut)) - Date.parse(text(row.checkIn))) / 3600000) : 0;

export function leaveBody(draft: Data, outletId: string) {
  const start = validDate(text(draft.docDate));
  const end = validDate(text(draft.dueDate));
  if (end < start) throw new Error("End date must be on or after start date.");
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  return { outletId, kind: "adjustment", category: "leave", partyId: required(text(draft.partyId), "Employee"),
    reference: required(text(draft.reference), "Leave type"), note: required(text(draft.note), "Reason"), docDate: start, dueDate: end, amount: days, net: days, status: "pending" };
}

export function payrollBody(draft: Data, outletId: string, editing = false) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(text(draft.month))) throw new Error("Enter the pay month as YYYY-MM.");
  for (const key of ["days", "basic", "allowances", "ot", "deductions", "advance"]) {
    if (!Number.isFinite(Number(draft[key])) || Number(draft[key]) < 0) throw new Error(`${key} must be a non-negative number.`);
  }
  if (Number(draft.basic) <= 0) throw new Error("Basic pay must be greater than zero.");
  if (Number(draft.days) > 31) throw new Error("Payable days cannot exceed 31.");
  const net = Math.round((Number(draft.basic) + Number(draft.allowances) + Number(draft.ot) - Number(draft.deductions) - Number(draft.advance)) * 100) / 100;
  if (net < 0) throw new Error("Deductions exceed pay.");
  const lines = ["basic", "allowances", "ot", "deductions", "advance"].map(key => ({ description: key, amount: Number(draft[key]), ...(key === "basic" ? { qty: Number(draft.days) } : {}) }));
  return { outletId, kind: "salary", partyId: draft.partyId, note: draft.month, amount: net, net, lines,
    ...(!editing ? { status: "paid", docDate: today(), docNo: `SAL/${text(draft.month).replace("-", "")}-${required(text(draft.partyId), "Employee").slice(0, 8).toUpperCase()}` } : {}) };
}
