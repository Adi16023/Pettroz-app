import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { messageOf, scoped } from "../../core/api";
import { today } from "../../core/format";
import { useResource } from "../../core/query";
import { useSession } from "../../core/session";
import { ErrorNotice, Screen, Skeleton, colors } from "../../ui";
import {
  HrmsListCard, HrmsProgressRing, HrmsQuickGrid, HrmsSoftCard, HrmsStatRow, HrmsWeekStrip,
} from "../../ui/hrms-chrome";
import { hrms, hrmsSurface } from "../../ui/hrms-theme";
import { Icon, type IconName } from "../../ui/icon";
import { Text } from "../../ui/typography";
import {
  addCalendarDays, attendanceDay, attendanceMark, hoursLabel, useNowMs, workedMinutes,
} from "./attendance-calculations";
import { text, type RecordData } from "./shared";
import { useAttendanceNav, type AttendanceIntent, type AttendanceSection } from "./attendance-nav";
import { isTenantRole } from "../../core/roles";

const crewOnly = (row: RecordData) => (row.role === "staff" || row.role === "manager") && row.active !== false;

/** Session-scoped: splash once, then home-shaped skeletons on later cold loads. */
const attendanceHomePrime = { ready: false };

function dayGreeting() {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  if (hour < 12) return "Good Morning,";
  if (hour < 17) return "Good Afternoon,";
  return "Good Evening,";
}

function datePillLabel() {
  const date = new Date(`${today()}T12:00:00+05:30`);
  const weekday = date.toLocaleDateString("en-GB", { weekday: "short", timeZone: "Asia/Kolkata" });
  const day = date.toLocaleDateString("en-GB", { day: "numeric", timeZone: "Asia/Kolkata" });
  const month = date.toLocaleDateString("en-GB", { month: "short", timeZone: "Asia/Kolkata" });
  const year = date.toLocaleDateString("en-GB", { year: "numeric", timeZone: "Asia/Kolkata" });
  return `${weekday}, ${day} ${month} ${year}`;
}

const ACTION_TINT: Record<string, { bg: string; fg: string }> = {
  register: { bg: "#e8f5e9", fg: "#2e7d32" },
  roster: { bg: "#e3f2fd", fg: "#1565c0" },
  shifts: { bg: "#e0f7fa", fg: "#00838f" },
  payroll: { bg: "#fff3e0", fg: "#ef6c00" },
};
const DEFAULT_TINT = { bg: colors.primaryLight, fg: colors.primary };

type HomeTool = { id: string; label: string; icon: IconName; section: AttendanceSection };

/** Primary tools on the home grid — secondary tools live on Profile. */
const HOME_TOOLS: HomeTool[] = [
  { id: "register", label: "Register", icon: "clipboard-list", section: "register" },
  { id: "roster", label: "Weekly roster", icon: "calendar-days", section: "roster" },
  { id: "shifts", label: "Shifts", icon: "timer", section: "shifts" },
  { id: "payroll", label: "Payroll", icon: "wallet", section: "payroll" },
];

export function AttendanceHome() {
  const { user, outletId, refreshIdentity } = useSession();
  const openSection = useAttendanceNav(s => s.open);
  const people = useResource<RecordData[]>(outletId ? scoped("/api/parties", outletId) : null);
  const punches = useResource<RecordData[]>(outletId ? scoped("/api/attendance", outletId) : null);
  const shifts = useResource<RecordData[]>(outletId ? scoped("/api/shifts", outletId) : null);
  const leave = useResource<RecordData[]>(outletId ? scoped("/api/documents?kind=adjustment&category=leave", outletId) : null);

  const now = today();
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addCalendarDays(now, i - 6)), [now]);
  const crew = (people.data ?? []).filter(crewOnly);
  const punchRows = punches.data ?? [];
  const shiftRows = shifts.data ?? [];
  const leaveRows = leave.data ?? [];

  const dayPunches = punchRows.filter(row => attendanceDay(row.checkIn) === now);
  const presentIds = new Set(dayPunches.map(row => row.partyId));
  const onDuty = dayPunches.filter(row => !row.checkOut);
  const nowMs = useNowMs();
  const loggedMinutes = workedMinutes(dayPunches, nowMs);
  const presentCount = presentIds.size;
  const absentCount = Math.max(0, crew.length - presentCount);
  const attendanceRate = crew.length ? presentCount / crew.length : 0;
  const pendingLeave = leaveRows.filter(row => row.status === "pending");
  const onLeaveToday = leaveRows.filter(row =>
    row.status === "approved"
    && text(row.docDate) <= now
    && text(row.dueDate || row.docDate) >= now
  );

  const weekStrip = weekDays.map(day => {
    const marks = crew.map(person => attendanceMark(person.id!, day, punchRows, shiftRows, now));
    const tone = marks.includes("Late") ? "late" as const
      : marks.includes("Present") ? "present" as const
      : day > now ? "pending" as const
      : "absent" as const;
    return {
      key: day,
      label: new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short" }),
      day: String(Number(day.slice(8, 10))),
      tone,
    };
  });

  const loading = people.isLoading || punches.isLoading || shifts.isLoading || leave.isLoading;
  const [primed, setPrimed] = useState(attendanceHomePrime.ready);
  const showBrandSplash = useSession(s => s.showBrandSplash);
  const hideBrandSplash = useSession(s => s.hideBrandSplash);

  if (!primed && !loading) setPrimed(true);
  useEffect(() => {
    if (primed) {
      attendanceHomePrime.ready = true;
      hideBrandSplash();
      return;
    }
    if (!loading) return;
    showBrandSplash();
    return () => { hideBrandSplash(); };
  }, [loading, primed, showBrandSplash, hideBrandSplash]);

  const error = people.error || punches.error || shifts.error || leave.error;
  const reload = () => {
    void people.refetch();
    void punches.refetch();
    void shifts.refetch();
    void leave.refetch();
    void refreshIdentity();
  };

  const stayHere = !isTenantRole(user?.role);

  function go(href: "/attendance" | "/leave" | "/employees") {
    if (!stayHere) router.push(href);
  }

  function openTool(tool: HomeTool) {
    openSection(tool.section);
    go("/attendance");
  }

  function openQuick(section: AttendanceSection, intent: AttendanceIntent, href: "/attendance" | "/leave" | "/employees" = "/attendance") {
    openSection(section, intent);
    go(href);
  }

  if (loading) {
    return (
      <Screen title="Home" showHeading={false}>
        <AttendanceHomeSkeleton />
      </Screen>
    );
  }

  return (
    <Screen
      title="Home"
      showHeading={false}
      refreshing={people.isRefetching || punches.isRefetching || shifts.isRefetching || leave.isRefetching}
      onRefresh={reload}
    >
      {user ? <View style={s.greetingRow}>
        <View style={s.greetingText}>
          <Text style={s.hello}>{dayGreeting()}</Text>
          <Text numberOfLines={1} style={s.userName}>{user.name}</Text>
        </View>
        <View style={s.datePill}>
          <Icon name="calendar-days" size={14} color={colors.secondary} />
          <Text style={s.dateText}>{datePillLabel()}</Text>
        </View>
      </View> : null}

      <ErrorNotice message={error ? messageOf(error) : null} retry={reload} />

      <HrmsSoftCard style={s.snapshot}>
        <View style={s.snapshotRow}>
          <HrmsProgressRing
            progress={attendanceRate || (onDuty.length ? 0.65 : 0.15)}
            label={`${Math.round(attendanceRate * 100)}%`}
            color={colors.primary}
          />
          <View style={s.flex}>
            <Text style={s.snapshotEyebrow}>Today’s workforce</Text>
            <Text style={s.snapshotTitle}>
              {onDuty.length ? `${onDuty.length} on duty` : dayPunches.length ? "All checked out" : "No punches yet"}
            </Text>
            <Text style={s.snapshotMeta}>
              {hoursLabel(loggedMinutes)} logged · {crew.length} employees
            </Text>
          </View>
        </View>
      </HrmsSoftCard>

      <HrmsStatRow items={[
        { label: "Present", value: String(presentCount), tone: "present" },
        { label: "On duty", value: String(onDuty.length), tone: "late" },
        { label: "Absent", value: String(absentCount), tone: "absent" },
      ]} />

      <Pressable
        accessibilityRole="button"
        onPress={() => { openSection("records"); router.push("/attendance"); }}
        style={({ pressed }) => [s.cta, pressed && s.ctaPressed]}
      >
        <View style={s.ctaGlow} pointerEvents="none" />
        <View style={s.ctaOrb} pointerEvents="none" />
        <View style={s.ctaIconSkew}>
          <View style={s.ctaIconFace}>
            <Icon name="user-check" size={22} color="#FFFFFF" />
          </View>
        </View>
        <View style={s.flex}>
          <Text style={s.ctaTitle}>Open attendance</Text>
          <Text style={s.ctaSub}>Review today’s punches, check people out, or add a desk entry.</Text>
        </View>
        <View style={s.ctaArrow}>
          <Icon name="arrow-forward" size={16} color="#FFFFFF" />
        </View>
      </Pressable>

      <View style={s.grid}>
        {HOME_TOOLS.map(tool => {
          const tint = ACTION_TINT[tool.id] ?? DEFAULT_TINT;
          return (
            <Pressable
              key={tool.id}
              accessibilityRole="button"
              onPress={() => openTool(tool)}
              style={({ pressed }) => [s.tile, pressed && { opacity: 0.7 }]}
            >
              <View style={[s.tileIcon, { backgroundColor: tint.bg }]}>
                <Icon name={tool.icon} size={24} color={tint.fg} />
              </View>
              <Text numberOfLines={2} style={s.tileLabel}>{tool.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={s.sectionTitle}>Quick actions</Text>
      <HrmsQuickGrid items={[
        { key: "mark", label: "Mark attendance", icon: "user-check", onPress: () => openQuick("records", "create-punch") },
        { key: "employee", label: "Add employee", icon: "users", onPress: () => openQuick("employees", "create-employee", "/employees") },
        { key: "leave", label: "Apply leave", icon: "calendar-days", onPress: () => openQuick("leave", "create-leave", "/leave") },
        { key: "query", label: "Add query", icon: "scroll-text", onPress: () => openQuick("queries", "create-query") },
        { key: "advance", label: "Create advance", icon: "wallet", onPress: () => openQuick("payroll", "create-advance") },
        { key: "reports", label: "Export reports", icon: "download-outline", onPress: () => { openSection("reports"); router.push("/attendance"); } },
      ]} />

      <HrmsSoftCard>
        <Text style={s.sectionTitle}>This week</Text>
        <HrmsWeekStrip days={weekStrip} selected={now} onSelect={() => { openSection("register"); go("/attendance"); }} />
      </HrmsSoftCard>

      <HrmsListCard
        title={pendingLeave.length ? `${pendingLeave.length} leave awaiting approval` : "No leave waiting"}
        subtitle={onLeaveToday.length ? `${onLeaveToday.length} approved leave covering today` : "Team leave queue is clear for today"}
        icon="calendar-days"
        badge={pendingLeave.length ? "Review" : undefined}
        onPress={() => { if (stayHere) openSection("leave"); else router.push("/leave"); }}
      />
      {stayHere ? <>
        <HrmsListCard
          title="Employees"
          subtitle="Workforce directory and profiles"
          icon="users"
          onPress={() => openSection("employees")}
        />
        <HrmsListCard
          title="Queries"
          subtitle="Attendance queries and regularizations"
          icon="scroll-text"
          onPress={() => openSection("queries")}
        />
        <HrmsListCard
          title="Attendance settings"
          subtitle="Business profile, policies and preferences"
          icon="settings-outline"
          onPress={() => openSection("settings")}
        />
      </> : null}
    </Screen>
  );
}

/** Mirrors greeting → snapshot → stats → CTA → tools → quick actions → week → leave. */
function AttendanceHomeSkeleton() {
  return (
    <View accessibilityLabel="Loading home" style={sk.root}>
      <View style={s.greetingRow}>
        <View style={[s.greetingText, sk.gap6]}>
          <Skeleton height={14} width="38%" />
          <Skeleton height={24} width="58%" radius={10} />
        </View>
        <Skeleton height={32} width={118} radius={999} />
      </View>

      <View style={sk.card}>
        <View style={s.snapshotRow}>
          <Skeleton height={96} width={96} radius={48} />
          <View style={[s.flex, sk.gap8]}>
            <Skeleton height={12} width="42%" />
            <Skeleton height={20} width="70%" />
            <Skeleton height={14} width="55%" />
          </View>
        </View>
      </View>

      <View style={sk.statRow}>
        {[0, 1, 2].map(key => (
          <View key={key} style={sk.statChip}>
            <Skeleton height={22} width="70%" radius={999} />
            <Skeleton height={18} width="36%" />
          </View>
        ))}
      </View>

      <View style={sk.cta}>
        <Skeleton height={52} width={52} radius={16} style={{ backgroundColor: "#ffffff22" }} />
        <View style={[s.flex, sk.gap8]}>
          <Skeleton height={16} width="48%" style={{ backgroundColor: "#ffffff33" }} />
          <Skeleton height={12} width="78%" style={{ backgroundColor: "#ffffff22" }} />
        </View>
        <Skeleton height={34} width={34} radius={17} style={{ backgroundColor: "#ffffff22" }} />
      </View>

      <View style={s.grid}>
        {[0, 1, 2, 3].map(key => (
          <View key={key} style={s.tile}>
            <Skeleton height={48} width={48} radius={24} />
            <Skeleton height={12} width="72%" />
          </View>
        ))}
      </View>

      <Skeleton height={16} width="34%" style={{ marginBottom: 2 }} />
      <View style={sk.quickGrid}>
        {[0, 1, 2, 3, 4, 5].map(key => (
          <View key={key} style={sk.quickTile}>
            <Skeleton height={42} width={42} radius={14} />
            <Skeleton height={14} width="68%" />
          </View>
        ))}
      </View>

      <View style={sk.card}>
        <Skeleton height={16} width="28%" style={{ marginBottom: 4 }} />
        <View style={sk.weekStrip}>
          {[0, 1, 2, 3, 4, 5, 6].map(key => (
            <View key={key} style={sk.weekDay}>
              <Skeleton height={10} width="70%" />
              <Skeleton height={16} width="50%" />
              <Skeleton height={8} width={8} radius={4} />
            </View>
          ))}
        </View>
      </View>

      <View style={sk.listCard}>
        <Skeleton height={42} width={42} radius={14} />
        <View style={[s.flex, sk.gap8]}>
          <Skeleton height={16} width="72%" />
          <Skeleton height={12} width="88%" />
        </View>
      </View>
    </View>
  );
}

const sk = StyleSheet.create({
  root: { gap: 12, paddingBottom: 8 },
  gap6: { gap: 6 },
  gap8: { gap: 8 },
  card: { ...hrmsSurface, padding: 16, gap: 12 },
  statRow: { flexDirection: "row", gap: 8 },
  statChip: { ...hrmsSurface, flex: 1, padding: 12, gap: 10 },
  cta: {
    backgroundColor: colors.secondary, borderRadius: 20,
    paddingVertical: 18, paddingHorizontal: 16,
    flexDirection: "row", alignItems: "center", gap: 14,
  },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  quickTile: {
    ...hrmsSurface, width: "47%", flexGrow: 1, minWidth: 140, padding: 14, gap: 10,
  },
  weekStrip: { flexDirection: "row", gap: 8 },
  weekDay: {
    flex: 1, alignItems: "center", gap: 6, paddingVertical: 10,
    borderRadius: 16, backgroundColor: hrms.surface,
  },
  listCard: {
    ...hrmsSurface, paddingHorizontal: 14, paddingVertical: 14,
    flexDirection: "row", alignItems: "center", gap: 12,
  },
});

const s = StyleSheet.create({
  flex: { flex: 1 },
  greetingRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  greetingText: { flex: 1, minWidth: 0, gap: 1 },
  hello: { fontSize: 15, fontWeight: "500", color: colors.secondary },
  userName: { fontSize: 22, fontWeight: "700", color: colors.secondary, letterSpacing: -0.4 },
  datePill: {
    flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2,
    backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 8,
  },
  dateText: { fontSize: 12, fontWeight: "600", color: colors.secondary },
  snapshot: { marginTop: 4 },
  snapshotRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  snapshotEyebrow: { fontSize: 12, fontWeight: "600", color: colors.muted, textTransform: "uppercase", letterSpacing: 0.4 },
  snapshotTitle: { marginTop: 2, fontSize: 18, fontWeight: "700", color: colors.ink, letterSpacing: -0.3 },
  snapshotMeta: { marginTop: 4, fontSize: 13, lineHeight: 18, color: colors.muted },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: colors.ink, marginBottom: 10 },
  cta: {
    position: "relative", overflow: "hidden",
    backgroundColor: colors.secondary, borderRadius: 20,
    paddingVertical: 18, paddingHorizontal: 16,
    flexDirection: "row", alignItems: "center", gap: 14,
    borderWidth: 1, borderColor: "#ffffff14",
    shadowColor: "#1a1c29", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.28, shadowRadius: 18, elevation: 6,
  },
  ctaPressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  ctaGlow: {
    position: "absolute", top: -36, right: -28, width: 120, height: 120, borderRadius: 60,
    backgroundColor: colors.primary, opacity: 0.22,
  },
  ctaOrb: {
    position: "absolute", bottom: -40, left: 48, width: 90, height: 90, borderRadius: 45,
    backgroundColor: "#ffffff", opacity: 0.06,
  },
  ctaIconSkew: {
    width: 52, height: 52, borderRadius: 16, backgroundColor: colors.primary,
    transform: [{ rotate: "-12deg" }],
    shadowColor: colors.primary, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.45, shadowRadius: 12, elevation: 4,
    justifyContent: "center", alignItems: "center",
  },
  ctaIconFace: { transform: [{ rotate: "12deg" }], justifyContent: "center", alignItems: "center" },
  ctaTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "700", letterSpacing: -0.2 },
  ctaSub: { color: "#ffffffb3", fontSize: 12, lineHeight: 16, marginTop: 3 },
  ctaArrow: {
    width: 34, height: 34, borderRadius: 17, backgroundColor: "#ffffff18",
    borderWidth: 1, borderColor: "#ffffff22",
    justifyContent: "center", alignItems: "center",
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  tile: {
    width: "25%", alignItems: "center", gap: 8, paddingHorizontal: 4, paddingVertical: 10,
  },
  tileIcon: { width: 48, height: 48, borderRadius: 24, justifyContent: "center", alignItems: "center" },
  tileLabel: { minHeight: 32, fontSize: 12, lineHeight: 16, color: colors.ink, textAlign: "center", fontWeight: "500" },
});
