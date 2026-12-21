import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api, messageOf, scoped } from "../../core/api";
import { dateLabel, today } from "../../core/format";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { Button, Empty, ErrorNotice, Loading, Screen } from "../../ui";
import {
  HrmsCta, HrmsListCard, HrmsPageHeader, HrmsProgressRing, HrmsQuickGrid, HrmsSearch, HrmsSegmented,
  HrmsSoftCard, HrmsStatRow, HrmsTimeline, HrmsWeekStrip,
} from "../../ui/hrms-chrome";
import { Text } from "../../ui/typography";
import { colors } from "../../ui/theme";
import { hrms } from "../../ui/hrms-theme";
import {
  addCalendarDays, attendanceDay, attendanceMark, attendanceTotals, completedMinutes, hoursLabel,
  monthDays, useNowMs, workedMinutes,
} from "./attendance-calculations";
import { confirmAction, Editor, field, text, useNestedDismiss, type RecordData } from "./shared";
import { localDateTime, punchTime } from "./model";
import { useAttendanceNav } from "./attendance-nav";
import { PumpLocationCard } from "./attendance-map";
import { SelfCheckInCard } from "./self-check-in";

const crewOnly = (row: RecordData) => (row.role === "staff" || row.role === "manager") && row.active !== false;
const clock = (value: unknown) => {
  const d = new Date(text(value));
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
};
const weekday = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short" });
const dayNum = (day: string) => String(Number(day.slice(8, 10)));
type Mode = "today" | "week" | "month";

export function AttendanceDesk({ onFormOpenChange }: { onFormOpenChange?: (open: boolean) => void }) {
  const { outletId } = useSession();
  const people = useResource<RecordData[]>(outletId ? scoped("/api/parties", outletId) : null);
  const punches = useResource<RecordData[]>(outletId ? scoped("/api/attendance", outletId) : null);
  const shifts = useResource<RecordData[]>(outletId ? scoped("/api/shifts", outletId) : null);
  const [mode, setMode] = useState<Mode>("today");
  const [selectedDay, setSelectedDay] = useState(today());
  const [selectedPunch, setSelectedPunch] = useState<RecordData | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const write = useWrite();
  const openNav = useAttendanceNav(s => s.open);
  const intent = useAttendanceNav(s => s.intent);
  const clearIntent = useAttendanceNav(s => s.clearIntent);
  const [seenIntent, setSeenIntent] = useState<string | null>(null);
  if (intent !== seenIntent) {
    setSeenIntent(intent);
    if (intent === "create-punch") setCreating(true);
  }
  useEffect(() => {
    if (intent === "create-punch") clearIntent();
  }, [intent, clearIntent]);
  const crew = (people.data ?? []).filter(crewOnly);
  const punchRows = useMemo(() => punches.data ?? [], [punches.data]);
  const shiftRows = useMemo(() => shifts.data ?? [], [shifts.data]);
  const nowMs = useNowMs();
  const now = today();
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addCalendarDays(now, i - 6)), [now]);
  const month = now.slice(0, 7);
  const monthDayList = useMemo(() => { try { return monthDays(month); } catch { return []; } }, [month]);

  const dayPunches = punchRows.filter(row => attendanceDay(row.checkIn) === selectedDay);
  const onDuty = dayPunches.filter(row => !row.checkOut);
  const openMinutes = workedMinutes(dayPunches, nowMs);
  const doneMinutes = completedMinutes(dayPunches.filter(row => row.checkOut));
  const workforceTotals = useMemo(() => {
    const days = mode === "month" ? monthDayList.filter(d => d <= now) : mode === "week" ? weekDays.filter(d => d <= now) : [now];
    let present = 0, late = 0, absent = 0;
    for (const person of crew) {
      const totals = attendanceTotals(person.id!, days, punchRows, shiftRows, now);
      present += totals.present;
      late += totals.late;
      absent += totals.absent;
    }
    return { present, late, absent, rate: present + late + absent ? (present + late) / (present + late + absent) : 0 };
  }, [crew, mode, monthDayList, weekDays, punchRows, shiftRows, now]);

  const filteredPeople = crew.filter(person => {
    const hay = `${text(person.name)} ${text(person.designation)} ${text(person.phone)}`.toLowerCase();
    return hay.includes(search.toLowerCase());
  });

  const reload = () => { void people.refetch(); void punches.refetch(); void shifts.refetch(); };
  const error = people.error || punches.error || shifts.error || write.error;

  async function checkOut(punch: RecordData) {
    const at = new Date().toISOString();
    if (Date.parse(at) <= Date.parse(text(punch.checkIn))) throw new Error("Check out must be after check in.");
    await write.save(`/api/attendance/${punch.id}`, { checkOut: true, at }, "PATCH");
    setSelectedPunch(null);
    reload();
  }

  const dismissPunch = () => setSelectedPunch(null);
  useNestedDismiss(Boolean(selectedPunch) && !creating, dismissPunch);

  if (creating) {
    onFormOpenChange?.(true);
    return <Editor
      title="Add desk punch"
      initial={{ partyId: "", at: localDateTime() }}
      fields={[
        field("partyId", "Employee", { required: true, options: [{ value: "", label: "Choose employee" }, ...crew.map(p => ({ value: p.id!, label: text(p.name) }))] }),
        field("at", "Check-in date and time", { required: true, kind: "datetime" }),
      ]}
      busy={write.busy}
      error={write.error}
      onClose={() => { setCreating(false); onFormOpenChange?.(false); write.clearError(); }}
      onSave={async draft => {
        const at = punchTime(draft.at);
        const existing = await api<RecordData[]>(scoped(`/api/attendance?partyId=${encodeURIComponent(text(draft.partyId))}`, outletId));
        const current = existing.find(row => attendanceDay(row.checkIn) === attendanceDay(at));
        if (current) await write.save(`/api/attendance/${current.id}`, { checkIn: true, at }, "PATCH");
        else await write.save("/api/attendance", { outletId, partyId: draft.partyId, manual: true, at });
        setCreating(false);
        onFormOpenChange?.(false);
        reload();
      }}
    />;
  }

  if (selectedPunch) {
    onFormOpenChange?.(false);
    const person = crew.find(p => p.id === selectedPunch.partyId);
    return <Screen title="" showHeading={false} refreshing={punches.isRefetching} onRefresh={reload}>
      <HrmsPageHeader
        title="Clock In / Clock Out"
        subtitle={dateLabel(attendanceDay(selectedPunch.checkIn))}
        action={undefined}
      />
      <HrmsSoftCard style={s.hero}>
        <View style={s.heroRow}>
          <HrmsProgressRing
            progress={selectedPunch.checkOut ? 1 : Math.min(1, workedMinutes([selectedPunch], nowMs) / (8 * 60))}
            label={selectedPunch.checkOut ? "Done" : "On duty"}
            color={colors.primary}
          />
          <View style={s.flex}>
            <Text style={s.heroName}>{text(selectedPunch.partyName || person?.name)}</Text>
            <Text style={s.heroMeta}>{text(person?.designation || person?.staffType || "Employee")}</Text>
            <Text style={s.heroTime}>Checked in {clock(selectedPunch.checkIn)}</Text>
          </View>
        </View>
      </HrmsSoftCard>
      <HrmsStatRow items={[
        { label: "Work hours", value: hoursLabel(selectedPunch.checkOut ? completedMinutes([selectedPunch]) : workedMinutes([selectedPunch], nowMs)), tone: "present" },
        { label: "Status", value: selectedPunch.checkOut ? "Checked out" : "On duty", tone: selectedPunch.checkOut ? "neutral" : "late" },
      ]} />
      <HrmsSoftCard>
        <Text style={s.sectionTitle}>Activity log</Text>
        <HrmsTimeline items={[
          { key: "in", title: "Check In", time: clock(selectedPunch.checkIn), meta: "Recorded", tone: "present" },
          { key: "out", title: "Check Out", time: selectedPunch.checkOut ? clock(selectedPunch.checkOut) : "--:--", meta: selectedPunch.checkOut ? "Recorded" : "Not yet checked out", tone: selectedPunch.checkOut ? "present" : "pending" },
        ]} />
      </HrmsSoftCard>
      <PumpLocationCard punch={selectedPunch} />
      <ErrorNotice message={write.error} />
      {!selectedPunch.checkOut ? <HrmsCta title="Check Out" busy={write.busy} onPress={() => confirmAction("Check out employee?", "Record the current time as check-out.", () => { void checkOut(selectedPunch).catch(() => undefined); }, false)} /> : null}
    </Screen>;
  }

  return <Screen title="" showHeading={false} refreshing={punches.isRefetching || people.isRefetching} onRefresh={reload}>
    <HrmsPageHeader title="Attendance" subtitle={dateLabel(selectedDay)} action={<Button title="Add" onPress={() => setCreating(true)} />} />
    <HrmsSegmented
      value={mode}
      options={[{ value: "today", label: "Today" }, { value: "week", label: "This Week" }, { value: "month", label: "This Month" }]}
      onChange={next => {
        setMode(next as Mode);
        if (next === "today") setSelectedDay(now);
      }}
    />

    <HrmsSoftCard style={s.hero}>
      <View style={s.heroRow}>
        <HrmsProgressRing progress={workforceTotals.rate || (onDuty.length ? 0.65 : 0.2)} label={`${Math.round((workforceTotals.rate || 0) * 100) || (dayPunches.length ? Math.round(dayPunches.length / Math.max(crew.length, 1) * 100) : 0)}%`} />
        <View style={s.flex}>
          <Text style={s.heroEyebrow}>{mode === "today" ? "Today's workforce" : mode === "week" ? "This week" : "This month"}</Text>
          <Text style={s.heroName}>{onDuty.length ? `${onDuty.length} on duty` : dayPunches.length ? "All checked out" : "No punches yet"}</Text>
          <Text style={s.heroMeta}>{hoursLabel(openMinutes || doneMinutes)} logged · {crew.length} employees</Text>
        </View>
      </View>
      {onDuty[0] ? <HrmsCta title={`Check Out · ${text(onDuty[0].partyName)}`} busy={write.busy} onPress={() => confirmAction("Check out employee?", "Record the current time as check-out.", () => { void checkOut(onDuty[0]).catch(() => undefined); }, false)} /> : <HrmsCta title="Add desk punch" onPress={() => setCreating(true)} />}
    </HrmsSoftCard>

    <HrmsQuickGrid items={[
      { key: "logs", label: "Logs", icon: "clipboard-list", onPress: () => setMode("today") },
      { key: "regularize", label: "Regularize", icon: "scroll-text", onPress: () => openNav("queries") },
      { key: "register", label: "Register", icon: "calendar-days", onPress: () => openNav("register") },
      { key: "reports", label: "Reports", icon: "download-outline", onPress: () => openNav("reports") },
    ]} />

    {mode !== "today" ? <HrmsSoftCard>
      <Text style={s.sectionTitle}>{mode === "week" ? "This week" : "Month overview"}</Text>
      {mode === "week" ? <HrmsWeekStrip
        days={weekDays.map(day => {
          const marks = crew.map(person => attendanceMark(person.id!, day, punchRows, shiftRows, now));
          const tone = marks.includes("Late") ? "late" : marks.includes("Present") ? "present" : day > now ? "pending" : "absent";
          return { key: day, label: weekday(day), day: dayNum(day), tone };
        })}
        selected={selectedDay}
        onSelect={setSelectedDay}
      /> : <HrmsStatRow items={[
        { label: "Present", value: String(workforceTotals.present), tone: "present" },
        { label: "Absent", value: String(workforceTotals.absent), tone: "absent" },
        { label: "Late", value: String(workforceTotals.late), tone: "late" },
      ]} />}
    </HrmsSoftCard> : <HrmsStatRow items={[
      { label: "Present", value: String(new Set(dayPunches.map(r => r.partyId)).size), tone: "present" },
      { label: "On duty", value: String(onDuty.length), tone: "late" },
      { label: "Absent", value: String(Math.max(0, crew.length - new Set(dayPunches.map(r => r.partyId)).size)), tone: "absent" },
    ]} />}

    <SelfCheckInCard />
    <PumpLocationCard />
    <ErrorNotice message={error ? messageOf(error) : null} retry={reload} />
    <HrmsSearch value={search} onChangeText={setSearch} placeholder="Search employees" />
    {people.isLoading || punches.isLoading ? <Loading /> : null}
    <View style={s.list}>
      {filteredPeople.map(person => {
        const punch = dayPunches.find(row => row.partyId === person.id);
        const mark = attendanceMark(person.id!, selectedDay, punchRows, shiftRows, now);
        return <HrmsListCard
          key={person.id}
          title={text(person.name)}
          subtitle={punch ? `${clock(punch.checkIn)} → ${punch.checkOut ? clock(punch.checkOut) : "On duty"}` : text(person.designation || person.staffType || "Employee")}
          badge={punch ? (punch.checkOut ? "Out" : "In") : mark}
          avatarText={text(person.name)}
          onPress={() => punch ? setSelectedPunch(punch) : setCreating(true)}
        />;
      })}
      {!filteredPeople.length ? <Empty text="No employees to show." /> : null}
    </View>
  </Screen>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  hero: { gap: 16 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  heroEyebrow: { fontSize: 12, color: hrms.muted, fontWeight: "600" },
  heroName: { fontSize: 20, fontWeight: "700", color: hrms.ink, marginTop: 2 },
  heroMeta: { fontSize: 13, color: hrms.muted, marginTop: 4 },
  heroTime: { fontSize: 14, fontWeight: "600", color: hrms.ink, marginTop: 6 },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: hrms.ink, marginBottom: 8 },
  list: { gap: 10 },
});
