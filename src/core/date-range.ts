import { today } from "./format";

export type RangeKey = "today" | "week" | "month" | "last-month" | "3" | "custom";

export const RANGE_OPTIONS: { id: RangeKey; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "Last week" },
  { id: "month", label: "This month" },
  { id: "last-month", label: "Last month" },
  { id: "3", label: "Last 3 months" },
  { id: "custom", label: "Custom" },
];

function atNoon(date: Date) {
  const copy = new Date(date);
  copy.setHours(12, 0, 0, 0);
  return copy;
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function mondayOf(date: Date) {
  const copy = atNoon(date);
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return copy;
}

export function shiftDay(value: string, days: number) {
  const date = atNoon(new Date(`${value}T12:00:00`));
  date.setDate(date.getDate() + days);
  return dayKey(date);
}

export function rangeBounds(key: RangeKey, customFrom: string, customTo: string, end = today()) {
  const todayDate = atNoon(new Date(`${end}T12:00:00`));
  if (key === "today") return { from: end, to: end };
  if (key === "week") {
    const from = mondayOf(todayDate);
    from.setDate(from.getDate() - 7);
    const to = new Date(from);
    to.setDate(to.getDate() + 6);
    return { from: dayKey(from), to: dayKey(to) };
  }
  if (key === "month") return { from: dayKey(new Date(todayDate.getFullYear(), todayDate.getMonth(), 1, 12)), to: end };
  if (key === "last-month") {
    return {
      from: dayKey(new Date(todayDate.getFullYear(), todayDate.getMonth() - 1, 1, 12)),
      to: dayKey(new Date(todayDate.getFullYear(), todayDate.getMonth(), 0, 12)),
    };
  }
  if (key === "3") {
    const from = new Date(todayDate);
    from.setMonth(from.getMonth() - 3);
    return { from: dayKey(from), to: end };
  }
  const from = customFrom || end;
  const to = customTo || end;
  return from <= to ? { from, to } : { from: to, to: from };
}

export function monthCells(year: number, month: number) {
  const first = new Date(year, month, 1, 12);
  const start = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: 42 }, (_, index) => {
    const day = index - start + 1;
    if (day < 1 || day > days) return null;
    return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  });
}
