export type ShiftTemplate = {
  id: string;
  name: string;
  start: string;
  end: string;
  kind: string;
  breakMin: string;
  on: boolean;
  icon?: string;
  color?: string;
};

export const DEFAULT_SHIFT_TYPES: ShiftTemplate[] = [
  { id: "early-morning", name: "Early Morning", start: "04:00", end: "08:00", kind: "Regular", breakMin: "0", on: true, icon: "sunrise", color: "amber" },
  { id: "morning", name: "Morning", start: "08:00", end: "12:00", kind: "Regular", breakMin: "0", on: true, icon: "sun", color: "yellow" },
  { id: "afternoon", name: "Afternoon", start: "12:00", end: "16:00", kind: "Regular", breakMin: "0", on: true, icon: "cloud-sun", color: "sky" },
  { id: "evening", name: "Evening", start: "16:00", end: "20:00", kind: "Regular", breakMin: "0", on: true, icon: "sunset", color: "orange" },
  { id: "late-evening", name: "Late Evening", start: "20:00", end: "00:00", kind: "Regular", breakMin: "0", on: true, icon: "moon-star", color: "violet" },
  { id: "night", name: "Night", start: "00:00", end: "04:00", kind: "Regular", breakMin: "0", on: true, icon: "moon", color: "indigo" },
];

export function defaultShiftTypes(): ShiftTemplate[] {
  return DEFAULT_SHIFT_TYPES.map(row => ({ ...row }));
}

export function shiftTypesFromDealer(deskShifts: unknown): ShiftTemplate[] {
  if (!Array.isArray(deskShifts) || !deskShifts.length) return defaultShiftTypes().filter(row => row.on);
  const rows = deskShifts.flatMap((row): ShiftTemplate[] => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const id = String(item.id ?? "").trim();
    const name = String(item.name ?? "").trim();
    if (!id || !name) return [];
    return [{
      id,
      name,
      start: String(item.start ?? "06:00"),
      end: String(item.end ?? "14:00"),
      kind: String(item.kind ?? "Regular"),
      breakMin: String(item.breakMin ?? "0"),
      on: item.on !== false,
      icon: item.icon ? String(item.icon) : undefined,
      color: item.color ? String(item.color) : undefined,
    }];
  });
  const enabled = rows.filter(row => row.on);
  return enabled.length ? enabled : defaultShiftTypes().filter(row => row.on);
}

export function shiftTypeAtTime(types: ShiftTemplate[], now = new Date()): ShiftTemplate | undefined {
  const enabled = types.filter(type => type.on);
  const minute = now.getHours() * 60 + now.getMinutes();
  return enabled.find(type => {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(type.start) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(type.end)) return false;
    const [startHour, startMinute] = type.start.split(":").map(Number);
    const [endHour, endMinute] = type.end.split(":").map(Number);
    const start = startHour * 60 + startMinute;
    const end = endHour * 60 + endMinute;
    return end > start ? minute >= start && minute < end : minute >= start || minute < end;
  }) ?? enabled[0];
}

export function pumpLabelFor(nozzle: { label: string; pumpName?: string | null }) {
  const named = nozzle.pumpName?.trim();
  if (named) return named;
  return nozzle.label.replace(/\s*N\d+\s*$/i, "").trim() || "Pump";
}

export function groupNozzlesByPump<T extends { id: string; label: string; product: string; pumpName?: string | null }>(nozzles: T[]) {
  const groups = new Map<string, T[]>();
  for (const nozzle of nozzles) {
    const key = pumpLabelFor(nozzle);
    const list = groups.get(key) ?? [];
    list.push(nozzle);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([pump, items]) => ({
      pump,
      items: [...items].sort((a, b) => a.label.localeCompare(b.label, "en")),
    }));
}
