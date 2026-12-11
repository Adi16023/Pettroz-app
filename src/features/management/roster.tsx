import React, { useEffect, useState } from "react";
import { router } from "expo-router";
import { api, messageOf } from "../../core/api";
import { useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { dateLabel, today, validDate } from "../../core/format";
import { Button, DateField, DeskCard, DeskSearch, Detail, Empty, ErrorNotice, InfoRows, Label, Loading, Screen, Section } from "../../ui";
import { confirmAction, Editor, field, text, type RecordData } from "./shared";
import { useAttendanceData } from "./attendance-reports";
import { addCalendarDays, attendanceDay, employeeShifts, rosterStaffBody, shiftDuties } from "./attendance-calculations";
import { AttendanceExport } from "./files";

export function WeeklyRoster({ onFormOpenChange }: { onFormOpenChange?: (open: boolean) => void }) {
  const { user, outletId, outlets } = useSession();
  const query = useAttendanceData();
  const [start, setStart] = useState(() => {
    const now = today();
    const day = new Date(`${now}T12:00:00Z`).getUTCDay();
    return addCalendarDays(now, -((day + 6) % 7));
  });
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<{ shift: RecordData; initial: RecordData } | null>(null);
  const write = useWrite();
  const formOpen = Boolean(editing);
  useEffect(() => { onFormOpenChange?.(formOpen); return () => onFormOpenChange?.(false); }, [formOpen, onFormOpenChange]);
  const people = (query.data?.people ?? []).filter(person => person.role === "staff" || person.role === "manager");
  const active = people.filter(person => person.active !== false);
  let days: string[] = [];
  let validation: string | null = null;
  try { validDate(start); days = Array.from({ length: 7 }, (_, i) => addCalendarDays(start, i)); } catch (e) { validation = messageOf(e); }
  const shifts = query.data?.shifts ?? [];
  const weekShifts = shifts.filter(shift => attendanceDay(shift.startsAt) <= (days[6] ?? "") && attendanceDay(shift.endsAt) >= start);
  const filtered = people.filter(person => `${text(person.name)} ${text(person.employeeCode)}`.toLowerCase().includes(search.toLowerCase()));
  const mayWrite = ["owner", "manager"].includes(user?.role ?? "");
  const openShift = (shift: RecordData) => {
    const assigned = new Set(shiftDuties(shift).map(duty => text(duty.partyId ?? duty.userId)));
    setEditing({ shift, initial: Object.fromEntries(active.map(person => [`staff:${person.id}`, assigned.has(person.id!)])) });
    write.clearError();
  };
  if (editing) return <Editor title={`Roster: ${text(editing.shift.label)}`} initial={editing.initial} busy={write.busy} error={write.error}
    fields={active.map(person => field(`staff:${person.id}`, `${text(person.name)} · ${text(person.employeeCode)}`, { kind: "boolean" }))}
    onClose={() => setEditing(null)} onSave={async draft => {
      const current = await api<RecordData>(`/api/shifts/${editing.shift.id}`);
      if (!["open", "upcoming"].includes(text(current.status))) throw new Error("This shift is no longer editable. Refresh the roster.");
      const assignedIds = (shift: RecordData) => [...new Set(shiftDuties(shift).map(duty => text(duty.partyId ?? duty.userId)))].sort();
      if (JSON.stringify(assignedIds(current)) !== JSON.stringify(assignedIds(editing.shift))) throw new Error("The roster changed while you were editing. Cancel and reopen this shift to review its latest assignments.");
      const inactiveAssigned = shiftDuties(current).some(duty => !active.some(person => person.id === (duty.partyId ?? duty.userId)));
      if (inactiveAssigned) throw new Error("This shift has inactive or unavailable assignees. Resolve their assignments in Manage shifts first.");
      await write.save(`/api/shifts/${current.id}`, rosterStaffBody(draft, active, current), "PATCH");
      setEditing(null);
    }}>
    <Label muted>Updates actual shift assignments. The backend assigns selected employees across this shift’s existing nozzles, preserving existing duty windows and checkout records where possible. Other shifts are untouched. DSR locks remain enforced by the server.</Label>
  </Editor>;
  const outlet = outlets.find(o => o.id === outletId)?.name ?? "";
  return <Screen title="Weekly roster" refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }}
    action={mayWrite ? <Button title="Manage shifts" onPress={() => router.push({ pathname: "/module/[module]", params: { module: "shifts" } })} /> : undefined}>
    <Section><DateField label="Week start" value={start} onChange={setStart} />
      <Button title="Previous week" variant="secondary" disabled={Boolean(validation)} onPress={() => setStart(addCalendarDays(start, -7))} />
      <Button title="Next week" variant="secondary" disabled={Boolean(validation)} onPress={() => setStart(addCalendarDays(start, 7))} />
      <DeskSearch value={search} onChangeText={setSearch} placeholder="Search employees" />
      <Label muted>Roster is derived from real shift duties, as on the web. Edit assignments below; no separate unsaved roster is fabricated.</Label>
    </Section>
    <ErrorNotice message={validation || (query.error ? messageOf(query.error) : write.error)} retry={() => { void query.refetch(); }} />
    {query.isLoading ? <Loading /> : !validation ? <>
      <AttendanceExport outlet={outlet} disabled={Boolean(query.error)} sheet={{ title: "Weekly roster", filename: "weekly-roster", columns: ["Employee", ...days],
        rows: filtered.map(person => [text(person.name), ...days.map(day => employeeShifts(person.id!, day, shifts).map(shift => text(shift.label)).join("; ") || "—")]) }} />
      {filtered.length ? filtered.map(person => <DeskCard key={person.id} title={text(person.name)} hint={text(person.employeeCode)}>
        <InfoRows rows={days.map(day => ({ label: dateLabel(day), value: employeeShifts(person.id!, day, shifts).map(shift => text(shift.label)).join("; ") || "—" }))} />
      </DeskCard>) : <Empty />}
      <Section title="Shifts in this week">
        {weekShifts.length ? weekShifts.map(shift => <DeskCard key={shift.id} title={text(shift.label)} hint={`${dateLabel(attendanceDay(shift.startsAt))} · ${new Date(text(shift.startsAt)).toLocaleTimeString()} → ${new Date(text(shift.endsAt)).toLocaleTimeString()} · ${text(shift.status)}`}>
          <Detail data={{ Assignments: shiftDuties(shift).map(duty => `${text(duty.partyName)}${duty.nozzleLabel ? ` · ${text(duty.nozzleLabel)}` : ""}`) }} />
          {mayWrite && ["upcoming", "open"].includes(text(shift.status)) && !query.error ? <>
            <Button title="Edit staff roster" disabled={write.busy} onPress={() => openShift(shift)} />
            {[...new Map(shiftDuties(shift).map(duty => [text(duty.partyId), duty])).values()].map(duty => <Button key={text(duty.partyId)}
              title={`Remove ${text(duty.partyName) || "employee"} from this shift`} variant="danger" disabled={write.busy}
              onPress={() => confirmAction("Remove shift assignment?", "This removes only this employee's shift duties. Their attendance punches and other employees' assignments are preserved.", () => {
                void write.save(`/api/shifts/${shift.id}`, { assign: { partyId: duty.partyId, nozzleIds: [] } }, "PATCH").catch(() => { /* useWrite surfaces the server failure. */ });
              })} />)}
          </> : null}
        </DeskCard>) : <Empty text="No shifts in this week. Create a shift using Manage shifts." />}
      </Section>
    </> : null}
  </Screen>;
}
