import React, { useCallback, useEffect, useState } from "react";
import { api, messageOf, scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { Button, Detail, ErrorNotice, Label, Loading, RecordCard, Screen, Section, Tabs } from "../../ui";
import { confirmAction, Editor, object, options, text, type RecordData } from "./shared";
import { POLICY_GROUPS, readPolicy, patchPolicy, SALARY_COMPONENTS, LEAVE_TYPES, type PolicyGroup } from "./policy-model";
import { StaffScreen } from "./people";
import { PolicyLogo } from "./files";

export function AttendancePolicies({ onFormOpenChange }: { onFormOpenChange?: (open: boolean) => void }) {
  const { outletId, outlets, user } = useSession();
  const query = useResource<RecordData>(scoped("/api/dealer", outletId));
  const people = useResource<RecordData[]>(scoped("/api/parties", outletId));
  const [section, setSection] = useState("general");
  const [editing, setEditing] = useState<{ group: PolicyGroup; initial: RecordData } | null>(null);
  const [directory, setDirectory] = useState(false);
  const [directoryForm, setDirectoryForm] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const write = useWrite();
  const formOpen = Boolean(editing) || directoryForm;
  useEffect(() => { onFormOpenChange?.(formOpen); return () => onFormOpenChange?.(false); }, [formOpen, onFormOpenChange]);
  const reportDirectory = useCallback((open: boolean) => setDirectoryForm(open), []);
  const saved = object(object(object(query.data?.prefs).attendance)[section]);
  const outlet = object(outlets.find(item => item.id === outletId));
  const groups = POLICY_GROUPS[section].map(group => ({ ...group, controls: group.controls.map(control => ({
    ...control,
    fallback: section === "general" && control.source === "Company name" ? text(outlet.name)
      : section === "general" && control.source === "Company address" ? [outlet.address, outlet.city].filter(Boolean).join(", ") : control.fallback,
  })) }));
  const mayWrite = ["owner", "manager", "super_admin", "attendance"].includes(user?.role ?? "");
  const error = query.error || people.error;
  async function saveGroup(group: PolicyGroup, draft: RecordData) {
    const latest = await api<RecordData>(scoped("/api/dealer", outletId));
    const previous = object(object(object(latest.prefs).attendance)[section]);
    await write.save("/api/dealer", { outletId, attendance: { [section]: patchPolicy(previous, group.controls, draft, groups.flatMap(item => item.controls)) } }, "PATCH");
    setNotice(`${group.title} saved.`);
  }
  if (directory) return <><Section><Button title="Back to attendance user policies" variant="secondary" onPress={() => {
    if (directoryForm) confirmAction("Discard user changes?", "Unsaved employee changes will be lost.", () => setDirectory(false));
    else setDirectory(false);
  }} /></Section><StaffScreen onFormOpenChange={reportDirectory} /></>;
  if (editing) return <Editor title={editing.group.title} initial={editing.initial} fields={editing.group.controls} busy={write.busy} error={write.error}
    onClose={() => setEditing(null)} onSave={async draft => { await saveGroup(editing.group, draft); setEditing(null); }} />;
  return <Screen title="Attendance settings" refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); void people.refetch(); }}>
    <Tabs value={section} options={options(["general", "attendance", "payroll", "leave", "users", "roles"])} onChange={next => { setSection(next); setNotice(null); }} />
    <ErrorNotice message={actionError || (error ? messageOf(error) : write.error)} retry={() => { setActionError(null); void query.refetch(); void people.refetch(); }} />
    {notice ? <Section><Label>{notice}</Label></Section> : null}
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
    {section === "roles" ? <Section title="System roles">{["owner", "manager", "staff", "attendance"].map(role => <RecordCard key={role} title={role} subtitle={`${(people.data ?? []).filter(p => p.role === role).length} users`} badge="System" />)}</Section> : null}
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
