import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useSession } from "../../core/session";
import { Screen } from "../../ui";
import { Icon, type IconName } from "../../ui/icon";
import { Text } from "../../ui/typography";
import { hrms, hrmsSurface } from "../../ui/hrms-theme";
import { HrmsPageHeader } from "../../ui/hrms-chrome";
import { useAttendanceNav, type AttendanceSection } from "./attendance-nav";

const ITEMS: { section: AttendanceSection; label: string; hint: string; icon: IconName }[] = [
  { section: "employees", label: "Employees", hint: "Workforce directory and profiles", icon: "users" },
  { section: "register", label: "Register", hint: "Daily attendance register", icon: "clipboard-list" },
  { section: "shifts", label: "Shifts", hint: "Shift templates and assignments", icon: "timer" },
  { section: "roster", label: "Weekly roster", hint: "Plan the week ahead", icon: "calendar-days" },
  { section: "payroll", label: "Payroll", hint: "Payslips and salary history", icon: "wallet" },
  { section: "queries", label: "Regularize / Queries", hint: "Fix missing punches and staff queries", icon: "scroll-text" },
  { section: "reports", label: "Reports", hint: "Monthly attendance stats and exports", icon: "download-outline" },
  { section: "settings", label: "Settings", hint: "Business profile and policies", icon: "settings-outline" },
];

export function AttendanceMore() {
  const user = useSession(s => s.user);
  const open = useAttendanceNav(s => s.open);
  return (
    <Screen title="" showHeading={false}>
      <HrmsPageHeader title="More" subtitle="Everything else in your attendance workspace" />
      <View style={s.list}>
        {ITEMS.map(item => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            onPress={() => {
              open(item.section);
              router.push("/attendance");
            }}
            style={({ pressed }) => [s.row, pressed && { opacity: 0.75 }]}
          >
            <View style={s.icon}><Icon name={item.icon} size={20} color={hrms.ink} /></View>
            <View style={s.flex}>
              <Text style={s.label}>{item.label}</Text>
              <Text style={s.hint}>{item.hint}</Text>
            </View>
            <Icon name="chevron-forward" size={18} color={hrms.muted} />
          </Pressable>
        ))}
      </View>
      <Text style={s.footer}>{user?.businessName || "Attendance workspace"}</Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  list: { gap: 10 },
  row: {
    ...hrmsSurface, flexDirection: "row", alignItems: "center", gap: 12, padding: 14,
  },
  icon: {
    width: 42, height: 42, borderRadius: 14, backgroundColor: hrms.iconWash, alignItems: "center", justifyContent: "center",
  },
  flex: { flex: 1 },
  label: { fontSize: 16, fontWeight: "700", color: hrms.ink },
  hint: { fontSize: 13, color: hrms.muted, marginTop: 2 },
  footer: { marginTop: 18, textAlign: "center", color: hrms.taupe, fontSize: 12 },
});
