import React, { useCallback, useEffect, useState } from "react";
import { api, messageOf, scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { Button, Detail, ErrorNotice, Label, Loading, RecordCard, Screen, Section, Tabs } from "../../ui";
import { BUSINESS_TYPE_OPTIONS, resolveBusinessType, splitBusinessType } from "../../core/business-types";
import { confirmAction, Editor, field, object, options, text, useNestedDismiss, type FormField, type RecordData } from "./shared";
import { POLICY_GROUPS, readPolicy, patchPolicy, SALARY_COMPONENTS, LEAVE_TYPES, type PolicyGroup } from "./policy-model";
import { StaffScreen } from "./people";
import { PolicyLogo } from "./files";

const BUSINESS_FIELDS: FormField[] = [
  field("businessType", "Business type", { required: true, options: BUSINESS_TYPE_OPTIONS }),
  field("businessTypeOther", "Specify business type", { required: true, hidden: d => text(d.businessType) !== "Others" }),
  field("businessName", "Business name", { required: true }),
  field("officeAddress", "Office address", { required: true, kind: "multiline" }),
];

export function AttendancePolicies({ onFormOpenChange, forceBusinessProfile = false }: { onFormOpenChange?: (open: boolean) => void; forceBusinessProfile?: boolean }) {
  const { outletId, outlets, user, refreshIdentity } = useSession();
  const dealerPath = outletId ? scoped("/api/dealer", outletId) : "/api/dealer";
  const query = useResource<RecordData>(dealerPath);
  const people = useResource<RecordData[]>(outletId ? scoped("/api/parties", outletId) : null);
  const [section, setSection] = useState("general");
  const [editing, setEditing] = useState<{ group: PolicyGroup; initial: RecordData } | null>(null);
  const [directory, setDirectory] = useState(false);
  const [directoryForm, setDirectoryForm] = useState(false);
  const [businessOpen, setBusinessOpen] = useState(forceBusinessProfile);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const write = useWrite();
  const formOpen = Boolean(editing) || directoryForm || businessOpen;
  useEffect(() => { onFormOpenChange?.(formOpen); return () => onFormOpenChange?.(false); }, [formOpen, onFormOpenChange]);
  const [seenForceBusiness, setSeenForceBusiness] = useState(false);
  if (forceBusinessProfile && !seenForceBusiness) {
    setSeenForceBusiness(true);
    setBusinessOpen(true);
  }
  if (!forceBusinessProfile && seenForceBusiness) setSeenForceBusiness(false);
  const reportDirectory = useCallback((open: boolean) => setDirectoryForm(open), []);
  const saved = object(object(object(query.data?.prefs).attendance)[section]);
  const outlet = object(outlets.find(item => item.id === outletId));
  const groups = POLICY_GROUPS[section].map(group => ({ ...group, controls: group.controls.map(control => ({
    ...control,
    fallback: section === "general" && control.source === "Company name" ? text(query.data?.businessName || outlet.name)
      : section === "general" && control.source === "Company address" ? text(query.data?.officeAddress || [outlet.address, outlet.city].filter(Boolean).join(", ")) : control.fallback,
  })) }));
  const mayWrite = ["owner", "manager", "super_admin", "admin", "hr"].includes(user?.role ?? "");
  useNestedDismiss(directory, () => {
    if (directoryForm) confirmAction("Discard user changes?", "Unsaved employee changes will be lost.", () => setDirectory(false));
    else setDirectory(false);
  });
  const error = query.error || people.error;
  async function saveGroup(group: PolicyGroup, draft: RecordData) {
    const latest = await api<RecordData>(dealerPath);
    const previous = object(object(object(latest.prefs).attendance)[section]);
    await write.save("/api/dealer", {
      ...(outletId ? { outletId } : {}),
      attendance: { [section]: patchPolicy(previous, group.controls, draft, groups.flatMap(item => item.controls)) },
    }, "PATCH");
    setNotice(`${group.title} saved.`);
  }
  async function saveBusinessProfile(draft: RecordData) {
    const selected = text(draft.businessType).trim();
    const businessType = resolveBusinessType(selected, text(draft.businessTypeOther));
    const businessName = text(draft.businessName).trim();
    const officeAddress = text(draft.officeAddress).trim();
    if (!selected) throw new Error("Business type is required.");
    if (selected === "Others" && !text(draft.businessTypeOther).trim()) throw new Error("Enter the business type for Others.");
    if (!businessType || !businessName || !officeAddress) throw new Error("Business type, business name and office address are required.");
    await write.save("/api/dealer", { ...(outletId ? { outletId } : {}), businessType, businessName, officeAddress }, "PATCH");
    await refreshIdentity();
    setNotice("Business profile saved.");
    setBusinessOpen(false);
  }
  if (directory) return <StaffScreen onFormOpenChange={reportDirectory} />;
  if (businessOpen) {
    const storedType = splitBusinessType(text(user?.businessType || query.data?.businessType));
    return <Editor title="Business profile" initial={{
      businessType: storedType.selected,
      businessTypeOther: storedType.custom,
      businessName: text(user?.businessName || query.data?.businessName),
      officeAddress: text(user?.officeAddress || query.data?.officeAddress),
    }} fields={BUSINESS_FIELDS} busy={write.busy} error={write.error}
      onClose={forceBusinessProfile ? undefined : () => setBusinessOpen(false)}
      onSave={async draft => { await saveBusinessProfile(draft); }} />;
  }
  if (editing) return <Editor title={editing.group.title} initial={editing.initial} fields={editing.group.controls} busy={write.busy} error={write.error}
    onClose={() => setEditing(null)} onSave={async draft => { await saveGroup(editing.group, draft); setEditing(null); }} />;
  return <Screen title="Attendance settings" refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); void people.refetch(); }}>
    <Tabs value={section} options={options(["general", "attendance", "payroll", "leave", "users", "roles"])} onChange={next => { setSection(next); setNotice(null); }} />
    <ErrorNotice message={actionError || (error ? messageOf(error) : write.error)} retry={() => { setActionError(null); void query.refetch(); void people.refetch(); }} />
    {notice ? <Section><Label>{notice}</Label></Section> : null}
    {user?.role === "admin" ? <Section title="Business profile">
      <Detail data={{
        "Business type": user.businessType || query.data?.businessType || "—",
        "Business name": user.businessName || query.data?.businessName || "—",
        "Office address": user.officeAddress || query.data?.officeAddress || "—",
      }} />
      {mayWrite ? <Button title="Edit business profile" disabled={write.busy} onPress={() => { write.clearError(); setBusinessOpen(true); }} /> : null}
    </Section> : null}
    <Section><Label muted>Unconfigured controls show web defaults; Save persists the selected group. These preferences do not grant backend access, send notifications, run tax calculations or enable device hardware automatically. Existing unedited controls are preserved.</Label></Section>
    {section === "general" ? <PolicyLogo configured={Boolean(saved.logoKey)} /> : null}
    {section === "users" ? <Section title="Attendance users">
      {["owner", "super_admin"].includes(user?.role ?? "") ? <Button title="Manage staff / add user" onPress={() => setDirectory(true)} /> : null}
      <Label muted>Account creation is restricted to the owner or super administrator by the existing staff API.</Label>
      {(people.data ?? []).filter(p => p.role === "staff" || p.role === "manager").map(person => <RecordCard key={person.id} title={text(person.name)}
        subtitle={`${text(person.email)} · ${text(person.role)} · ${outlets.find(o => o.id === outletId)?.name ?? ""}`} badge={person.active === false ? "Inactive" : "Active"}>
        <Label muted>{text(object(person.profile).department || person.designation)}</Label>
      </RecordCard>)}
      <Label muted>The permission matrix below is the web attendance policy matrix; operational staff permissions are managed separately.</Label>
    </Section> : null}
    {section === "roles" ? <Section title="System roles">{["owner", "manager", "staff", "admin", "hr", "employee"].map(role => <RecordCard key={role} title={role} subtitle={`${(people.data ?? []).filter(p => p.role === role).length} users`} badge="System" />)}</Section> : null}
    {query.isLoading || people.isLoading ? <Loading /> : groups.map(group => {
      const current = readPolicy(saved, group.controls);
      return <Section key={group.title} title={group.title}>
        <Detail data={Object.fromEntries(group.controls.map(control => [control.label, current[control.key]]))} />
        {mayWrite && query.data && !error ? <>
          <Button title={`Edit ${group.title}`} disabled={write.busy} onPress={() => { write.clearError(); setActionError(null); setEditing({ group, initial: current }); }} />
          <Button title="Restore web defaults for this group" variant="secondary" disabled={write.busy} onPress={() => confirmAction("Restore policy defaults?", `Only ${group.title} controls will change; unrelated saved settings are preserved.`, () => {
            setActionError(null);
            void saveGroup(group, readPolicy({}, group.controls)).catch(failure => setActionError(messageOf(failure)));
          })} />
        </> : null}
      </Section>;
    })}
    {section === "payroll" ? <Section title="Salary component reference">
      <Label muted>The web displays these fixed component definitions; it does not persist edits to this reference table.</Label>
      {SALARY_COMPONENTS.map(([name, type, calculation, taxable]) => <RecordCard key={name} title={name} subtitle={`${type} · ${calculation}`}><Detail data={{ Taxable: taxable }} /></RecordCard>)}
    </Section> : null}
    {section === "leave" ? <>
      <Section title="Web leave-type reference"><Label muted>Fixed web reference; editable configuration above is stored independently.</Label>
        {LEAVE_TYPES.map(([name, code, entitlement, carry, encash]) => <RecordCard key={code} title={`${name} (${code})`} subtitle={entitlement}><Detail data={{ "Carry forward": carry, Encashment: encash }} /></RecordCard>)}
      </Section>
      <Section title="Holiday and blackout reference">
        <Label>The web holiday/blackout tables are hard-coded, with no inputs or persistence API. They are not an operational calendar.</Label>
        <Detail data={{
          "Web reference holidays": ["14 Jan 2026 · Pongal", "26 Jan 2026 · Republic Day", "15 Aug 2026 · Independence Day", "02 Oct 2026 · Gandhi Jayanti"],
          "Web reference blackouts": ["20 Dec 2026 – 05 Jan 2027 · Year end operations", "10 Apr 2026 – 15 Apr 2026 · Annual audit"],
        }} />
      </Section>
    </> : null}
  </Screen>;
}
