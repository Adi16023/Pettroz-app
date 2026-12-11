import React, { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../core/api";
import { today } from "../../core/format";
import { useSession } from "../../core/session";
import { Empty, ErrorNotice, Loading, Screen } from "../../ui";
import { HrmsListCard, HrmsPageHeader, HrmsProgressRing, HrmsSegmented, HrmsSoftCard, HrmsStatRow } from "../../ui/hrms-chrome";
import { Text } from "../../ui/typography";
import { colors } from "../../ui/theme";
import { hrms } from "../../ui/hrms-theme";
import {
  addCalendarDays, attendanceDay, attendanceTotals, employeeCode, employeeDesignation, hoursLabel,
  leaveBalance, monthDays, workedMinutes,
} from "./attendance-calculations";
import { object, text, type RecordData } from "./shared";
import { useAttendanceData } from "./attendance-reports";
import { AttendanceExport } from "./files";

const crew = (people: RecordData[]) => people.filter(p => (p.role === "staff" || p.role === "manager") && p.active !== false);

export function ReportsHub() {
  const query = useAttendanceData();
  const { outletId, outlets } = useSession();
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [tab, setTab] = useState<"overview" | "people" | "leave">("overview");
  const now = today();
  const days = useMemo(() => { try { return monthDays(month).filter(day => day <= now); } catch { return []; } }, [month, now]);
  const people = crew(query.data?.people ?? []);
  const punches = useMemo(() => query.data?.punches ?? [], [query.data?.punches]);
  const shifts = useMemo(() => query.data?.shifts ?? [], [query.data?.shifts]);
  const leaveDocs = (query.data?.documents ?? []).filter(doc => text(doc.category) === "leave" || text(doc.kind) === "adjustment");
  const entitlementRaw = object(object(object(object(query.data?.dealer?.prefs).attendance).leave).fields)["Annual entitlement (days)"];
  const entitlement = Number(Array.isArray(entitlementRaw) ? entitlementRaw[0] : entitlementRaw) || 12;

  const totals = useMemo(() => {
    let present = 0, late = 0, absent = 0;
    for (const person of people) {
      const t = attendanceTotals(person.id!, days, punches, shifts, now);
      present += t.present;
      late += t.late;
      absent += t.absent;
    }
    const minutes = people.reduce((sum, person) => {
      const entries = punches.filter(p => p.partyId === person.id && days.includes(attendanceDay(p.checkIn)));
      return sum + workedMinutes(entries, query.dataUpdatedAt);
    }, 0);
    const elapsed = present + late + absent;
    return { present, late, absent, minutes, rate: elapsed ? (present + late) / elapsed : 0, elapsed };
  }, [people, days, punches, shifts, now, query.dataUpdatedAt]);

  const peopleRows = people.map(person => {
    const t = attendanceTotals(person.id!, days, punches, shifts, now);
    const entries = punches.filter(p => p.partyId === person.id && days.includes(attendanceDay(p.checkIn)));
    return { person, totals: t, hours: hoursLabel(workedMinutes(entries, query.dataUpdatedAt)) };
  });

  return <Screen title="" showHeading={false} refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }}>
    <HrmsPageHeader title="Monthly Attendance" subtitle={month} />
    <HrmsSegmented
      value={month}
      options={[
        { value: addCalendarDays(`${month}-01`, -1).slice(0, 7), label: "Prev" },
        { value: month, label: month },
        { value: addCalendarDays(`${month}-28`, 5).slice(0, 7), label: "Next" },
      ]}
      onChange={setMonth}
    />
    <HrmsSegmented
      value={tab}
      options={[
        { value: "overview", label: "Overview" },
        { value: "people", label: "People" },
        { value: "leave", label: "Leave" },
      ]}
      onChange={next => setTab(next as typeof tab)}
    />

    <ErrorNotice message={query.error ? messageOf(query.error) : null} retry={() => { void query.refetch(); }} />
    {query.isLoading ? <Loading /> : null}

    {tab === "overview" ? <>
      <HrmsStatRow items={[
        { label: "Present", value: `${totals.present}d`, tone: "present" },
        { label: "Absent", value: `${totals.absent}d`, tone: "absent" },
        { label: "Late", value: `${totals.late}d`, tone: "late" },
      ]} />
      <HrmsSoftCard style={s.centerCard}>
        <HrmsProgressRing progress={totals.rate} label={`${Math.round(totals.rate * 100)}%`} size={120} color={colors.success} />
        <Text style={s.centerTitle}>Present days</Text>
        <Text style={s.centerMeta}>Across {people.length} employees this month</Text>
      </HrmsSoftCard>
      <HrmsSoftCard>
        <Info label="Total working marks" value={String(totals.elapsed)} />
        <Info label="Total work hours" value={hoursLabel(totals.minutes)} />
        <Info label="Average hours / person" value={people.length ? hoursLabel(Math.round(totals.minutes / people.length)) : "—"} />
      </HrmsSoftCard>
      <HrmsSoftCard style={s.motivate}>
        <Text style={s.motivateText}>
          {Math.round(totals.rate * 100)}% attendance this month. Keep tracking desk punches daily.
        </Text>
      </HrmsSoftCard>
    </> : null}

    {tab === "people" ? <View style={s.list}>
      {peopleRows.map(({ person, totals: t, hours }) => (
        <HrmsListCard
          key={person.id}
          title={text(person.name)}
          subtitle={`${employeeCode(person)} · ${employeeDesignation(person)}`}
          meta={`${t.present}P · ${t.late}L · ${t.absent}A · ${hours}`}
          badge={t.rate}
          avatarText={text(person.name)}
        />
      ))}
      {!peopleRows.length ? <Empty text="No employees in report." /> : null}
    </View> : null}

    {tab === "leave" ? <View style={s.list}>
      {people.filter(p => p.role === "staff").map(person => {
        const balance = leaveBalance(person.id!, month.slice(0, 4), leaveDocs, entitlement);
        return <HrmsListCard
          key={person.id}
          title={text(person.name)}
          subtitle={`${balance.remaining} remaining of ${balance.entitlement}`}
          meta={`${balance.used} approved days used in ${month.slice(0, 4)}`}
          badge={`${balance.remaining}`}
          avatarText={text(person.name)}
        />;
      })}
      {!people.filter(p => p.role === "staff").length ? <Empty text="No leave balances." /> : null}
    </View> : null}

    <AttendanceExport
      sheet={{
        title: "Workforce attendance",
        filename: "workforce-attendance",
        columns: ["Employee", "Code", "Designation", "Present", "Late", "Absent", "Rate", "Hours"],
        rows: peopleRows.map(({ person, totals: t, hours }) => [
          text(person.name), employeeCode(person), employeeDesignation(person), t.present, t.late, t.absent, t.rate, hours,
        ]),
      }}
      outlet={outlets.find(o => o.id === outletId)?.name ?? ""}
      disabled={Boolean(query.error)}
    />
  </Screen>;
}

function Info({ label, value }: { label: string; value: string }) {
  return <View style={s.info}>
    <Text style={s.infoLabel}>{label}</Text>
    <Text style={s.infoValue}>{value}</Text>
  </View>;
}

const s = StyleSheet.create({
  centerCard: { alignItems: "center", gap: 8, paddingVertical: 22 },
  centerTitle: { fontSize: 18, fontWeight: "700", color: hrms.ink },
  centerMeta: { fontSize: 13, color: hrms.muted },
  list: { gap: 10 },
  motivate: { backgroundColor: hrms.soft },
  motivateText: { fontSize: 14, lineHeight: 20, color: hrms.ink, fontWeight: "600" },
  info: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: hrms.border },
  infoLabel: { fontSize: 14, color: hrms.muted },
  infoValue: { fontSize: 14, fontWeight: "700", color: hrms.ink },
});
