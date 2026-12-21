import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { api, messageOf, scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { dateLabel, money, today, validDate } from "../../core/format";
import { Button, DateField, DeskCard, DeskRow, Detail, Empty, ErrorNotice, FilterChips, InfoRows, KpiCard, KpiGrid, Label, Loading, Row, Screen, Section, Stat } from "../../ui";
import { HrmsCta, HrmsPageHeader, HrmsSoftCard, HrmsSummaryCard } from "../../ui/hrms-chrome";
import { confirmAction, field, object, options, records, ResourceDesk, text, titleCase, useNestedDismiss, type FormField, type RecordData } from "./shared";
import { StaffScreen } from "./people";
import { localDateTime, punchTime, workedHours, leaveBody, payrollBody, isReadOnly } from "./model";
import { AttendanceExport, PayslipExport, StaffAttachments } from "./files";
import { attendanceSheet } from "./file-model";
import { AttendancePolicies } from "./policies";
import { AttendanceRegister, AttendanceReportSuite, LeaveBalances } from "./attendance-reports";
import { WeeklyRoster } from "./roster";
import { useAttendanceNav, type AttendanceSection } from "./attendance-nav";
import { AttendanceDesk } from "./attendance-desk";
import { LeaveHub } from "./leave-hub";
import { EmployeesHub } from "./employees-hub";
import { PayrollHub } from "./payroll-hub";
import { RegisterHub } from "./register-hub";
import { ReportsHub } from "./reports-hub";
import { SettingsHub } from "./settings-hub";
import { AttendanceHome } from "./attendance-home";
import { HrmsWorkspace, useHrmsMode } from "./hrms-mode";
import { isTenantManager, isTenantRole } from "../../core/roles";

type SubProps = { onFormOpenChange?: (open: boolean) => void };
const dayOf = (value: unknown) => {
  const d = new Date(text(value));
  if (!Number.isFinite(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
};
const crewOnly = (row: RecordData) => row.role === "staff" || row.role === "manager";

export function AttendanceScreen({ initialSection }: { initialSection?: AttendanceSection } = {}) {
  const role = useSession(s => s.user?.role);
  const navSection = useAttendanceNav(s => s.section);
  const atHome = useAttendanceNav(s => s.home);
  const showHome = useAttendanceNav(s => s.showHome);
  const openNav = useAttendanceNav(s => s.open);
  const [tab, setTab] = useState<AttendanceSection>(initialSection ?? navSection);
  const [, setFormOpen] = useState(false);
  const props = { onFormOpenChange: setFormOpen };
  const dealerWorkspace = !isTenantRole(role);
  const [seenNav, setSeenNav] = useState(navSection);
  if (navSection && navSection !== seenNav) {
    setSeenNav(navSection);
    if (navSection !== tab) setTab(navSection);
  }
  const [seenInitial, setSeenInitial] = useState<AttendanceSection | undefined>(undefined);
  if (initialSection && initialSection !== seenInitial) {
    setSeenInitial(initialSection);
    setTab(initialSection);
  }
  useEffect(() => {
    if (initialSection) openNav(initialSection);
  }, [initialSection, openNav]);
  useFocusEffect(useCallback(() => {
    if (dealerWorkspace && !initialSection) showHome();
    return () => {
      if (dealerWorkspace && !initialSection) showHome();
    };
  }, [dealerWorkspace, initialSection, showHome]));
  useNestedDismiss(dealerWorkspace && !atHome, () => showHome());

  const content = tab === "overview" ? <AttendanceOverview /> : tab === "records" ? <AttendanceRecords {...props} />
    : tab === "employees" ? <AttendanceEmployees {...props} />
      : tab === "register" ? <AttendanceRegisterShell /> : tab === "roster" ? <WeeklyRosterShell {...props} />
        : tab === "shifts" ? <AttendanceShifts /> : tab === "leave" ? <LeaveScreen {...props} /> : tab === "balances" ? <LeaveBalancesShell />
          : tab === "payroll" ? <PayrollScreen {...props} />
            : tab === "queries" ? <QueryScreen {...props} />
              : tab === "settings" ? <AttendancePoliciesShell {...props} /> : <AttendanceReportsShell />;

  if (dealerWorkspace && atHome && !initialSection) {
    return <HrmsWorkspace><AttendanceHome /></HrmsWorkspace>;
  }

  const hub = tab === "records" ? <AttendanceDesk onFormOpenChange={setFormOpen} />
    : tab === "employees" ? <EmployeesHub />
      : tab === "register" ? <RegisterHub />
        : tab === "payroll" ? <PayrollHub onFormOpenChange={setFormOpen} />
          : tab === "reports" ? <ReportsHub />
            : tab === "settings" ? <SettingsHub />
              : tab === "balances" || tab === "leave" ? <LeaveHub />
                : tab === "roster" ? <WeeklyRosterShell {...props} />
                  : tab === "shifts" ? <AttendanceShifts />
                    : tab === "queries" ? <QueryScreen {...props} />
                      : tab === "overview" ? <AttendanceHome />
                        : content;
  return <HrmsWorkspace><View key={tab} style={{ flex: 1 }}>{hub}</View></HrmsWorkspace>;
}

export function AttendanceLeaveScreen() {
  return <HrmsWorkspace><LeaveHub /></HrmsWorkspace>;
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
      <KpiGrid>
        <KpiCard featured label="Employees" value={String(crew.length)} icon="users" />
        <KpiCard label="Present" value={String(present.size)} icon="user-check" wash="cash" />
        <KpiCard label="Not punched" value={String(crew.filter(p => !present.has(p.id)).length)} icon="warning-outline" wash="alert" />
      </KpiGrid>
      <DeskCard title="Today's workforce">
        {crew.map(p => {
          const punch = rows.find(r => r.partyId === p.id);
          return <DeskRow key={p.id} title={text(p.name)} subtitle={text(p.designation || p.staffType || p.role)}
            meta={punch ? `${new Date(text(punch.checkIn)).toLocaleTimeString()} → ${punch.checkOut ? new Date(text(punch.checkOut)).toLocaleTimeString() : "On duty"}` : undefined}
            badge={!punch ? "Not punched" : punch.checkOut ? "Checked out" : "On duty"} />;
        })}
        {!crew.length ? <Empty text="No employees at this outlet." /> : null}
      </DeskCard>
    </>}
  </Screen>;
}

function AttendanceRecords(props: SubProps) {
  const { user, outletId } = useSession();
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const punches = useResource<RecordData[]>(scoped("/api/attendance", outletId));
  const [day, setDay] = useState("");
  const mayWrite = user?.role === "owner" || user?.role === "manager" || isTenantManager(user?.role);
  const hrmsMode = useHrmsMode();
  const todayRows = (punches.data ?? []).filter(row => dayOf(row.checkIn) === today());
  const onDuty = todayRows.filter(row => !row.checkOut).length;
  return <View style={{ flex: 1 }}>
    {!hrmsMode ? <Section>
      <DateField label="Filter check-in date" value={day} onChange={setDay} allowEmpty />
      {day ? <Button title="Show all dates" variant="secondary" onPress={() => setDay("")} /> : <Label muted>Showing every recorded date until you pick one.</Label>}
    </Section> : null}
    <ResourceDesk {...props} lead={hrmsMode ? <>
      <HrmsSummaryCard
        eyebrow="Today's Attendance"
        title={onDuty ? `${onDuty} on duty right now` : todayRows.length ? "Everyone checked out" : "No punches yet"}
        meta={`${todayRows.length} recorded · ${dateLabel(today())}`}
      />
      <HrmsSoftCard>
        <DateField label="Filter by date" value={day} onChange={setDay} allowEmpty />
      </HrmsSoftCard>
    </> : undefined} config={{
      title: hrmsMode ? "Attendance" : "Attendance records",
      subtitle: hrmsMode ? "Desk punches for your workforce" : "Manual desk punches only. No GPS, camera or device claims are made.",
      path: scoped("/api/attendance", outletId),
      filter: row => !day || dayOf(row.checkIn) === day,
      fields: [
        field("partyId", "Employee", { required: true, options: [{ value: "", label: "Choose employee" }, ...(people.data ?? []).filter(p => crewOnly(p) && p.active !== false).map(p => ({ value: p.id!, label: text(p.name) }))] }),
        field("at", "Check-in date and time", { required: true, kind: "datetime" }),
      ],
      editFields: [field("checkIn", "Check-in date and time", { required: true, kind: "datetime" }), field("checkOut", "Check-out date and time (blank = open)", { kind: "datetime" })],
      defaults: { partyId: "", at: localDateTime() },
      rowTitle: row => text(row.partyName),
      rowSubtitle: row => `${new Date(text(row.checkIn)).toLocaleString()} → ${row.checkOut ? new Date(text(row.checkOut)).toLocaleString() : "On duty"}`,
      badge: row => !row.checkOut ? "On duty" : row.manualBy ? "Manual" : text(row.device || "Recorded"),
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
  const hrmsMode = useHrmsMode();
  const [error, setError] = useState<string | null>(null);
  const checkout = () => confirmAction("Check out employee?", "Record the current time as check-out.", () => {
    void (async () => {
      try {
        const at = new Date().toISOString();
        if (Date.parse(at) <= Date.parse(text(punch.checkIn))) throw new Error("Check out must be after check in.");
        await write.save(`/api/attendance/${punch.id}`, { checkOut: true, at }, "PATCH");
        setError(null);
      } catch (e) { setError(messageOf(e)); }
    })();
  }, false);
  if (hrmsMode) {
    return <HrmsSoftCard>
      <ErrorNotice message={error || write.error} />
      <HrmsCta title="Check out now" busy={write.busy} onPress={checkout} />
    </HrmsSoftCard>;
  }
  return <Section>
    <ErrorNotice message={error || write.error} />
    <Button title="Check out now" busy={write.busy} onPress={checkout} />
  </Section>;
}

function AttendanceEmployees(props: SubProps) {
  const role = useSession(s => s.user?.role);
  if (role === "owner" || role === "manager" || role === "super_admin") return <StaffScreen {...props} />;
  return <EmployeeProfiles {...props} />;
}

function EmployeeProfiles(props: SubProps) {
  const { user, outletId } = useSession();
  const canEdit = user?.role === "admin";
  const profileFields = [
    field("gender", "Gender", { options: options(["", "Male", "Female", "Other"]) }), field("dob", "Date of birth", { kind: "date" }),
    field("department", "Department"), field("employmentType", "Employment type", { options: options(["Full Time", "Part Time", "Contract"]) }),
    field("reportingManager", "Reporting manager"), field("shift", "Preferred shift"),
  ];
  return <ResourceDesk {...props} config={{
    title: "Employees", subtitle: "Workforce directory and profiles", path: scoped("/api/parties", outletId), filter: crewOnly, fields: profileFields,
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

function AttendanceRegisterShell() {
  return <View style={{ flex: 1 }}><AttendanceRegister /></View>;
}

function WeeklyRosterShell(props: SubProps) {
  return <View style={{ flex: 1 }}><WeeklyRoster {...props} /></View>;
}

function LeaveBalancesShell() {
  return <View style={{ flex: 1 }}><LeaveBalances /></View>;
}

function AttendancePoliciesShell(props: SubProps) {
  return <View style={{ flex: 1 }}><AttendancePolicies {...props} /></View>;
}

function AttendanceReportsShell() {
  return <View style={{ flex: 1 }}><AttendanceReports /></View>;
}

function AttendanceShifts() {
  const { user, outletId } = useSession();
  const query = useResource<RecordData[]>(scoped("/api/shifts", outletId));
  const hrmsMode = useHrmsMode();
  if (hrmsMode) {
    return <Screen title="" showHeading={false} onRefresh={() => { void query.refetch(); }} refreshing={query.isRefetching}>
      <HrmsPageHeader title="Shifts" subtitle="Shift templates and assignments" />
      <ErrorNotice message={query.error ? messageOf(query.error) : null} retry={() => { void query.refetch(); }} />
      {query.isLoading ? <Loading /> : query.data?.length ? <View style={{ gap: 10 }}>
        {query.data.map(shift => <HrmsSoftCard key={shift.id}>
          <Label>{text(shift.label)}</Label>
          <Label muted>{`${new Date(text(shift.startsAt)).toLocaleString()} → ${new Date(text(shift.endsAt)).toLocaleString()}`}</Label>
          <Detail data={{ Status: shift.status, "Expected cash": money(Number(shift.expectedCash)), "Declared cash": shift.declaredCash == null ? "Not declared" : money(Number(shift.declaredCash)) }} />
        </HrmsSoftCard>)}
      </View> : <Empty />}
    </Screen>;
  }
  return <Screen title="Shifts & rosters" onRefresh={() => { void query.refetch(); }} refreshing={query.isRefetching}
    action={["owner", "manager"].includes(user?.role ?? "") ? <Button title="Manage shifts" onPress={() => router.push({ pathname: "/module/[module]", params: { module: "shifts" } })} /> : undefined}>
    <ErrorNotice message={query.error ? messageOf(query.error) : null} retry={() => { void query.refetch(); }} />
    {query.isLoading ? <Loading /> : query.data?.length ? query.data.map(shift => <DeskRow key={shift.id} title={text(shift.label)}
      subtitle={`${new Date(text(shift.startsAt)).toLocaleString()} → ${new Date(text(shift.endsAt)).toLocaleString()}`} badge={text(shift.status)}
      amount={money(Number(shift.expectedCash))} meta={shift.declaredCash == null ? "Not declared" : `Declared ${money(Number(shift.declaredCash))}`} />) : <Empty />}
  </Screen>;
}

export function LeaveScreen(props: SubProps = {}) {
  const { user, outletId } = useSession();
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const dealer = useResource<RecordData>(outletId ? scoped("/api/dealer", outletId) : "/api/dealer");
  const desk = ["owner", "manager", "super_admin", "admin", "hr"].includes(user?.role ?? "");
  const eligible = (people.data ?? []).filter(p => crewOnly(p) && (desk || p.id === user?.id));
  const hrmsMode = useHrmsMode();
  const leaveEntitlement = text(object(object(object(object(dealer.data?.prefs).attendance).leave).fields)["Annual entitlement (days)"]) || "12";
  return <ResourceDesk {...props} lead={hrmsMode ? <HrmsSummaryCard
    eyebrow="Leave Balance"
    title={`${leaveEntitlement} Days Remaining`}
    meta="Annual entitlement from your attendance settings"
  /> : undefined} loadError={people.error ? messageOf(people.error) : null} config={{
    title: hrmsMode ? "Leave" : "Leave requests",
    subtitle: hrmsMode ? "Requests, approvals and history" : undefined,
    path: scoped("/api/documents?kind=adjustment&category=leave", outletId),
    fields: [
      field("partyId", "Employee", { required: true, options: [{ value: "", label: "Choose employee" }, ...eligible.map(p => ({ value: p.id!, label: text(p.name) }))] }),
      field("reference", "Leave type", { options: options(["Casual Leave", "Sick Leave", "Annual Leave", "Maternity Leave", "Paternity Leave", "Compensatory Off", "Unpaid Leave"]) }),
      field("docDate", "Start date", { kind: "date", required: true }), field("dueDate", "End date", { kind: "date", required: true }),
      field("note", "Reason", { kind: "multiline", required: true }),
    ],
    defaults: { reference: "Casual Leave", docDate: today(), dueDate: today(), partyId: desk ? "" : user?.id, note: "" },
    rowTitle: row => `${text(row.partyName)} · ${text(row.reference)}`, rowSubtitle: row => `${dateLabel(text(row.docDate))} – ${dateLabel(text(row.dueDate))} · ${text(row.amount)} days`,
    badge: row => text(row.status), canCreate: !isReadOnly(user?.role) && eligible.length > 0,
    detail: row => ({ Employee: row.partyName, Type: row.reference, Start: dateLabel(text(row.docDate)), End: dateLabel(text(row.dueDate)), Days: row.amount, Reason: row.note, Status: row.status }),
    extra: row => desk && row.status === "pending" ? <LeaveDecision row={row} /> : null,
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
  const dealer = ["owner", "manager", "super_admin", "admin", "hr"].includes(user?.role ?? "");
  const eligible = (people.data ?? []).filter(p => crewOnly(p) && p.active !== false && (dealer || p.id === user?.id));
  const intent = useAttendanceNav(s => s.intent);
  const clearIntent = useAttendanceNav(s => s.clearIntent);
  const startCreating = intent === "create-query";
  return <ResourceDesk
    {...props}
    startCreating={startCreating}
    onStartCreatingConsumed={clearIntent}
    loadError={people.error ? messageOf(people.error) : null}
    config={{
      title: "Queries", subtitle: "Staff attendance queries", path: scoped("/api/queries", outletId),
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
    }}
  />;
}

function PayrollScreen(props: SubProps) {
  const { user, outletId } = useSession();
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const canWrite = ["owner", "manager", "super_admin", "admin", "hr"].includes(user?.role ?? "");
  const baseFields: FormField[] = [
    field("partyId", "Employee", { required: true, options: [{ value: "", label: "Choose employee" }, ...(people.data ?? []).filter(crewOnly).map(p => ({ value: p.id!, label: text(p.name) }))] }),
    field("month", "Pay month (YYYY-MM)", { required: true }), field("days", "Payable days", { kind: "number", required: true }),
    ...["basic", "allowances", "ot", "deductions", "advance"].map(key => field(key, key === "ot" ? "Overtime pay" : titleCase(key), { kind: "number", required: true })),
  ];
  return <ResourceDesk {...props} loadError={people.error ? messageOf(people.error) : null} config={{
    title: "Payroll", subtitle: "Payslips and advances", path: scoped("/api/documents?kind=salary", outletId), fields: baseFields,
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
    <Section><DateField label="From" value={from} onChange={setFrom} /><DateField label="To" value={to} onChange={setTo} /></Section>
    <ErrorNotice message={dateError || (error ? messageOf(error) : null)} />
    {query.isLoading || people.isLoading || shifts.isLoading ? <Loading /> : !dateError ? <>
      <AttendanceExport sheet={sheet} outlet={outlet} disabled={Boolean(error)} />
      <Row><Stat label="Punches" value={String(rows.length)} /><Stat label="Completed hours" value={rows.reduce((sum, r) => sum + workedHours(r), 0).toFixed(2)} /></Row>
      {(people.data ?? []).filter(crewOnly).map(person => {
        const entries = rows.filter(r => r.partyId === person.id);
        const days = new Set(entries.map(r => dayOf(r.checkIn)));
        return <DeskRow key={person.id} title={text(person.name)} subtitle={`${days.size} present days · ${entries.reduce((sum, r) => sum + workedHours(r), 0).toFixed(2)} completed hours`}
          badge={`${entries.filter(r => !r.checkOut).length} open punches`} />;
      })}
      <Section><Label muted>Open punches are excluded from completed hours. No assumed absence, overtime or lateness is fabricated.</Label></Section>
      <Section title="Attendance export rows">
        {sheet.rows.map((row, i) => <DeskCard key={rows[i]?.id ?? i} title={text(row[0])} hint={`${text(row[4])} → ${text(row[5])}`}>
          <InfoRows rows={sheet.columns.map((column, j) => ({ label: column, value: text(row[j]) }))} />
        </DeskCard>)}
      </Section>
    </> : null}
  </Screen>;
}

function AttendanceReports() {
  const [tab, setTab] = useState("workforce");
  return <View style={{ flex: 1 }}><View style={{ paddingHorizontal: 16, paddingTop: 8 }}><FilterChips value={tab} options={[{ value: "workforce", label: "Workforce reports" }, { value: "punches", label: "Raw punch export" }]} onChange={setTab} /></View>
    {tab === "workforce" ? <AttendanceReportSuite /> : <AttendanceReport />}
  </View>;
}
