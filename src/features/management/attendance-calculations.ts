import { useEffect, useState } from "react";
import { validDate } from "../../core/format";
import type { RecordData } from "./shared";
const text = (value: unknown) => value == null ? "" : String(value);
const obj = (v: unknown): RecordData => v && typeof v === "object" && !Array.isArray(v) ? v as RecordData : {};
export function useNowMs() {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  return nowMs;
}

export function attendanceDay(value: unknown) {
  const date = new Date(text(value));
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
export function addCalendarDays(day: string, count: number) {
  const date = new Date(`${validDate(day)}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
export function dateRange(from: string, to: string) {
  validDate(from); validDate(to);
  if (to < from) throw new Error("End date must be on or after start date.");
  const count = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  if (count > 366) throw new Error("Select at most 366 days.");
  return Array.from({ length: count }, (_, i) => addCalendarDays(from, i));
}
export function monthDays(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Enter a month as YYYY-MM.");
  const [year, value] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year, value, 0)).getUTCDate();
  return Array.from({ length: end }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}
export function shiftDuties(shift: RecordData): RecordData[] {
  const duties = shift.duties ?? obj(shift.entry).duties;
  return Array.isArray(duties) ? duties as RecordData[] : [];
}
export function employeeShifts(personId: string, day: string, shifts: RecordData[]) {
  return shifts.filter(shift => attendanceDay(shift.startsAt) <= day && attendanceDay(shift.endsAt) >= day
    && shiftDuties(shift).some(duty => (duty.partyId ?? duty.userId) === personId));
}
export function employeeShift(personId: string, day: string, shifts: RecordData[]) {
  return employeeShifts(personId, day, shifts)[0];
}
export function attendanceMark(personId: string, day: string, punches: RecordData[], shifts: RecordData[], now: string): "Present" | "Late" | "Absent" | "—" {
  if (day > now) return "—";
  const entries = punches.filter(p => p.partyId === personId && attendanceDay(p.checkIn) === day);
  if (!entries.length) return "Absent";
  const shift = employeeShift(personId, day, shifts);
  return shift && entries.some(p => Date.parse(text(p.checkIn)) - Date.parse(text(shift.startsAt)) > 15 * 60000) ? "Late" : "Present";
}
export function attendanceTotals(personId: string, days: string[], punches: RecordData[], shifts: RecordData[], now: string) {
  const marks = days.map(day => attendanceMark(personId, day, punches, shifts, now));
  const present = marks.filter(mark => mark === "Present").length;
  const late = marks.filter(mark => mark === "Late").length;
  const absent = marks.filter(mark => mark === "Absent").length;
  const elapsed = present + late + absent;
  return { present, late, absent, days: elapsed, rate: elapsed ? `${Math.round((present + late) / elapsed * 100)}%` : "—", marks };
}
export function completedMinutes(punches: RecordData[]) {
  return punches.reduce((sum, punch) => {
    const elapsed = punch.checkOut ? Date.parse(text(punch.checkOut)) - Date.parse(text(punch.checkIn)) : 0;
    return sum + (Number.isFinite(elapsed) ? Math.max(0, Math.floor(elapsed / 60000)) : 0);
  }, 0);
}
export function workedMinutes(punches: RecordData[], at: number) {
  return completedMinutes(punches.map(punch => punch.checkOut ? punch : { ...punch, checkOut: new Date(at).toISOString() }));
}
export const hoursLabel = (minutes: number) => minutes <= 0 ? "—" : `${Math.floor(minutes / 60)}h ${String(Math.floor(minutes % 60)).padStart(2, "0")}m`;
export function employeeCode(person: RecordData) {
  return text(person.employeeCode).trim() || `PZ-${text(person.id).replace("u-", "").toUpperCase()}`;
}
export function employeeDesignation(person: RecordData) {
  const labels: Record<string, string> = { cashier: "Cashier", pump_boy: "Pump operator", supervisor: "Supervisor", air_boy: "Air boy", dsm: "Dealer salesman", custom: "Custom" };
  return text(person.designation).trim() || labels[text(person.staffType)] || "Staff";
}
export function rosterStaffBody(draft: RecordData, people: RecordData[], shift?: RecordData) {
  const staffIds = people.filter(person => draft[`staff:${person.id}`] === true).map(person => person.id!);
  if (!staffIds.length) throw new Error("Assign at least one active employee here. To clear a roster, use the individual Remove employee buttons on the shift card.");
  const configured = obj(shift?.entry).nozzleIds;
  const nozzleIds = Array.isArray(configured) ? configured.filter((id): id is string => typeof id === "string" && Boolean(id)) : [];
  return { staffIds, ...(nozzleIds.length ? { nozzleIds } : {}) };
}
export function leaveBalance(personId: string, year: string, requests: RecordData[], entitlement: number) {
  const used = requests.filter(r => r.partyId === personId && r.status === "approved" && text(r.docDate).startsWith(year))
    .reduce((sum, r) => sum + Number(r.amount || 0), 0);
  return { entitlement, used, remaining: Math.max(0, entitlement - used) };
}
