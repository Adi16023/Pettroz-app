import React from "react";
import { Alert, Platform, Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useSession } from "../../core/session";
import { roleLabel } from "../../core/navigation";
import { Screen, colors } from "../../ui";
import { Icon, type IconName } from "../../ui/icon";
import { Text } from "../../ui/typography";
import { HrmsPageHeader, HrmsSoftCard } from "../../ui/hrms-chrome";
import { useAttendanceNav } from "./attendance-nav";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "A";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AttendanceProfile() {
  const { user, logout } = useSession();
  const open = useAttendanceNav(s => s.open);
  if (!user) return null;

  function signOut() {
    if (Platform.OS === "web") {
      if (window.confirm("Sign out?")) void logout();
      return;
    }
    Alert.alert("Sign out?", "You can sign back in using your existing account.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => { void logout(); } },
    ]);
  }

  const links: { label: string; hint: string; icon: IconName; onPress: () => void }[] = [
    {
      label: "Queries",
      hint: "Staff attendance queries and regularizations",
      icon: "scroll-text",
      onPress: () => { open("queries"); router.push("/attendance"); },
    },
    {
      label: "Reports",
      hint: "Monthly attendance and leave exports",
      icon: "download-outline",
      onPress: () => { open("reports"); router.push("/attendance"); },
    },
    {
      label: "Business settings",
      hint: "Profile, policies and preferences",
      icon: "settings-outline",
      onPress: () => { open("settings"); router.push("/attendance"); },
    },
    {
      label: "Support",
      hint: "Get help with your workspace",
      icon: "life-buoy",
      onPress: () => router.push({ pathname: "/module/[module]", params: { module: "support" } }),
    },
    {
      label: "Notifications",
      hint: "Alerts and updates",
      icon: "notifications-outline",
      onPress: () => router.push("/notifications"),
    },
  ];

  return (
    <Screen title="" showHeading={false}>
      <HrmsPageHeader title="Profile" subtitle="Account and workspace" />
      <HrmsSoftCard style={s.hero}>
        <View style={s.avatar}><Text style={s.avatarText}>{initials(user.name)}</Text></View>
        <Text style={s.name}>{user.name}</Text>
        <Text style={s.meta}>{user.designation || roleLabel(user.role)}</Text>
        {user.businessName ? <Text style={s.meta}>{user.businessName}</Text> : null}
      </HrmsSoftCard>

      <HrmsSoftCard>
        {user.email ? <Info label="Email" value={user.email} /> : null}
        {user.phone ? <Info label="Phone" value={user.phone} /> : null}
        <Info label="Role" value={roleLabel(user.role)} />
        {user.businessType ? <Info label="Business type" value={user.businessType} /> : null}
        {user.officeAddress ? <Info label="Office address" value={user.officeAddress} /> : null}
      </HrmsSoftCard>

      <View style={s.list}>
        {links.map(link => (
          <Pressable key={link.label} accessibilityRole="button" onPress={link.onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.75 }]}>
            <View style={s.icon}><Icon name={link.icon} size={20} color={colors.secondary} /></View>
            <View style={s.flex}>
              <Text style={s.rowLabel}>{link.label}</Text>
              <Text style={s.rowHint}>{link.hint}</Text>
            </View>
            <Icon name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </View>

      <Pressable accessibilityRole="button" onPress={signOut} style={({ pressed }) => [s.signOut, pressed && { opacity: 0.75 }]}>
        <Icon name="log-out-outline" size={20} color={colors.danger} />
        <Text style={s.signOutText}>Log out</Text>
      </Pressable>
    </Screen>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return <View style={s.info}>
    <Text style={s.infoLabel}>{label}</Text>
    <Text style={s.infoValue}>{value}</Text>
  </View>;
}

const s = StyleSheet.create({
  hero: { alignItems: "center", gap: 6 },
  avatar: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primaryLight,
    alignItems: "center", justifyContent: "center", marginBottom: 4,
  },
  avatarText: { fontSize: 26, fontWeight: "700", color: colors.primary },
  name: { fontSize: 22, fontWeight: "700", color: colors.ink },
  meta: { fontSize: 13, color: colors.muted, textAlign: "center" },
  list: { gap: 10 },
  row: {
    backgroundColor: colors.surface, borderRadius: 16, padding: 14,
    flexDirection: "row", alignItems: "center", gap: 12,
  },
  icon: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: colors.subtle,
    alignItems: "center", justifyContent: "center",
  },
  flex: { flex: 1 },
  rowLabel: { fontSize: 15, fontWeight: "700", color: colors.ink },
  rowHint: { fontSize: 12, color: colors.muted, marginTop: 2 },
  info: { gap: 3, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  infoLabel: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  infoValue: { fontSize: 15, color: colors.ink, fontWeight: "600" },
  signOut: {
    minHeight: 52, borderRadius: 14, backgroundColor: colors.dangerLight,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 8,
  },
  signOutText: { color: colors.danger, fontSize: 16, fontWeight: "700" },
});
