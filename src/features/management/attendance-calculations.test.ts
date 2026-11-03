import { describe, expect, it } from "vitest";
import { addCalendarDays, attendanceDay, attendanceMark, attendanceTotals, completedMinutes, dateRange, employeeCode, employeeDesignation, employeeShift, employeeShifts, hoursLabel, leaveBalance, monthDays, rosterStaffBody, workedMinutes } from "./attendance-calculations";
const shifts = [{ id: "s1", label: "Morning", startsAt: "2026-03-01T03:30:00Z", endsAt: "2026-03-01T12:30:00Z", duties: [{ partyId: "employee", nozzleId: "n1" }] }];
const punches = [
  { partyId: "employee", checkIn: "2026-03-01T03:46:00Z", checkOut: "2026-03-01T12:30:00Z" },
  { partyId: "employee", checkIn: "2026-03-02T03:30:00Z", checkOut: null },
];
describe("web-compatible attendance calculations", () => {
  it("uses Indian dates even across UTC midnight", () => {
    expect(attendanceDay("2026-03-01T22:00:00Z")).toBe("2026-03-02");
    expect(attendanceDay("invalid")).toBe("");
  });
  it("handles leap-year monthly registers", () => {
    expect(monthDays("2024-02")).toHaveLength(29);
    expect(monthDays("2026-02")).toHaveLength(28);
    expect(() => monthDays("2026-13")).toThrow("YYYY-MM");
  });
  it("moves weeks across month and year boundaries", () => {
    expect(addCalendarDays("2026-01-03", -7)).toBe("2025-12-27");
    expect(addCalendarDays("2024-02-28", 1)).toBe("2024-02-29");
  });
  it("validates date ranges rather than silently truncating them", () => {
    expect(dateRange("2026-02-27", "2026-03-01")).toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
    expect(() => dateRange("2026-03-01", "2026-02-28")).toThrow("End date");
    expect(() => dateRange("2026-01-01", "2027-01-02")).toThrow("366");
    expect(() => dateRange("2026-02-30", "2026-03-01")).toThrow("valid date");
  });
  it("marks late only with an assigned shift beyond the web's 15-minute threshold", () => {
    expect(attendanceMark("employee", "2026-03-01", punches, shifts, "2026-03-04")).toBe("Late");
    expect(attendanceMark("employee", "2026-03-01", [{ partyId: "employee", checkIn: "2026-03-01T03:45:00Z" }], shifts, "2026-03-04")).toBe("Present");
    expect(attendanceMark("employee", "2026-03-01", punches, [], "2026-03-04")).toBe("Present");
  });
  it("marks no punch absent while keeping future cells blank", () => {
    expect(attendanceMark("employee", "2026-03-03", punches, shifts, "2026-03-04")).toBe("Absent");
    expect(attendanceMark("employee", "2026-03-05", punches, shifts, "2026-03-04")).toBe("—");
  });
  it("summarises present, late, absent and calendar-day attendance rate", () => {
    expect(attendanceTotals("employee", ["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-05"], punches, shifts, "2026-03-04"))
      .toEqual({ present: 1, late: 1, absent: 1, days: 3, rate: "67%", marks: ["Late", "Present", "Absent", "—"] });
  });
  it("has no fabricated percentage for a wholly future register", () => {
    expect(attendanceTotals("employee", ["2026-04-01"], punches, shifts, "2026-03-01").rate).toBe("—");
  });
  it("finds overnight roster assignments on both covered days", () => {
    const overnight = [{ ...shifts[0], startsAt: "2026-03-01T16:30:00Z", endsAt: "2026-03-02T00:30:00Z" }];
    expect(employeeShift("employee", "2026-03-02", overnight)?.id).toBe("s1");
    expect(employeeShift("other", "2026-03-02", overnight)).toBeUndefined();
  });
  it("includes every assignment when multiple shifts cover the same day", () => {
    expect(employeeShifts("employee", "2026-03-01", [...shifts, { ...shifts[0], id: "s2", label: "Evening" }]).map(shift => shift.label)).toEqual(["Morning", "Evening"]);
  });
  it("ignores invalid and negative punch intervals in completed hours", () => {
    expect(completedMinutes([...punches, { checkIn: "bad", checkOut: "bad" }, { checkIn: "2026-03-02T04:30:00Z", checkOut: "2026-03-02T03:30:00Z" }])).toBe(524);
    expect(hoursLabel(524)).toBe("8h 44m");
    expect(hoursLabel(60)).toBe("1h 00m");
    expect(hoursLabel(0)).toBe("—");
  });
  it("includes open punches to a supplied refresh time for web hours reports", () => {
    expect(workedMinutes(punches, Date.parse("2026-03-02T04:30:00Z"))).toBe(584);
  });
  it("uses saved employee IDs and exact web fallback labels", () => {
    expect(employeeCode({ id: "u-ab12" })).toBe("PZ-AB12");
    expect(employeeCode({ id: "u-ab12", employeeCode: " E-1 " })).toBe("E-1");
    expect(employeeDesignation({ staffType: "pump_boy" })).toBe("Pump operator");
    expect(employeeDesignation({ designation: "Accounts", staffType: "cashier" })).toBe("Accounts");
  });
});
describe("real leave balances and roster payloads", () => {
  it("counts only this employee's approved requests starting in the selected year", () => {
    const requests = [
      { partyId: "employee", status: "approved", docDate: "2026-01-01", amount: 3 },
      { partyId: "employee", status: "pending", docDate: "2026-01-02", amount: 8 },
      { partyId: "employee", status: "approved", docDate: "2025-12-31", amount: 2 },
      { partyId: "other", status: "approved", docDate: "2026-01-01", amount: 5 },
    ];
    expect(leaveBalance("employee", "2026", requests, 12)).toEqual({ entitlement: 12, used: 3, remaining: 9 });
    expect(leaveBalance("employee", "2026", requests, 2).remaining).toBe(0);
  });
  it("sends the existing exact shift staffIds operation, not invented roster data", () => {
    expect(rosterStaffBody({ "staff:a": true, "staff:b": false, "staff:other": true }, [{ id: "a" }, { id: "b" }])).toEqual({ staffIds: ["a"] });
  });
  it("preserves configured nozzles when reassigning a cleared shift roster", () => {
    expect(rosterStaffBody({ "staff:a": true }, [{ id: "a" }], { duties: [], entry: { nozzleIds: ["n1", "n2"] } }))
      .toEqual({ staffIds: ["a"], nozzleIds: ["n1", "n2"] });
  });
  it("rejects the backend's invalid empty staffIds bulk operation", () => {
    expect(() => rosterStaffBody({ "staff:a": false }, [{ id: "a" }])).toThrow("at least one active");
  });
});
