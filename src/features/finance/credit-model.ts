import type { Shift } from "../../core/types";
import { money } from "../../core/format";
import type { Customer, FinanceDoc } from "./shared";

export type CreditHealth = "healthy" | "watch" | "critical";
export interface TempCustomer { id: string; name: string; phone: string; vehicle: string; outstanding: number; virtual?: boolean }
export interface CreditCustomer extends Customer { virtual?: boolean; vehicles?: string[] }
export interface CreditDriver {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  photoKey?: string;
  photoId?: string;
  photoUrl?: string | null;
  active?: boolean;
}

export function customerDrivers(account: { profile?: Record<string, unknown> | null } | null | undefined): CreditDriver[] {
  const raw = account?.profile?.drivers;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const name = String(row.name ?? "").trim();
    if (!name) return [];
    return [{
      id: String(row.id || `driver-${index}`),
      name,
      phone: String(row.phone ?? "").trim(),
      vehicle: String(row.vehicle ?? "").trim().toUpperCase(),
      photoKey: typeof row.photoKey === "string" ? row.photoKey : undefined,
      photoId: typeof row.photoId === "string" ? row.photoId : undefined,
      photoUrl: typeof row.photoUrl === "string" ? row.photoUrl : null,
      active: row.active !== false,
    }];
  });
}

export function creditHealthOf(outstanding: number, limit: number): CreditHealth {
  const used = limit > 0 ? outstanding / limit : 0;
  if (used >= 0.85 || outstanding > 80000) return "critical";
  if (used >= 0.45 || outstanding > 20000) return "watch";
  return "healthy";
}
export function creditHealthLabel(health: CreditHealth) {
  if (health === "healthy") return "Healthy";
  if (health === "watch") return "Watch";
  return "Critical";
}
export function creditHealthTone(health: CreditHealth) {
  if (health === "healthy") return "ok" as const;
  if (health === "watch") return "warn" as const;
  return "bad" as const;
}
export function mergeVehicles(...lists: (Iterable<string> | string | null | undefined)[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    const items = typeof list === "string" || list == null ? [list] : list;
    for (const raw of items) {
      const name = String(raw ?? "").trim().toUpperCase();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
  }
  return out;
}
export function creditReminderBody(account: { name: string; outstanding?: number | null; overdue?: number | null; overdueDays?: number | null }) {
  const outstanding = money(account.outstanding ?? 0);
  const overdue = account.overdue ? ` Overdue ${money(account.overdue)}${account.overdueDays ? ` (${account.overdueDays} days)` : ""}.` : "";
  return `Hello ${account.name}, your Petroz credit outstanding is ${outstanding}.${overdue} Please arrange payment. Thank you.`;
}
export interface Movement {
  id: string; accountId: string; kind: "lift" | "payment" | "credit_note" | "debit_note";
  amount: number; at: string; note: string; shiftId?: string | null; reference?: string | null;
  category?: string | null; docNo?: string | null; status: string; mode?: string | null; virtual?: boolean;
}
interface CreditLine { id: string; kind: string; customerId?: string; name: string; phone: string; vehicle: string; amount: number }
const round = (n: number) => Math.round(n * 100) / 100;
const personKey = (name: string, phone: string) => `${name.trim().toLowerCase()}|${phone.replace(/\D/g, "")}`;
function lines(value: unknown): CreditLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw, index) => {
    if (!raw || typeof raw !== "object") return [];
    const amount = round(Number(raw.amount) || 0);
    if (amount <= 0) return [];
    const name = String(raw.name ?? "").trim(), phone = String(raw.phone ?? "").trim();
    const kind = raw.kind === "temp_credit" ? "temp_credit" : "credit";
    return [{ id: String(raw.id || `${kind}:${index}:${personKey(name, phone)}:${amount}`), kind, name, phone,
      customerId: typeof raw.customerId === "string" && raw.customerId ? raw.customerId : undefined,
      vehicle: String(raw.vehicle ?? "").trim(), amount }];
  });
}
export function ownCreditShifts(shifts: Shift[], account: Customer): Shift[] {
  const matches = (line: CreditLine) => line.kind !== "temp_credit" && (line.customerId === account.id
    || (!line.customerId && personKey(line.name, line.phone) === personKey(account.name, account.phone ?? "")));
  return shifts.map(shift => ({ ...shift, entry: {
    creditSales: lines(shift.entry.creditSales).filter(matches), creditReceipts: lines(shift.entry.creditReceipts).filter(matches),
  } })).filter(shift => (shift.entry.creditSales as CreditLine[]).length || (shift.entry.creditReceipts as CreditLine[]).length);
}
export const movementSign = (row: Movement) => row.status === "cancelled" ? 0 : row.kind === "payment" || row.kind === "credit_note" ? -row.amount : row.amount;
export function creditBooks(people: Customer[], docs: FinanceDoc[], shifts: Shift[], temporary: TempCustomer[] = []) {
  const accounts: CreditCustomer[] = people.filter(person => person.active !== false).map(person => ({ ...person }));
  const known = new Set(accounts.map(person => person.id));
  const movements: Movement[] = docs.filter(doc => doc.partyId && known.has(doc.partyId)
    && (doc.kind === "receipt" || doc.kind === "adjustment" || (doc.kind === "sale" && doc.mode === "credit")))
    .map(doc => ({ id: doc.id, accountId: doc.partyId!, kind: doc.kind === "receipt" ? "payment" : doc.category === "credit_note" ? "credit_note" : doc.category === "debit_note" ? "debit_note" : "lift",
      amount: doc.net, at: doc.createdAt || doc.docDate, note: doc.note ?? "", reference: doc.reference, category: doc.category,
      shiftId: doc.shiftId, docNo: doc.docNo, status: doc.status, mode: doc.mode }));
  const used = new Set<string>();
  const temps = temporary.map(person => ({ ...person }));
  const tempDue = new Map<string, number>();
  const tempSample = new Map<string, CreditLine>();
  for (const shift of shifts) {
    for (const receipt of [false, true]) {
      const duplicates = new Map<string, number>();
      for (const line of lines(receipt ? shift.entry.creditReceipts : shift.entry.creditSales)) {
        const key = line.customerId || personKey(line.name, line.phone);
        const prefix = receipt ? "shift-receipt" : "shift-credit";
        const base = `${prefix}:${shift.id}:${line.kind}:${key}`;
        const index = duplicates.get(base) ?? 0;
        duplicates.set(base, index + 1);
        const ref = index === 0 ? base : `${base}:${index}`;
        if (line.kind === "temp_credit") {
          tempDue.set(key, round((tempDue.get(key) ?? 0) + (receipt ? -line.amount : line.amount)));
          if (!receipt) tempSample.set(key, line);
          continue;
        }
        let account = (line.customerId ? accounts.find(person => person.id === line.customerId) : undefined)
          ?? (line.name ? accounts.find(person => personKey(person.name, person.phone ?? "") === personKey(line.name, line.phone)) : undefined);
        if (!account && receipt) continue;
        if (!account) {
          account = { id: line.customerId || `shift-credit-${(personKey(line.name, line.phone) || line.id).replace(/[^a-z0-9]+/gi, "-")}`,
            name: line.name || "Credit customer", role: "credit_customer", phone: line.phone, vehicle: line.vehicle,
            outletIds: [shift.outletId], permissionGrants: [], permissionRevokes: [], outstanding: 0, virtual: true };
          accounts.push(account);
        }
        const kind = receipt ? "payment" : "lift";
        const found = movements.find(txn => !used.has(txn.id) && txn.accountId === account!.id && txn.kind === kind && txn.amount === line.amount
          && ((txn.shiftId && ["shift_credit", "shift_credit_receipt"].includes(txn.category ?? "")) ? txn.shiftId === shift.id
            : txn.reference?.includes(`:${shift.id}:`) || txn.docNo?.includes(`:${shift.id}:`) || txn.id.includes(`:${shift.id}:`)
              || (txn.at >= shift.startsAt && txn.at <= shift.endsAt)));
        if (found) { used.add(found.id); continue; }
        movements.push({ id: ref, accountId: account.id, kind, amount: line.amount, at: shift.startsAt, shiftId: shift.id,
          reference: ref, note: `${shift.label} ${receipt ? "credit received" : "credit sale"}${line.vehicle ? ` · ${line.vehicle}` : ""}`,
          status: receipt ? "completed" : "open", mode: receipt ? "cash" : "credit", virtual: true });
        account.outstanding = receipt ? round(Math.max(0, (account.outstanding ?? 0) - line.amount)) : round((account.outstanding ?? 0) + line.amount);
      }
    }
  }
  for (const account of accounts) {
    const shiftNet = round(movements.filter(txn => txn.accountId === account.id &&
      [txn.reference, txn.id].some(value => value?.startsWith("shift-credit:") || value?.startsWith("shift-receipt:"))).reduce((n, txn) => n + movementSign(txn), 0));
    if ((account.outstanding ?? 0) < shiftNet) account.outstanding = shiftNet;
  }
  for (const [key, amount] of tempDue) {
    const due = round(Math.max(0, amount));
    const temp = temps.find(person => person.id === key || personKey(person.name, person.phone) === key);
    if (temp) temp.outstanding = Math.max(temp.outstanding, due);
    else {
      const sample = tempSample.get(key);
      temps.push({ id: sample?.customerId || `temp:${key}`, name: sample?.name || "Temporary credit",
        phone: sample?.phone ?? "", vehicle: sample?.vehicle ?? "", outstanding: due, virtual: true });
    }
  }
  return { accounts, movements, temps };
}
