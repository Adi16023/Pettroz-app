import React, { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { api, messageOf, scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { dateLabel, money, today, validDate } from "../../core/format";
import { Button, Detail, Empty, ErrorNotice, Field, Label, Loading, RecordCard, Row, Screen, Section, Stat, Tabs } from "../../ui";
import { confirmAction, field, object, options, records, ResourceDesk, text, titleCase, type FormField, type RecordData } from "./shared";
import { StaffScreen } from "./people";
import { localDateTime, punchTime, workedHours, leaveBody, payrollBody, isReadOnly } from "./model";
import { AttendanceExport, PayslipExport, StaffAttachments } from "./files";
import { attendanceSheet } from "./file-model";
import { AttendancePolicies } from "./policies";
import { AttendanceRegister, AttendanceReportSuite, LeaveBalances } from "./attendance-reports";
import { WeeklyRoster } from "./roster";

type SubProps = { onFormOpenChange?: (open: boolean) => void };
const dayOf = (value: unknown) => {
  const d = new Date(text(value));
  if (!Number.isFinite(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
};
const crewOnly = (row: RecordData) => row.role === "staff" || row.role === "manager";

export function AttendanceScreen() {
  const [tab, setTab] = useState("overview");
  const [formOpen, setFormOpen] = useState(false);
  const role = useSession(s => s.user?.role);
  const props = { onFormOpenChange: setFormOpen };
  const tabs = [
    { value: "overview", label: "Overview" }, { value: "records", label: "Attendance" }, { value: "employees", label: "Employees" },
    { value: "register", label: "Register" }, { value: "shifts", label: "Shifts" }, { value: "roster", label: "Weekly roster" },
    { value: "leave", label: "Leave" }, { value: "balances", label: "Leave balances" }, { value: "payroll", label: "Payroll" },
    { value: "queries", label: "Queries" }, { value: "reports", label: "Reports" },
    ...(["owner", "manager", "attendance", "super_admin"].includes(role ?? "") ? [{ value: "settings", label: "Settings" }] : []),
  ];
  return <View style={{ flex: 1 }}>
    <View><Tabs value={tab} options={tabs} onChange={next => {
      if (next === tab) return;
      if (formOpen) confirmAction("Leave this section?", "Unsaved form changes will be discarded.", () => { setFormOpen(false); setTab(next); });
      else setTab(next);
    }} /></View>
    <View key={tab} style={{ flex: 1 }}>
      {tab === "overview" ? <AttendanceOverview /> : tab === "records" ? <AttendanceRecords {...props} /> : tab === "employees" ? <AttendanceEmployees {...props} />
        : tab === "register" ? <AttendanceRegister /> : tab === "roster" ? <WeeklyRoster {...props} />
        : tab === "shifts" ? <AttendanceShifts /> : tab === "leave" ? <LeaveScreen {...props} /> : tab === "balances" ? <LeaveBalances /> : tab === "payroll" ? <PayrollScreen {...props} />
          : tab === "queries" ? <QueryScreen {...props} /> : tab === "settings" ? <AttendancePolicies {...props} /> : <AttendanceReports />}
    </View>
  </View>;
}

function AttendanceOverview() {
  const outletId = useSession(s => s.outletId);
  const punches = useResource<RecordData[]>(scoped("/api/attendance", outletId));
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const crew = (people.data ?? []).filter(p => crewOnly(p) && p.active !== false);
  const rows = (punches.data ?? []).filter(p => dayOf(p.checkIn) === today());
  const present = new Set(rows.map(r => r.partyId));
  const error = punches.error || people.error;
  const reload = () => { void punches.refetch(); void people.refetch(); };
  return <Screen title="Attendance overview" subtitle={dateLabel(today())} onRefresh={reload} refreshing={punches.isRefetching || people.isRefetching}>
    <ErrorNotice message={error ? messageOf(error) : null} retry={reload} />
    {punches.isLoading || people.isLoading ? <Loading /> : <>
      <Row><Stat label="Employees" value={String(crew.length)} /><Stat label="Present" value={String(present.size)} /><Stat label="Not punched" value={String(crew.filter(p => !present.has(p.id)).length)} /></Row>
      <Section title="Today's workforce">
        {crew.map(p => {
          const punch = rows.find(r => r.partyId === p.id);
          return <RecordCard key={p.id} title={text(p.name)} subtitle={text(p.designation || p.staffType || p.role)}
            badge={!punch ? "Not punched" : punch.checkOut ? "Checked out" : "On duty"}>
            {punch ? <Label muted>{new Date(text(punch.checkIn)).toLocaleTimeString()} → {punch.checkOut ? new Date(text(punch.checkOut)).toLocaleTimeString() : "—"}</Label> : null}
          </RecordCard>;
        })}
        {!crew.length ? <Empty text="No employees at this outlet." /> : null}
      </Section>
    </>}
  </Screen>;
}

function AttendanceRecords(props: SubProps) {
  const { user, outletId } = useSession();
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const [day, setDay] = useState("");
  const mayWrite = user?.role === "owner" || user?.role === "manager";
  return <View style={{ flex: 1 }}>
    <Section><Field label="Filter check-in date (YYYY-MM-DD, blank = all)" value={day} onChangeText={setDay} /></Section>
    <ResourceDesk {...props} config={{
      title: "Attendance records", subtitle: "Manual desk punches only. No GPS, camera or device claims are made.", path: scoped("/api/attendance", outletId),
      filter: row => !day || dayOf(row.checkIn) === day,
      fields: [
        field("partyId", "Employee", { required: true, options: [{ value: "", label: "Choose employee" }, ...(people.data ?? []).filter(p => crewOnly(p) && p.active !== false).map(p => ({ value: p.id!, label: text(p.name) }))] }),
        field("at", "Check-in date and time", { required: true, kind: "datetime" }),
      ],
      editFields: [field("checkIn", "Check-in date and time", { required: true, kind: "datetime" }), field("checkOut", "Check-out date and time (blank = open)", { kind: "datetime" })],
      defaults: { partyId: "", at: localDateTime() },
      rowTitle: row => text(row.partyName),
      rowSubtitle: row => `${new Date(text(row.checkIn)).toLocaleString()} → ${row.checkOut ? new Date(text(row.checkOut)).toLocaleString() : "On duty"}`,
      badge: row => row.manualBy ? "Manual" : text(row.device || "Recorded"),
      canCreate: mayWrite, canEdit: mayWrite, canDelete: mayWrite,
      prepare: row => ({ ...row, checkIn: localDateTime(row.checkIn), checkOut: row.checkOut ? localDateTime(row.checkOut) : "" }),
      detail: row => ({ Employee: row.partyName, "Check in": new Date(text(row.checkIn)).toLocaleString(), "Check out": row.checkOut ? new Date(text(row.checkOut)).toLocaleString() : "On duty",
        "Completed hours": workedHours(row).toFixed(2), Device: row.device, "Manual entry": Boolean(row.manualBy), "GPS recorded": row.gpsOk, "Inside geofence": row.geofenceOk, "Spoof flag": row.spoof }),
      extra: row => mayWrite && !row.checkOut ? <CheckOutAction punch={row} /> : null,
      save: async (draft, original, write) => {
        if (original) {
          const checkIn = punchTime(draft.checkIn);
          const checkOut = draft.checkOut ? punchTime(draft.checkOut) : null;
          if (checkOut && checkOut <= checkIn) throw new Error("Check out must be after check in.");
          await write.save(`/api/attendance/${original.id}`, { edit: true, checkIn, checkOut }, "PATCH");
          return { ...original, checkIn, checkOut };
        }
        const at = punchTime(draft.at);
        const existing = await api<RecordData[]>(scoped(`/api/attendance?partyId=${encodeURIComponent(text(draft.partyId))}`, outletId));
        const current = existing.find(row => dayOf(row.checkIn) === dayOf(at));
        return current ? write.save(`/api/attendance/${current.id}`, { checkIn: true, at }, "PATCH")
          : write.save("/api/attendance", { outletId, partyId: draft.partyId, manual: true, at });
      },
      remove: (row, write) => write.save(`/api/attendance/${row.id}`, undefined, "DELETE"),
    }} loadError={people.error ? messageOf(people.error) : null} />
  </View>;
}

function CheckOutAction({ punch }: { punch: RecordData }) {
  const write = useWrite();
  const [error, setError] = useState<string | null>(null);
  return <Section>
    <ErrorNotice message={error || write.error} />
    <Button title="Check out now" busy={write.busy} onPress={() => confirmAction("Check out employee?", "Record the current time as check-out.", () => {
      void (async () => {
        try {
          const at = new Date().toISOString();
          if (Date.parse(at) <= Date.parse(text(punch.checkIn))) throw new Error("Check out must be after check in.");
          await write.save(`/api/attendance/${punch.id}`, { checkOut: true, at }, "PATCH");
          setError(null);
        } catch (e) { setError(messageOf(e)); }
      })();
    }, false)} />
  </Section>;
}

function AttendanceEmployees(props: SubProps) {
  const role = useSession(s => s.user?.role);
  if (role === "owner" || role === "manager" || role === "super_admin") return <StaffScreen {...props} />;
  return <EmployeeProfiles {...props} />;
}

function EmployeeProfiles(props: SubProps) {
  const { user, outletId } = useSession();
  const canEdit = user?.role === "attendance";
  const profileFields = [
    field("gender", "Gender", { options: options(["", "Male", "Female", "Other"]) }), field("dob", "Date of birth", { kind: "date" }),
    field("department", "Department"), field("employmentType", "Employment type", { options: options(["Full Time", "Part Time", "Contract"]) }),
    field("reportingManager", "Reporting manager"), field("shift", "Preferred shift"),
  ];
  return <ResourceDesk {...props} config={{
    title: "Employees", path: scoped("/api/parties", outletId), filter: crewOnly, fields: profileFields,
    rowSubtitle: row => `${text(row.designation || row.staffType || row.role)} · ${text(row.phone)}`,
    badge: row => row.active === false ? "Inactive" : "Active", canEdit,
    prepare: row => ({ ...row, ...object(row.profile) }),
    detail: row => ({ Name: row.name, Role: row.role, Designation: row.designation, Phone: row.phone, Email: row.email, Address: row.address, "Employee ID": row.employeeCode, ...object(row.profile) }),
    extra: row => <StaffAttachments person={row} />,
    save: (draft, original, write) => write.save(`/api/parties/${original!.id}`, {
      profile: { ...object(original?.profile), ...Object.fromEntries(profileFields.map(f => [f.key, draft[f.key]])) },
    }, "PATCH"),
  }} />;
}

function AttendanceShifts() {
  const { user, outletId } = useSession();
  const query = useResource<RecordData[]>(scoped("/api/shifts", outletId));
  return <Screen title="Shifts & rosters" onRefresh={() => { void query.refetch(); }} refreshing={query.isRefetching}
    action={["owner", "manager"].includes(user?.role ?? "") ? <Button title="Manage shifts" onPress={() => router.push({ pathname: "/module/[module]", params: { module: "shifts" } })} /> : undefined}>
    <ErrorNotice message={query.error ? messageOf(query.error) : null} retry={() => { void query.refetch(); }} />
    {query.isLoading ? <Loading /> : query.data?.length ? query.data.map(shift => <RecordCard key={shift.id} title={text(shift.label)}
      subtitle={`${new Date(text(shift.startsAt)).toLocaleString()} → ${new Date(text(shift.endsAt)).toLocaleString()}`} badge={text(shift.status)}>
      <Detail data={{ "Expected cash": money(Number(shift.expectedCash)), "Declared cash": shift.declaredCash == null ? "Not declared" : money(Number(shift.declaredCash)) }} />
    </RecordCard>) : <Empty />}
  </Screen>;
}

function LeaveScreen(props: SubProps) {
  const { user, outletId } = useSession();
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const dealer = ["owner", "manager", "super_admin"].includes(user?.role ?? "");
  const eligible = (people.data ?? []).filter(p => crewOnly(p) && (dealer || p.id === user?.id));
  return <ResourceDesk {...props} loadError={people.error ? messageOf(people.error) : null} config={{
    title: "Leave requests", path: scoped("/api/documents?kind=adjustment&category=leave", outletId),
    fields: [
      field("partyId", "Employee", { required: true, options: [{ value: "", label: "Choose employee" }, ...eligible.map(p => ({ value: p.id!, label: text(p.name) }))] }),
      field("reference", "Leave type", { options: options(["Casual Leave", "Sick Leave", "Annual Leave", "Maternity Leave", "Paternity Leave", "Compensatory Off", "Unpaid Leave"]) }),
      field("docDate", "Start date", { kind: "date", required: true }), field("dueDate", "End date", { kind: "date", required: true }),
      field("note", "Reason", { kind: "multiline", required: true }),
    ],
    defaults: { reference: "Casual Leave", docDate: today(), dueDate: today(), partyId: dealer ? "" : user?.id, note: "" },
    rowTitle: row => `${text(row.partyName)} · ${text(row.reference)}`, rowSubtitle: row => `${dateLabel(text(row.docDate))} – ${dateLabel(text(row.dueDate))} · ${text(row.amount)} days`,
    badge: row => text(row.status), canCreate: !isReadOnly(user?.role) && eligible.length > 0,
    detail: row => ({ Employee: row.partyName, Type: row.reference, Start: dateLabel(text(row.docDate)), End: dateLabel(text(row.dueDate)), Days: row.amount, Reason: row.note, Status: row.status }),
    extra: row => dealer && row.status === "pending" ? <LeaveDecision row={row} /> : null,
    save: (draft, _original, write) => {
      return write.save("/api/documents", leaveBody(draft, outletId));
    },
  }} />;
}

function LeaveDecision({ row }: { row: RecordData }) {
  const write = useWrite();
  return <Section title="Decision"><ErrorNotice message={write.error} />
    <Row>{["approved", "rejected"].map(status => <Button key={status} title={status === "approved" ? "Approve" : "Reject"}
      busy={write.busy} variant={status === "approved" ? "primary" : "danger"} onPress={() => confirmAction(`${titleCase(status)} leave?`, "The decision will be recorded.", () => {
        void write.save(`/api/documents/${row.id}`, { status }, "PATCH").catch(() => { /* useWrite renders the failure above. */ });
      }, status === "rejected")} />)}</Row>
  </Section>;
}

function QueryScreen(props: SubProps) {
  const { user, outletId } = useSession();
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const dealer = ["owner", "manager", "super_admin"].includes(user?.role ?? "");
  const eligible = (people.data ?? []).filter(p => crewOnly(p) && p.active !== false && (dealer || p.id === user?.id));
  return <ResourceDesk {...props} loadError={people.error ? messageOf(people.error) : null} config={{
    title: "Attendance queries", path: scoped("/api/queries", outletId),
    fields: [
      field("userId", "Employee", { required: true, options: [{ value: "", label: "Choose employee" }, ...eligible.map(p => ({ value: p.id!, label: text(p.name) }))] }),
      field("category", "Category", { options: options(["Missing check-in", "Missing check-out", "Wrong timing", "Late mark", "Leave", "Shift", "Payroll", "Other"]) }),
      field("detail", "Query", { required: true, kind: "multiline" }),
    ],
    editFields: [field("status", "Resolution", { options: options(["addressed", "clarified"]) }), field("reply", "Reply", { required: true, kind: "multiline" })],
    defaults: { category: "Missing check-in", userId: dealer ? "" : user?.id, detail: "" },
    rowTitle: row => `${text(row.staffName)} · ${text(row.category)}`, rowSubtitle: row => text(row.detail),
    badge: row => text(row.status), canCreate: !isReadOnly(user?.role) && eligible.length > 0, canEdit: row => dealer && row.status === "open",
    prepare: row => ({ ...row, status: "addressed" }),
    detail: row => ({ Employee: row.staffName, Category: row.category, Query: row.detail, Status: row.status, Reply: row.reply, "Raised by": row.createdByName, Created: dateLabel(text(row.createdAt)) }),
    save: (draft, original, write) => original ? write.save(`/api/queries/${original.id}`, { status: draft.status, reply: draft.reply }, "PATCH")
      : write.save("/api/queries", { outletId, userId: draft.userId, category: draft.category, detail: draft.detail }),
  }} />;
}

function PayrollScreen(props: SubProps) {
  const { user, outletId } = useSession();
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const canWrite = ["owner", "manager", "super_admin"].includes(user?.role ?? "");
  const baseFields: FormField[] = [
    field("partyId", "Employee", { required: true, options: [{ value: "", label: "Choose employee" }, ...(people.data ?? []).filter(crewOnly).map(p => ({ value: p.id!, label: text(p.name) }))] }),
    field("month", "Pay month (YYYY-MM)", { required: true }), field("days", "Payable days", { kind: "number", required: true }),
    ...["basic", "allowances", "ot", "deductions", "advance"].map(key => field(key, key === "ot" ? "Overtime pay" : titleCase(key), { kind: "number", required: true })),
  ];
  return <ResourceDesk {...props} loadError={people.error ? messageOf(people.error) : null} config={{
    title: "Payroll", path: scoped("/api/documents?kind=salary", outletId), fields: baseFields,
    editFields: baseFields.filter(f => f.key !== "partyId"),
    defaults: { month: today().slice(0, 7), days: 0, basic: 0, allowances: 0, ot: 0, deductions: 0, advance: 0, partyId: "" },
    rowTitle: row => `${text(row.partyName)} · ${text(row.note)}`, rowSubtitle: row => `${text(row.docNo)} · ${money(Number(row.net))}`,
    badge: row => text(row.status), canCreate: canWrite, canEdit: row => canWrite && row.status !== "sent", canDelete: canWrite,
    prepare: row => {
      const lines = records(row.lines);
      return { ...row, month: row.note, days: lines.find(line => line.description === "basic")?.qty ?? 0,
        ...Object.fromEntries(["basic", "allowances", "ot", "deductions", "advance"].map(key => [key, lines.find(l => l.description === key)?.amount ?? 0])) };
    },
    detail: row => ({ Employee: row.partyName, Month: row.note, "Document number": row.docNo, Date: dateLabel(text(row.docDate)), "Net pay": money(Number(row.net)), Status: row.status,
      "Pay components": records(row.lines).map(line => ({ Component: titleCase(text(line.description)), Amount: money(Number(line.amount)), ...(line.description === "basic" ? { Days: line.qty } : {}) })) }),
    extra: row => <><PayslipExport row={row} person={people.data?.find(p => p.id === row.partyId) ?? { name: row.partyName }} />
      {canWrite && row.status !== "sent" ? <PayrollProcess row={row} /> : null}</>,
    save: (draft, original, write) => {
      return write.save(original ? `/api/documents/${original.id}` : "/api/documents", payrollBody(draft, outletId, Boolean(original)), original ? "PATCH" : "POST");
    },
    remove: (row, write) => write.save(`/api/documents/${row.id}`, { reason: "Deleted from payroll." }, "DELETE"),
  }} />;
}

function PayrollProcess({ row }: { row: RecordData }) {
  const outletId = useSession(s => s.outletId);
  const write = useWrite();
  return <Section><Label muted>Processing marks this payroll as sent; it does not initiate a bank transfer.</Label><ErrorNotice message={write.error} />
    <Button title="Process payroll" busy={write.busy} onPress={() => confirmAction("Mark payroll sent?", "This records the payroll as sent.", () => {
      void write.save("/api/payroll/process", { outletId, ids: [row.id] }).catch(() => { /* useWrite renders the failure above. */ });
    }, false)} />
  </Section>;
}

function AttendanceReport() {
  const { outletId, outlets } = useSession();
  const query = useResource<RecordData[]>(scoped("/api/attendance", outletId));
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const shifts = useResource<RecordData[]>(scoped("/api/shifts", outletId));
  const [from, setFrom] = useState(() => `${today().slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  let dateError: string | null = null;
  try { validDate(from); validDate(to); if (from > to) throw new Error("End date must be on or after start date."); } catch (e) { dateError = messageOf(e); }
  const rows = (query.data ?? []).filter(row => dayOf(row.checkIn) >= from && dayOf(row.checkIn) <= to);
  const outlet = outlets.find(o => o.id === outletId)?.name ?? "";
  const sheet = attendanceSheet(rows, people.data ?? [], shifts.data ?? [], outlet, `${from} – ${to}`);
  const error = query.error || people.error || shifts.error;
  return <Screen title="Attendance report" onRefresh={() => { void query.refetch(); void people.refetch(); void shifts.refetch(); }} refreshing={query.isRefetching}>
    <Section><Field label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} /><Field label="To (YYYY-MM-DD)" value={to} onChangeText={setTo} /></Section>
    <ErrorNotice message={dateError || (error ? messageOf(error) : null)} />
    {query.isLoading || people.isLoading || shifts.isLoading ? <Loading /> : !dateError ? <>
      <AttendanceExport sheet={sheet} outlet={outlet} disabled={Boolean(error)} />
      <Row><Stat label="Punches" value={String(rows.length)} /><Stat label="Completed hours" value={rows.reduce((sum, r) => sum + workedHours(r), 0).toFixed(2)} /></Row>
      {(people.data ?? []).filter(crewOnly).map(person => {
        const entries = rows.filter(r => r.partyId === person.id);
        const days = new Set(entries.map(r => dayOf(r.checkIn)));
        return <RecordCard key={person.id} title={text(person.name)} subtitle={`${days.size} present days · ${entries.reduce((sum, r) => sum + workedHours(r), 0).toFixed(2)} completed hours`}
          badge={`${entries.filter(r => !r.checkOut).length} open punches`} />;
      })}
      <Section><Label muted>Open punches are excluded from completed hours. No assumed absence, overtime or lateness is fabricated.</Label></Section>
      <Section title="Attendance export rows">
        {sheet.rows.map((row, i) => <RecordCard key={rows[i]?.id ?? i} title={text(row[0])} subtitle={`${text(row[4])} → ${text(row[5])}`} badge={text(row[7])}>
          <Detail data={Object.fromEntries(sheet.columns.map((column, j) => [column, row[j]]))} />
        </RecordCard>)}
      </Section>
    </> : null}
  </Screen>;
}

function AttendanceReports() {
  const [tab, setTab] = useState("workforce");
  return <View style={{ flex: 1 }}><Tabs value={tab} options={[{ value: "workforce", label: "Workforce reports" }, { value: "punches", label: "Raw punch export" }]} onChange={setTab} />
    {tab === "workforce" ? <AttendanceReportSuite /> : <AttendanceReport />}
  </View>;
}
