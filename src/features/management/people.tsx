import React, { useCallback, useState } from "react";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { api, messageOf, scoped } from "../../core/api";
import { BUSINESS_TYPE_OPTIONS, resolveBusinessType } from "../../core/business-types";
import { useResource } from "../../core/query";
import { useSession } from "../../core/session";
import { dateLabel, money, required, today } from "../../core/format";
import { Button, DeskRow, ErrorNotice, FilterChips, Label, Loading, Section } from "../../ui";
import { confirmAction, field, object, options, ResourceDesk, text, titleCase, type DeskConfig, type FormField, type RecordData } from "./shared";
import { STAFF_TYPES, PERMISSIONS, STAFF_DEFAULTS, isReadOnly } from "./model";
import { StaffAttachments } from "./files";
const staffFields: FormField[] = [
  field("name", "Full name", { required: true }), field("phone", "Mobile", { kind: "phone", required: true }),
  field("altPhone", "Alternative mobile", { kind: "phone" }), field("email", "Email", { kind: "email" }),
  field("role", "Role", { options: options(["staff", "manager"]), required: true }),
  field("staffType", "Staff type", { options: options(STAFF_TYPES), hidden: d => d.role !== "staff" }),
  field("designation", "Designation"), field("employeeCode", "Employee ID"), field("address", "Address", { kind: "multiline" }),
  field("bankName", "Bank name"), field("accountNo", "Account number"),
];
const profileFields: FormField[] = [
  field("profile:gender", "Gender", { options: options(["", "Male", "Female", "Other"]) }),
  field("profile:dob", "Date of birth", { kind: "date" }), field("profile:department", "Department"),
  field("profile:employmentType", "Employment type", { options: options(["Full Time", "Part Time", "Contract"]) }),
  field("profile:reportingManager", "Reporting manager"), field("profile:shift", "Preferred shift"),
  field("salary:type", "Salary type", { options: options(["Monthly", "Daily"]) }),
  field("salary:basic", "Basic salary", { kind: "number" }), field("salary:payCycle", "Pay cycle", { options: options(["Monthly", "Weekly"]) }),
  field("salary:effectiveFrom", "Salary effective from", { kind: "date" }), field("salary:overtimeRate", "Overtime rate", { kind: "number" }),
  field("salary:paymentMethod", "Salary payment method", { options: options(["Bank Transfer", "Cash", "UPI"]) }),
];

function profileDraft(row: RecordData): RecordData {
  return Object.fromEntries(profileFields.map(f => {
    const [scope, key] = f.key.split(":");
    const source = scope === "salary" ? object(object(row.profile).salary) : object(row.profile);
    return [f.key, source[key] ?? ""];
  }));
}
function profilePayload(draft: RecordData, original: RecordData | null) {
  const profile = { ...object(original?.profile) };
  const salary = { ...object(profile.salary) };
  for (const f of profileFields) {
    const [scope, key] = f.key.split(":");
    if (scope === "salary") salary[key] = draft[f.key] == null ? "" : text(draft[f.key]);
    else profile[key] = draft[f.key] ?? "";
  }
  return { ...profile, salary };
}

export function StaffScreen({ permissionsOnly = false, onFormOpenChange }: { permissionsOnly?: boolean; onFormOpenChange?: (open: boolean) => void }) {
  const { user, outletId } = useSession();
  const [section, setSection] = useState("directory");
  const [formOpen, setFormOpen] = useState(false);
  const reportForm = useCallback((open: boolean) => { setFormOpen(open); onFormOpenChange?.(open); }, [onFormOpenChange]);
  const owner = user?.role === "owner";
  const administrator = owner || user?.role === "super_admin";
  const managerAssign = user?.role === "manager" && user.managerCanAssign;
  const maySetPermissions = owner || managerAssign;
  const permissionFields = PERMISSIONS.map(permission => field(`permission:${permission}`, titleCase(permission), {
    options: [{ value: "default", label: "Role default" }, { value: "allow", label: "Allow" }, { value: "deny", label: "Deny" }],
    hidden: (d: RecordData) => d.role !== "staff",
  }));
  const config: DeskConfig = {
    title: permissionsOnly ? "Staff permissions" : "Staff",
    subtitle: managerAssign && !administrator ? "Staff profiles are read-only. You may assign staff access." : "Staff and managers at the selected outlet.",
    path: scoped("/api/parties", outletId),
    filter: row => row.role === "staff" || row.role === "manager",
    rowTitle: row => text(row.name),
    rowSubtitle: row => [row.designation || titleCase(text(row.staffType || row.role)), row.phone, row.employeeCode].filter(Boolean).join(" · "),
    badge: row => row.active === false ? "Inactive" : titleCase(text(row.role)),
    fields: [...staffFields, field("password", "Initial password", { kind: "password", required: true, hint: "At least 4 characters." }), ...profileFields],
    editFields: [
      ...(!permissionsOnly && administrator ? [...staffFields, ...profileFields] : []),
      ...(maySetPermissions ? permissionFields : []),
      ...(owner ? [field("managerCanAssign", "May assign staff permissions", { kind: "boolean", hidden: d => d.role !== "manager" })] : []),
      ...(!permissionsOnly && administrator ? [field("active", "Active", { kind: "boolean" })] : []),
    ],
    defaults: { role: "staff", staffType: "pump_boy", active: true, ...profileDraft({}) },
    canCreate: administrator && !permissionsOnly,
    canEdit: row => (permissionsOnly ? owner : administrator) || Boolean(managerAssign && row.role === "staff"),
    prepare: row => ({
      ...row,
      ...profileDraft(row),
      ...Object.fromEntries(PERMISSIONS.map(p => [`permission:${p}`, (row.permissionRevokes as string[] | undefined)?.includes(p) ? "deny" : (row.permissionGrants as string[] | undefined)?.includes(p) ? "allow" : "default"])),
    }),
    detail: row => ({
      Name: row.name, Role: row.role, "Staff type": row.staffType, "Employee ID": row.employeeCode,
      Mobile: row.phone, "Alternative mobile": row.altPhone, Email: row.email, Designation: row.designation,
      Address: row.address, "Bank name": row.bankName, "Account number": row.accountNo, Active: row.active !== false,
      "May assign staff permissions": row.managerCanAssign,
      "Allowed overrides": row.permissionGrants, "Denied overrides": row.permissionRevokes,
      "Role defaults": row.role === "staff" ? STAFF_DEFAULTS[text(row.staffType)] ?? [] : "All operational permissions",
      "Employment & salary": row.profile,
    }),
    extra: row => <><StaffAttachments person={row} /><EmployeeHistory person={row} /></>,
    save: async (draft, original, write) => {
      if (!original) {
        if (text(draft.password).length < 4) throw new Error("Password must be at least 4 characters.");
        if (!text(draft.phone).replace(/\D/g, "")) throw new Error("Mobile is required.");
        const body = Object.fromEntries([...staffFields.map(f => f.key), "password"].map(key => [key, draft[key]]));
        return write.save("/api/parties", { ...body, profile: profilePayload(draft, null), outletId, ...(draft.role === "manager" ? { staffType: null } : {}) });
      }
      const body: RecordData = {};
      if (administrator && !permissionsOnly) {
        for (const f of staffFields) if (f.key in draft) body[f.key] = draft[f.key];
        body.active = draft.active !== false;
        body.profile = profilePayload(draft, original);
        if (draft.role === "manager") delete body.staffType;
      }
      if (maySetPermissions && draft.role === "staff") {
        for (const [key, value] of [["permissionGrants", "allow"], ["permissionRevokes", "deny"]] as const) {
          const retained = ((original[key] as string[] | undefined) ?? []).filter(p => !PERMISSIONS.includes(p));
          body[key] = [...retained, ...PERMISSIONS.filter(p => draft[`permission:${p}`] === value)];
        }
      }
      if (owner && draft.role === "manager") body.managerCanAssign = draft.managerCanAssign === true;
      return write.save(`/api/parties/${original.id}`, body, "PATCH");
    },
  };
  if (permissionsOnly) return <ResourceDesk config={config} onFormOpenChange={onFormOpenChange} />;
  return <View style={{ flex: 1 }}>
    <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><FilterChips value={section} options={[{ value: "directory", label: "Staff directory" }, { value: "advances", label: "Salary advances" }]} onChange={next => {
      if (next === section) return;
      if (formOpen) confirmAction("Leave this section?", "Unsaved form changes will be discarded.", () => { setFormOpen(false); setSection(next); });
      else setSection(next);
    }} /></View>
    <View key={section} style={{ flex: 1 }}>{section === "directory" ? <ResourceDesk config={config} onFormOpenChange={reportForm} /> : <StaffAdvancesScreen onFormOpenChange={reportForm} />}</View>
  </View>;
}

function StaffAdvancesScreen({ onFormOpenChange }: { onFormOpenChange?: (open: boolean) => void }) {
  const { user, outletId } = useSession();
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const methods = useResource<RecordData[]>(scoped("/api/payment-methods", outletId));
  const allowed = ["owner", "manager", "super_admin"].includes(user?.role ?? "");
  const modeOptions = (methods.data ?? []).filter(m => m.active !== false).map(m => ({ label: text(m.name), value: text(m.code) }));
  return <ResourceDesk onFormOpenChange={onFormOpenChange} loadError={people.error ? messageOf(people.error) : methods.error ? messageOf(methods.error) : null} config={{
    title: "Salary advances", path: scoped("/api/documents?kind=payment&category=advance", outletId),
    fields: [
      field("partyId", "Staff member", { required: true, options: [{ value: "", label: "Choose staff" }, ...(people.data ?? []).filter(p => p.role === "staff" && p.active !== false).map(p => ({ value: p.id!, label: text(p.name) }))] }),
      field("amount", "Advance amount", { kind: "number", required: true }),
      field("mode", "Payment mode", { options: modeOptions, required: true }),
      field("note", "Note", { kind: "multiline" }),
    ],
    editFields: [field("status", "Decision", { options: options(["approved", "rejected"]) })],
    defaults: { partyId: "", amount: "", mode: modeOptions[0]?.value ?? "", note: "" },
    rowTitle: row => text(row.partyName), rowSubtitle: row => `${money(Number(row.net))} · ${dateLabel(text(row.docDate))} · ${text(row.mode)}`,
    badge: row => text(row.status), canCreate: allowed && Boolean(modeOptions.length), canEdit: row => allowed && row.status === "pending",
    prepare: row => ({ ...row, status: "approved" }),
    detail: row => ({ Employee: row.partyName, Amount: money(Number(row.net)), Date: dateLabel(text(row.docDate)), "Payment mode": row.mode, Note: row.note, Status: row.status }),
    save: (draft, original, write) => {
      if (original) return write.save(`/api/documents/${original.id}`, { status: draft.status }, "PATCH");
      if (Number(draft.amount) <= 0) throw new Error("Advance amount must be greater than zero.");
      return write.save("/api/documents", { outletId, kind: "payment", category: "advance", partyId: draft.partyId,
        amount: draft.amount, net: draft.amount, mode: draft.mode, note: text(draft.note).trim() || "Advance", docDate: today(), status: "approved" });
    },
  }} />;
}

function EmployeeHistory({ person }: { person: RecordData }) {
  const outletId = useSession(s => s.outletId);
  const [attendanceLimit, setAttendanceLimit] = useState(10);
  const [activityLimit, setActivityLimit] = useState(10);
  const attendance = useResource<RecordData[]>(scoped(`/api/attendance?partyId=${encodeURIComponent(person.id!)}`, outletId));
  const activity = useResource<RecordData[]>(scoped(`/api/activity?targetId=${encodeURIComponent(person.id!)}`, outletId));
  return <>
    <Section title="Recent attendance">
      {attendance.isLoading ? <Loading /> : null}
      <ErrorNotice message={attendance.error ? messageOf(attendance.error) : null} retry={() => { void attendance.refetch(); }} />
      {attendance.data?.slice(0, attendanceLimit).map(punch => <DeskRow key={punch.id} title={dateLabel(text(punch.checkIn))}
        subtitle={`${new Date(text(punch.checkIn)).toLocaleTimeString()} → ${punch.checkOut ? new Date(text(punch.checkOut)).toLocaleTimeString() : "On duty"}`} badge={punch.manualBy ? "Manual" : "Recorded"} />)}
      {attendance.data?.length === 0 ? <Label muted>No attendance recorded.</Label> : null}
      {(attendance.data?.length ?? 0) > attendanceLimit ? <Button title={`Load more attendance (${attendanceLimit} of ${attendance.data!.length})`} variant="secondary" onPress={() => setAttendanceLimit(n => n + 20)} /> : null}
    </Section>
    <Section title="Recent activity">
      <ErrorNotice message={activity.error ? messageOf(activity.error) : null} />
      {activity.data?.slice(0, activityLimit).map(row => <DeskRow key={row.id} title={text(row.detail || row.action)}
        subtitle={`${text(row.actorName)} · ${dateLabel(text(row.at))}`} />)}
      {activity.data?.length === 0 ? <Label muted>No activity recorded.</Label> : null}
      {(activity.data?.length ?? 0) > activityLimit ? <Button title={`Load more activity (${activityLimit} of ${activity.data!.length})`} variant="secondary" onPress={() => setActivityLimit(n => n + 20)} /> : null}
    </Section>
  </>;
}

export function ContactsScreen() {
  const outletId = useSession(s => s.outletId);
  const [directory, setDirectory] = useState("all");
  const fields: FormField[] = [
    field("tab", "Directory", { options: options(["customers", "business", "logins"]) }),
    field("name", "Name", { required: true }), field("category", "Category", { required: true }),
    field("company", "Company / provider", { required: true, hidden: d => d.tab !== "logins" }),
    field("company", "Company", { hidden: d => d.tab === "logins" }),
    field("phone", "Phone", { kind: "phone", required: true, hidden: d => d.tab === "logins" }),
    field("email", "Email", { kind: "email", hidden: d => d.tab === "logins" }),
    field("website", "Website URL", { required: true, hidden: d => d.tab !== "logins", hint: "Include https:// or http://" }),
    field("username", "Username", { required: true, hidden: d => d.tab !== "logins" }),
    field("password", "Password", { required: true, kind: "password", hidden: d => d.tab !== "logins" }),
    field("notes", "Notes", { kind: "multiline" }),
  ];
  return <ResourceDesk lead={<FilterChips value={directory} onChange={setDirectory} options={[
    { value: "all", label: "All" }, { value: "customers", label: "Customers" }, { value: "business", label: "Business" }, { value: "logins", label: "Logins" },
  ]} />} config={{
    title: "Contacts", subtitle: "Customer, business and secure login directories.", path: scoped("/api/contacts", outletId), fields,
    filter: row => directory === "all" || row.tab === directory,
    defaults: { tab: "customers", name: "", category: "", company: "", phone: "", email: "", website: "", username: "", password: "", notes: "" },
    canCreate: true, canEdit: true, canDelete: true,
    rowSubtitle: row => [row.category, row.company, row.tab === "logins" ? row.username : row.phone].filter(Boolean).join(" · "),
    badge: row => titleCase(text(row.tab)),
    detail: row => ({ Name: row.name, Directory: row.tab, Category: row.category, Company: row.company, Phone: row.phone, Email: row.email, Website: row.website, Username: row.username, Notes: row.notes, ...(row.tab === "logins" ? { Password: "Hidden. Open Edit to replace or inspect securely." } : {}) }),
    save: (draft, original, write) => write.save(original ? `/api/contacts/${original.id}` : "/api/contacts", { ...draft, outletId }, original ? "PATCH" : "POST"),
    remove: (row, write) => write.save(scoped(`/api/contacts/${row.id}`, outletId), undefined, "DELETE"),
  }} />;
}

export function OffersScreen() {
  const outletId = useSession(s => s.outletId);
  const [offerFilter, setOfferFilter] = useState("all");
  const products = useResource<RecordData[]>(scoped("/api/products", outletId));
  const names = products.data?.filter(p => p.active !== false).map(p => text(p.name)) ?? [];
  return <ResourceDesk lead={<FilterChips value={offerFilter} onChange={setOfferFilter} options={[
    { value: "all", label: "All" }, { value: "active", label: "Active" }, { value: "scheduled", label: "Scheduled" },
    { value: "expired", label: "Expired" }, { value: "disabled", label: "Disabled" },
  ]} />} config={{
    title: "Offers", subtitle: "Outlet offers with real eligibility, validity and discount rules.", path: scoped("/api/offers", outletId),
    fields: [
      field("name", "Offer name", { required: true }), field("description", "Description", { kind: "multiline" }),
      field("type", "Offer type", { options: options(["fuel", "product", "service", "combo"]) }),
      field("applicable", "Applicable products / services", { required: true, hint: names.length ? `Available: ${names.join(", ")}` : "Enter the applicable product or service names." }),
      field("discount", "Discount type", { options: options(["litre", "fixed", "percent"]), hidden: d => d.type === "service" || d.type === "combo" }),
      field("value", "Discount value", { kind: "number", required: true, hidden: d => d.type === "service" || d.type === "combo" }),
      field("minimum", "Minimum purchase", { kind: "number", required: true }),
      field("maximum", "Maximum discount (0 = no cap)", { kind: "number", required: true }),
      field("benefit", "Offer benefit", { hidden: d => d.type === "fuel" || d.type === "product" }),
      field("start", "Start date", { kind: "date", required: true }), field("end", "End date", { kind: "date", required: true }),
      field("audience", "Eligible customers", { required: true }), field("enabled", "Enabled", { kind: "boolean" }),
    ],
    filter: row => {
      const state = row.enabled === false ? "disabled" : text(row.end) < today() ? "expired" : text(row.start) > today() ? "scheduled" : "active";
      return offerFilter === "all" || state === offerFilter;
    },
    defaults: { name: "", description: "", type: "fuel", applicable: "", discount: "litre", value: 0, minimum: 0, maximum: 0, benefit: "", start: today(), end: today(), audience: "All customers", enabled: true },
    canCreate: true, canEdit: true, canDelete: true,
    rowSubtitle: row => `${text(row.applicable)} · ${dateLabel(text(row.start))} – ${dateLabel(text(row.end))}`,
    badge: row => row.enabled === false ? "Disabled" : text(row.end) < today() ? "Expired" : text(row.start) > today() ? "Scheduled" : "Active",
    detail: row => ({ ...row, "Discount amount": row.discount === "percent" ? `${text(row.value)}%` : money(Number(row.value)), "Discount given": money(Number(row.given)) }),
    save: (draft, original, write) => {
      if (text(draft.end) < text(draft.start)) throw new Error("End date must be on or after start date.");
      if (draft.type === "product" && draft.discount === "litre") throw new Error("Product discounts must be fixed or percentage.");
      if ((draft.type === "fuel" || draft.type === "product") && (Number(draft.value) <= 0 || (draft.discount === "percent" && Number(draft.value) > 100))) throw new Error("Enter a discount greater than zero (up to 100 for percentage).");
      if (draft.type === "service" || draft.type === "combo") required(text(draft.benefit), "Benefit");
      return write.save(original ? `/api/offers/${original.id}` : "/api/offers", { ...draft, outletId }, original ? "PATCH" : "POST");
    },
    remove: (row, write) => write.save(scoped(`/api/offers/${row.id}`, outletId), undefined, "DELETE"),
  }} />;
}

export function SupportScreen({ admin = false }: { admin?: boolean }) {
  const { user, outletId } = useSession();
  return <ResourceDesk config={{
    title: admin ? "Support inbox" : "Support", subtitle: admin ? "All dealer tickets. Reply and resolve issues." : "Your tickets and the support team's replies.",
    path: "/api/support-tickets",
    fields: [
      field("category", "Issue category", { options: options(["Login or access", "Shift", "Billing", "Payments", "Stock or dip", "Staff or attendance", "App problem", "Others"]) }),
      field("message", "Describe the issue", { kind: "multiline", required: true }),
      field("name", "Contact name", { required: true }), field("email", "Email", { kind: "email" }), field("phone", "Mobile", { kind: "phone" }),
    ],
    editFields: [field("reply", "Support reply", { kind: "multiline" }), field("status", "Status", { options: options(["open", "closed"]) })],
    defaults: { category: "App problem", name: user?.name ?? "", email: user?.email ?? "", phone: user?.phone ?? "", message: "" },
    canCreate: !admin && !isReadOnly(user?.role), canEdit: admin && user?.role === "super_admin",
    rowTitle: row => `${text(row.number)} · ${text(row.category)}`,
    rowSubtitle: row => `${admin ? `${text(row.name)} · ${text(row.outletName)}\n` : ""}${text(row.message).slice(0, 160)}`,
    badge: row => text(row.status),
    detail: row => ({ Ticket: row.number, Category: row.category, Outlet: row.outletName, Name: row.name, Email: row.email, Mobile: row.phone, Role: row.role, Created: dateLabel(text(row.at || row.createdAt)), Issue: row.message, Reply: row.reply || "Awaiting support reply", Status: row.status }),
    save: (draft, original, write) => original
      ? write.save(`/api/support-tickets/${original.id}`, { reply: draft.reply, status: draft.status }, "PATCH")
      : write.save("/api/support-tickets", { ...draft, outletId: outletId || undefined, role: user?.role }),
  }} />;
}

export function AuditScreen() {
  const outletId = useSession(s => s.outletId);
  return <ResourceDesk config={{
    title: "Activity log", subtitle: "Read-only history: the latest 200 outlet events.", path: scoped("/api/activity", outletId), fields: [],
    rowTitle: row => text(row.detail || titleCase(text(row.action))),
    rowSubtitle: row => `${text(row.actorName || "System")} · ${text(row.action)} · ${new Date(text(row.at)).toLocaleString()}`,
    badge: row => text(row.status || row.action),
    detail: row => ({ Action: row.action, Detail: row.detail, Actor: row.actorName || "System", Time: new Date(text(row.at)).toLocaleString(), Status: row.status, "Target table": row.targetTable, "Target reference": row.targetId }),
    save: async () => { throw new Error("Activity is read-only."); },
  }} />;
}

export function AdminUsersScreen() {
  const { user, outlets } = useSession();
  const query = useQuery({
    queryKey: [user?.id, "management", "admin-users", outlets.map(o => o.id).join(",")],
    queryFn: async ({ signal }) => {
      const [loose, lists] = await Promise.all([
        api<RecordData[]>("/api/admin/users", { signal }),
        Promise.all(outlets.map(async outlet => ({
          outlet, people: await api<RecordData[]>(scoped("/api/parties", outlet.id), { signal }),
        }))),
      ]);
      const byId = new Map<string, RecordData>();
      for (const { outlet, people } of lists) for (const person of people) {
        if (person.role === "super_admin") continue;
        const previous = byId.get(person.id!);
        byId.set(person.id!, { ...person, outletNames: [...new Set([...(previous?.outletNames as string[] ?? []), outlet.name])] });
      }
      for (const person of loose) if (!byId.has(person.id!)) byId.set(person.id!, { ...person, outletNames: [] });
      return [...byId.values()];
    },
  });
  return <ResourceDesk suppliedRows={query.data ?? []} loading={query.isLoading}
    loadError={query.error ? messageOf(query.error) : null} refresh={() => { void query.refetch(); }} config={{
      title: "User directory", subtitle: "All active web directory roles. Create dealers or attendance logins.", path: null,
      fields: [
        field("name", "Name", { required: true }), field("phone", "Mobile", { kind: "phone", required: true }),
        field("email", "Email", { kind: "email" }), field("password", "Initial password", { kind: "password", required: true }),
        field("role", "Account role", { options: [{ value: "owner", label: "Dealer" }, { value: "attendance", label: "Attendance" }] }),
        field("outletId", "Outlet", { options: [{ label: "Choose an outlet", value: "" }, ...outlets.map(o => ({ value: o.id, label: o.name }))], required: true, hidden: d => d.role === "attendance" }),
        field("businessType", "Business type", { required: true, hidden: d => d.role !== "attendance", options: BUSINESS_TYPE_OPTIONS }),
        field("businessTypeOther", "Specify business type", { required: true, hidden: d => d.role !== "attendance" || text(d.businessType) !== "Others" }),
        field("businessName", "Business name", { required: true, hidden: d => d.role !== "attendance" }),
        field("officeAddress", "Office address", { required: true, kind: "multiline", hidden: d => d.role !== "attendance" }),
      ],
      defaults: { name: "", phone: "", email: "", password: "", role: "owner", outletId: "", businessType: "", businessTypeOther: "", businessName: "", officeAddress: "" },
      rowSubtitle: row => `${text(row.role)} · ${text(row.phone)} · ${text(row.businessName) || (row.outletNames as string[] ?? []).join(", ") || "No business"}`,
      badge: row => row.active === false ? "Inactive" : "Active",
      canCreate: true,
      detail: row => ({
        Name: row.name, Role: row.role, Mobile: row.phone, Email: row.email,
        "Business type": row.businessType, "Business name": row.businessName, "Office address": row.officeAddress,
        Outlets: row.outletNames, Active: row.active !== false, Designation: row.designation,
      }),
      save: (draft, _original, write) => {
        if (text(draft.password).length < 4) throw new Error("Password must be at least 4 characters.");
        if (draft.role === "attendance") {
          const businessType = resolveBusinessType(text(draft.businessType), text(draft.businessTypeOther));
          if (!text(draft.businessType)) throw new Error("Business type is required.");
          if (text(draft.businessType) === "Others" && !text(draft.businessTypeOther).trim()) throw new Error("Enter the business type for Others.");
          if (!text(draft.businessName)) throw new Error("Business name is required.");
          if (!text(draft.officeAddress)) throw new Error("Office address is required.");
          return write.save("/api/admin/users", {
            name: draft.name, phone: draft.phone, email: draft.email, password: draft.password, role: "attendance",
            businessType, businessName: text(draft.businessName), officeAddress: text(draft.officeAddress),
          });
        }
        return write.save("/api/admin/users", { ...draft, businessType: undefined, businessTypeOther: undefined, businessName: undefined, officeAddress: undefined });
      },
    }} />;
}
