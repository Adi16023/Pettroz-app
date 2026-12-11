import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { messageOf } from "../../core/api";
import { dateLabel, today } from "../../core/format";
import { useSession } from "../../core/session";
import { Empty, ErrorNotice, Loading, Screen } from "../../ui";
import { HrmsListCard, HrmsPageHeader, HrmsSegmented, HrmsSoftCard, HrmsStatRow, HrmsStatusDot, HrmsTimeline } from "../../ui/hrms-chrome";
import { Text } from "../../ui/typography";
import { colors } from "../../ui/theme";
import { hrms } from "../../ui/hrms-theme";
import {
  addCalendarDays, attendanceDay, attendanceMark, attendanceTotals, monthDays,
  employeeCode, employeeDesignation,
} from "./attendance-calculations";
import { text, useNestedDismiss, type RecordData } from "./shared";
import { useAttendanceData } from "./attendance-reports";
import { AttendanceExport } from "./files";

const crew = (people: RecordData[]) => people.filter(p => (p.role === "staff" || p.role === "manager") && p.active !== false);
const toneOf = (mark: string): "present" | "absent" | "late" | "pending" | "neutral" => {
  if (mark === "Present") return "present";
  if (mark === "Late") return "late";
  if (mark === "Absent") return "absent";
  return "pending";
};

export function RegisterHub() {
  const query = useAttendanceData();
  const { outletId, outlets } = useSession();
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(today());
  const [selectedPerson, setSelectedPerson] = useState<RecordData | null>(null);
  useNestedDismiss(Boolean(selectedPerson), () => setSelectedPerson(null));
  const now = today();
  const days = useMemo(() => { try { return monthDays(month); } catch { return []; } }, [month]);
  const people = crew(query.data?.people ?? []);
  const punches = useMemo(() => query.data?.punches ?? [], [query.data?.punches]);
  const shifts = useMemo(() => query.data?.shifts ?? [], [query.data?.shifts]);
  const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  const calendarCells = useMemo(() => {
    if (!days.length) return [];
    const first = new Date(`${days[0]}T12:00:00`);
    // JS: 0 Sun .. 6 Sat → convert to Mon-start index
    const offset = (first.getDay() + 6) % 7;
    const blanks = Array.from({ length: offset }, (_, i) => ({ key: `b-${i}`, day: "", mark: "—" as const }));
    const cells = days.map(day => {
      const marks = people.map(person => attendanceMark(person.id!, day, punches, shifts, now));
      const mark = day > now ? "—" : marks.includes("Late") ? "Late" : marks.includes("Present") ? "Present" : marks.includes("Absent") ? "Absent" : "—";
      return { key: day, day, mark };
    });
    return [...blanks, ...cells];
  }, [days, people, punches, shifts, now]);

  const dayPeople = people.map(person => {
    const mark = attendanceMark(person.id!, selectedDay, punches, shifts, now);
    const punch = punches.find(p => p.partyId === person.id && attendanceDay(p.checkIn) === selectedDay);
    return { person, mark, punch };
  });

  if (selectedPerson) {
    const totals = attendanceTotals(selectedPerson.id!, days.filter(d => d <= now), punches, shifts, now);
    const dayPunch = punches.find(p => p.partyId === selectedPerson.id && attendanceDay(p.checkIn) === selectedDay);
    return <Screen title="" showHeading={false}>
      <HrmsPageHeader title="Today's Attendance" subtitle={dateLabel(selectedDay)} />
      <HrmsSoftCard style={s.personHero}>
        <Text style={s.personName}>{text(selectedPerson.name)}</Text>
        <Text style={s.personMeta}>{employeeDesignation(selectedPerson)} · {employeeCode(selectedPerson)}</Text>
        <View style={s.pill}><HrmsStatusDot tone={toneOf(attendanceMark(selectedPerson.id!, selectedDay, punches, shifts, now))} /><Text style={s.pillText}>{attendanceMark(selectedPerson.id!, selectedDay, punches, shifts, now)}</Text></View>
      </HrmsSoftCard>
      <HrmsSoftCard>
        <HrmsTimeline items={[
          { key: "in", title: "Check In", time: dayPunch ? new Date(text(dayPunch.checkIn)).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "--:--", meta: dayPunch ? "Recorded" : "No punch", tone: dayPunch ? "present" : "pending" },
          { key: "out", title: "Check Out", time: dayPunch?.checkOut ? new Date(text(dayPunch.checkOut)).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "--:--", meta: dayPunch?.checkOut ? "Recorded" : "Open / absent", tone: dayPunch?.checkOut ? "present" : "pending" },
        ]} />
      </HrmsSoftCard>
      <HrmsStatRow items={[
        { label: "Present", value: String(totals.present), tone: "present" },
        { label: "Absent", value: String(totals.absent), tone: "absent" },
        { label: "Late", value: String(totals.late), tone: "late" },
      ]} />
    </Screen>;
  }

  return <Screen title="" showHeading={false} refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }}>
    <HrmsPageHeader title="Attendance Calendar" subtitle={month} />
    <HrmsSegmented
      value={month}
      options={[
        { value: addCalendarDays(`${month}-01`, -1).slice(0, 7), label: "Prev" },
        { value: month, label: month },
        { value: addCalendarDays(`${month}-28`, 5).slice(0, 7), label: "Next" },
      ]}
      onChange={next => {
        if (next !== month) {
          setMonth(next);
          const first = `${next}-01`;
          setSelectedDay(first <= now ? (next === now.slice(0, 7) ? now : first) : first);
        }
      }}
    />
    <HrmsSoftCard>
      <View style={s.weekHead}>{weekdayLabels.map(label => <Text key={label} style={s.weekHeadText}>{label}</Text>)}</View>
      <View style={s.grid}>
        {calendarCells.map(cell => (
          <Pressable
            key={cell.key}
            disabled={!cell.day}
            onPress={() => cell.day && setSelectedDay(cell.day)}
            style={[s.cell, cell.day === selectedDay && s.cellActive, !cell.day && s.cellEmpty]}
          >
            {cell.day ? <>
              <Text style={[s.cellText, cell.day === selectedDay && s.cellTextActive]}>{Number(cell.day.slice(8))}</Text>
              <HrmsStatusDot tone={toneOf(cell.mark)} />
            </> : null}
          </Pressable>
        ))}
      </View>
      <View style={s.legend}>
        <Legend tone="present" label="Present" />
        <Legend tone="absent" label="Absent" />
        <Legend tone="late" label="Late" />
        <Legend tone="pending" label="Future" />
      </View>
    </HrmsSoftCard>

    <ErrorNotice message={query.error ? messageOf(query.error) : null} retry={() => { void query.refetch(); }} />
    <Text style={s.section}>{dateLabel(selectedDay)}</Text>
    {query.isLoading ? <Loading /> : null}
    <View style={s.list}>
      {dayPeople.map(({ person, mark, punch }) => (
        <HrmsListCard
          key={person.id}
          title={text(person.name)}
          subtitle={punch ? `${new Date(text(punch.checkIn)).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} → ${punch.checkOut ? new Date(text(punch.checkOut)).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "On duty"}` : employeeDesignation(person)}
          badge={mark}
          avatarText={text(person.name)}
          onPress={() => setSelectedPerson(person)}
        />
      ))}
      {!dayPeople.length ? <Empty text="No employees on register." /> : null}
    </View>
    <AttendanceExport
      sheet={{
        title: "Attendance register",
        filename: "attendance-register",
        columns: ["Date", "Employee", "Code", "Designation", "Status"],
        rows: days.filter(day => day <= now).flatMap(day => people.map(person => [
          day, text(person.name), employeeCode(person), employeeDesignation(person), attendanceMark(person.id!, day, punches, shifts, now),
        ])),
      }}
      outlet={outlets.find(o => o.id === outletId)?.name ?? ""}
      disabled={Boolean(query.error)}
    />
  </Screen>;
}

function Legend({ tone, label }: { tone: "present" | "absent" | "late" | "pending"; label: string }) {
  return <View style={s.legendItem}><HrmsStatusDot tone={tone} /><Text style={s.legendText}>{label}</Text></View>;
}

const s = StyleSheet.create({
  weekHead: { flexDirection: "row", marginBottom: 8 },
  weekHeadText: { flex: 1, textAlign: "center", fontSize: 11, color: hrms.muted, fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 12,
  },
  cellActive: { backgroundColor: hrms.soft },
  cellEmpty: { opacity: 0 },
  cellText: { fontSize: 13, fontWeight: "600", color: hrms.ink },
  cellTextActive: { color: colors.secondary },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendText: { fontSize: 12, color: hrms.muted },
  section: { fontSize: 18, fontWeight: "700", color: hrms.ink, marginTop: 8, marginBottom: 4 },
  list: { gap: 10 },
  personHero: { gap: 8 },
  personName: { fontSize: 22, fontWeight: "700", color: hrms.ink },
  personMeta: { fontSize: 13, color: hrms.muted },
  pill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: hrms.iconWash, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  pillText: { fontSize: 12, fontWeight: "700", color: hrms.ink },
});
