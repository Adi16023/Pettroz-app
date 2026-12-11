import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router/react-navigation";
import { api, messageOf, scoped } from "../../core/api";
import { useResource } from "../../core/query";
import { useSession } from "../../core/session";
import { money, today } from "../../core/format";
import { DateField, DeskCard, DeskSearch, Empty, ErrorNotice, Field, FilterChips, InfoRows, Label, Loading, Picker, Screen, Section } from "../../ui";
import { object, options, text, type RecordData } from "./shared";
import { AttendanceExport } from "./files";
import { addCalendarDays, attendanceDay, attendanceMark, attendanceTotals, dateRange, employeeCode, employeeDesignation, hoursLabel, leaveBalance, monthDays, workedMinutes } from "./attendance-calculations";
import type { ExportSheet } from "./file-model";

export function useAttendanceData() {
  const { outletId, user } = useSession();
  const focused = useIsFocused();
  return useQuery({
    queryKey: [user?.id, outletId, "management", "attendance-complete"],
    enabled: Boolean(user && outletId && focused),
    queryFn: async ({ signal }) => {
      const [people, punches, shifts, documents, dealer] = await Promise.all([
        api<RecordData[]>(scoped("/api/parties", outletId), { signal }),
        api<RecordData[]>(scoped("/api/attendance", outletId), { signal }),
        api<RecordData[]>(scoped("/api/shifts", outletId), { signal }),
        api<RecordData[]>(scoped("/api/documents?kind=payment,adjustment", outletId), { signal }),
        api<RecordData>(scoped("/api/dealer", outletId), { signal }),
      ]);
      const details: RecordData[] = [];
      for (let offset = 0; offset < shifts.length; offset += 8) {
        details.push(...await Promise.all(shifts.slice(offset, offset + 8).map(shift => api<RecordData>(`/api/shifts/${shift.id}`, { signal }))));
      }
      return { people, punches, shifts: details, documents, dealer };
    },
  });
}
const crew = (people: RecordData[]) => people.filter(p => p.role === "staff" || p.role === "manager");
const designation = employeeDesignation;

export function AttendanceRegister() {
  const query = useAttendanceData();
  const { outletId, outlets } = useSession();
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [personId, setPersonId] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [display, setDisplay] = useState("month");
  let days: string[] = [];
  let validation: string | null = null;
  try { days = display === "week" ? dateRange(addCalendarDays(today(), -6), today()) : monthDays(month); } catch (e) { validation = messageOf(e); }
  const people = crew(query.data?.people ?? []).filter(person => (!personId || person.id === personId) && `${text(person.name)} ${text(person.employeeCode)} ${designation(person)}`.toLowerCase().includes(search.toLowerCase()));
  const punches = query.data?.punches ?? [];
  const shifts = query.data?.shifts ?? [];
  const now = today();
  const sheet: ExportSheet = {
    title: "Attendance register", filename: "attendance-register", columns: ["Date", "Employee", "Code", "Designation", "Status"],
    rows: days.filter(day => day <= now).flatMap(day => people.flatMap(person => {
      const mark = attendanceMark(person.id!, day, punches, shifts, now);
      return status && mark !== status ? [] : [[day, text(person.name), employeeCode(person), designation(person), mark]];
    })),
  };
  return <Screen title="Attendance register" refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }}>
    <Section><FilterChips value={display} options={[{ value: "month", label: "Monthly" }, { value: "week", label: "Last 7 days" }]} onChange={setDisplay} />
      {display === "month" ? <Field label="Month (YYYY-MM)" value={month} onChangeText={setMonth} /> : null}
      <DeskSearch value={search} onChangeText={setSearch} placeholder="Search employee or designation" />
      <Picker label="Employee" value={personId} options={[{ value: "", label: "All employees" }, ...crew(query.data?.people ?? []).map(person => ({ value: person.id!, label: text(person.name) }))]} onChange={setPersonId} />
      <Picker label="Status" value={status} options={[{ value: "", label: "All statuses" }, ...options(["Present", "Late", "Absent"])]} onChange={setStatus} />
    </Section>
    <ErrorNotice message={validation || (query.error ? messageOf(query.error) : null)} retry={() => { void query.refetch(); }} />
    {query.isLoading ? <Loading /> : !validation ? <>
      <AttendanceExport sheet={sheet} outlet={outlets.find(o => o.id === outletId)?.name ?? ""} disabled={Boolean(query.error)} />
      <Section><Label muted>P = present; L = late; A = no punch. Future dates stay blank. Hours include open punches up to the last refresh. Like the web register, absent means no recorded punch—not an enforced working-calendar or leave determination.</Label></Section>
      {people.length ? people.map(person => {
        const totals = attendanceTotals(person.id!, days, punches, shifts, now);
        const entries = punches.filter(p => p.partyId === person.id && days.includes(attendanceDay(p.checkIn)));
        return <DeskCard key={person.id} title={text(person.name)} hint={`${employeeCode(person)} · ${designation(person)} · ${totals.present + totals.late}/${totals.days}`}>
          <InfoRows rows={[
            { label: "Present", value: totals.present }, { label: "Late", value: totals.late }, { label: "Absent", value: totals.absent },
            { label: "Hours", value: hoursLabel(workedMinutes(entries, query.dataUpdatedAt)) },
            ...days.filter((_, i) => !status || totals.marks[i] === status).map(day => ({ label: day, value: attendanceMark(person.id!, day, punches, shifts, now) })),
          ]} />
        </DeskCard>;
      }) : <Empty />}
    </> : null}
  </Screen>;
}

export function LeaveBalances() {
  const { outletId } = useSession();
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const leave = useResource<RecordData[]>(scoped("/api/documents?kind=adjustment&category=leave", outletId));
  const dealer = useResource<RecordData>(scoped("/api/dealer", outletId));
  const [year, setYear] = useState(() => today().slice(0, 4));
  const entitlementValue = object(object(object(object(dealer.data?.prefs).attendance).leave).fields)["Annual entitlement (days)"];
  const number = Number(Array.isArray(entitlementValue) ? entitlementValue[0] : entitlementValue);
  const entitlement = number > 0 ? number : 42;
  const staff = (people.data ?? []).filter(p => p.role === "staff");
  const error = people.error || leave.error || dealer.error;
  const reload = () => { void people.refetch(); void leave.refetch(); void dealer.refetch(); };
  return <Screen title="Leave balances" onRefresh={reload} refreshing={people.isRefetching || leave.isRefetching}>
    <Section><Field label="Calendar year (YYYY)" value={year} onChangeText={setYear} /><Label muted>Matches the web balance calculation: configured annual entitlement, otherwise its 42-day fallback; approved requests starting in the selected year reduce balance.</Label></Section>
    <ErrorNotice message={!/^\d{4}$/.test(year) ? "Enter a four-digit year." : error ? messageOf(error) : null} retry={reload} />
    {people.isLoading || leave.isLoading || dealer.isLoading ? <Loading /> : !error && /^\d{4}$/.test(year) ? staff.length ? staff.map(person => {
      const balance = leaveBalance(person.id!, year, leave.data ?? [], entitlement);
      return <DeskCard key={person.id} title={text(person.name)} hint={`${employeeCode(person)} · ${designation(person)} · ${balance.remaining} days left`}>
        <InfoRows rows={[{ label: "Entitlement", value: balance.entitlement }, { label: "Approved days used", value: balance.used }, { label: "Remaining", value: balance.remaining }]} />
      </DeskCard>;
    }) : <Empty text="No staff at this outlet." /> : null}
  </Screen>;
}

export function AttendanceReportSuite() {
  const query = useAttendanceData();
  const { outlets, outletId } = useSession();
  const [tab, setTab] = useState("attendance");
  const [from, setFrom] = useState(() => `${today().slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [search, setSearch] = useState("");
  let days: string[] = [];
  let validation: string | null = null;
  try { days = dateRange(from, to).filter(day => day <= today()); } catch (e) { validation = messageOf(e); }
  const people = crew(query.data?.people ?? []).filter(person => `${text(person.name)} ${text(person.employeeCode)} ${designation(person)}`.toLowerCase().includes(search.toLowerCase()));
  const punches = query.data?.punches ?? [];
  const shifts = query.data?.shifts ?? [];
  const documents = query.data?.documents ?? [];
  const outlet = outlets.find(o => o.id === outletId)?.name ?? "";
  let sheet: ExportSheet = { title: "Attendance report", filename: "attendance-report", columns: ["Employee", "Code", "Designation", "Present", "Late", "Absent", "Working days", "Attendance %"], rows: [] };
  if (tab === "attendance") sheet.rows = people.map(person => {
    const total = attendanceTotals(person.id!, days, punches, shifts, today());
    return [text(person.name), employeeCode(person), designation(person), total.present, total.late, total.absent, total.days, total.rate];
  });
  if (tab === "payroll") sheet = { title: "Hours and advances", filename: "payroll-hours", columns: ["Employee", "Code", "Designation", "Punches", "Hours", "Advances"],
    rows: people.map(person => {
      const entries = punches.filter(p => p.partyId === person.id && attendanceDay(p.checkIn) >= from && attendanceDay(p.checkIn) <= to);
      // The web hours/advances report includes all non-rejected advances, not just the current month.
      const drawn = documents.filter(d => d.kind === "payment" && d.category === "advance" && d.partyId === person.id && d.status !== "rejected").reduce((sum, d) => sum + Number(d.net), 0);
      return [text(person.name), employeeCode(person), designation(person), entries.length, hoursLabel(workedMinutes(entries, query.dataUpdatedAt)), drawn ? money(drawn) : "—"];
    }) };
  if (tab === "leave") sheet = { title: "Leave report", filename: "leave-report", columns: ["Employee", "Code", "Designation", "Leave days"],
    rows: people.filter(p => p.role === "staff").map(person => [text(person.name), employeeCode(person), designation(person),
      documents.filter(d => d.kind === "adjustment" && d.category === "leave" && d.partyId === person.id && d.status === "approved" && text(d.docDate).slice(0, 10) >= from && text(d.docDate).slice(0, 10) <= to).reduce((sum, d) => sum + Number(d.amount || 0), 0)]) };
  if (tab === "employees") sheet = { title: "Employee report", filename: "employee-report", columns: ["Employee", "Code", "Designation", "Outlet", "Present", "Attendance %"],
    rows: people.filter(p => p.role === "staff").map(person => {
      const total = attendanceTotals(person.id!, days, punches, shifts, today());
      return [text(person.name), employeeCode(person), designation(person), outlet, total.present, total.rate];
    }) };
  return <Screen title="Workforce reports" onRefresh={() => { void query.refetch(); }} refreshing={query.isRefetching}>
    <FilterChips value={tab} options={options(["attendance", "payroll", "leave", "employees"])} onChange={setTab} />
    <Section><DateField label="From" value={from} onChange={setFrom} /><DateField label="To" value={to} onChange={setTo} /><DeskSearch value={search} onChangeText={setSearch} placeholder="Search employees" /></Section>
    <ErrorNotice message={validation || (query.error ? messageOf(query.error) : null)} retry={() => { void query.refetch(); }} />
    {query.isLoading ? <Loading /> : !validation ? <>
      <AttendanceExport sheet={sheet} outlet={outlet} disabled={Boolean(query.error)} />
      <Section><Label muted>{tab === "leave" ? "Approved days from requests starting in the selected period. The web currently displays a dash here; this report uses the actual records." : tab === "payroll" ? "Like the web, hours include open punches up to the last refresh. Advances include all non-rejected advances. Raw punch export separately shows only completed hours." : "Matches web: days with no punch count absent; lateness is more than 15 minutes after the assigned shift start. Working days here are elapsed calendar days, not policy-adjusted days."}</Label></Section>
      {sheet.rows.length ? sheet.rows.map((row, i) => <DeskCard key={i} title={text(row[0])} hint={text(row[2])}>
        <InfoRows rows={sheet.columns.map((column, j) => ({ label: column, value: text(row[j]) }))} />
      </DeskCard>) : <Empty />}
    </> : null}
  </Screen>;
}
