import { useEffect, useState } from "react";
import { Alert, Image, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { router, usePathname } from "expo-router";
import type { ImageSourcePropType } from "react-native";
import type { ComponentProps } from "react";
import { Text } from "./typography";
import { Icon } from "./icon";
import { useSession } from "../core/session";
import { useNotifications } from "../core/notifications";
import { roleLabel } from "../core/navigation";
import { Picker } from "./index";
import { colors, surface } from "./theme";

const brandLogos: Record<string, ImageSourcePropType> = {
  iocl: require("../../assets/brands/iocl.png"),
  bpcl: require("../../assets/brands/bpcl.png"),
  hpcl: require("../../assets/brands/hpcl.png"),
  nayara: require("../../assets/brands/nayara.jpg"),
  "jio-bp": require("../../assets/brands/jio-bp.webp"),
  shell: require("../../assets/brands/shell.png"),
  reliance: require("../../assets/brands/reliance.png"),
  mrpl: require("../../assets/brands/mrpl.jpg"),
};

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "P";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function WorkspaceHeader() {
  const { user, outlets, outletId, setOutlet, logout } = useSession();
  const pathname = usePathname();
  const showBack = pathname === "/notifications" || pathname.startsWith("/module/");
  const [now, setNow] = useState(() => new Date());
  const [accountOpen, setAccountOpen] = useState(false);
  const outlet = outlets.find(item => item.id === outletId);
  const logo = outlet?.brand ? brandLogos[outlet.brand.toLowerCase()] : undefined;
  const notifications = useNotifications();
  const notificationCount = notifications.data?.length ?? 0;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const time = now.toLocaleTimeString("en-IN", {
    hour12: false,
    timeZone: "Asia/Kolkata",
  });

  function signOut() {
    setAccountOpen(false);
    const confirmLogout = () => {
      if (Platform.OS === "web") {
        if (window.confirm("Sign out?")) void logout();
        return;
      }
      Alert.alert("Sign out?", "You can sign back in using your existing account.", [
        { text: "Cancel", style: "cancel" },
        { text: "Sign out", style: "destructive", onPress: () => { void logout(); } },
      ]);
    };
    confirmLogout();
  }

  function switchOutlet(id: string) {
    if (id === outletId) return;
    const message = "Unsaved entries will be discarded. Saved records stay in their original outlet.";
    if (Platform.OS === "web") {
      if (window.confirm(message)) setOutlet(id);
      return;
    }
    Alert.alert("Switch outlet?", message, [
      { text: "Stay here", style: "cancel" },
      { text: "Switch", onPress: () => setOutlet(id) },
    ]);
  }

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  if (!user) return null;
  const outletOptions = outlets.map(item => ({
    value: item.id,
    label: item.city ? `${item.name} · ${item.city}` : item.name,
  }));

  return <>
    <View style={s.header}>
      <View style={s.headerStart}>
        {showBack ? <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={goBack}
          hitSlop={8} style={({ pressed }) => [s.backButton, pressed && { opacity: 0.7 }]}>
          <Icon name="chevron-back" size={22} color={colors.ink} />
        </Pressable> : outlet ? logo ? <Image source={logo} style={s.logo} resizeMode="contain" accessibilityLabel={`${outlet.name} logo`} />
          : <View style={s.logoFallback}><Icon name="business-outline" size={20} color={colors.primary} /></View> : null}
        {outlet ?
        <View style={s.outlet}>
          {outlets.length > 1
            ? <Picker compact label="Choose outlet" value={outletId} options={outletOptions} onChange={switchOutlet} />
            : <Text numberOfLines={1} style={s.outletName}>{outlet.name}</Text>}
          {outlets.length === 1 && outlet.city ? <Text numberOfLines={1} style={s.city}>{outlet.city}</Text> : null}
        </View> : <Text numberOfLines={1} style={[s.outletName, s.noOutlet]}>{roleLabel(user.role)}</Text>}
      </View>

      <View style={s.clock}>
        <Text style={s.clockTime}>{time}</Text>
      </View>

      {outletId ? <Pressable accessibilityRole="button"
        accessibilityLabel={notificationCount ? `Notifications, ${notificationCount} active` : "Notifications"}
        onPress={() => router.push("/notifications")} hitSlop={8}
        style={({ pressed }) => [s.bellButton, pressed && { opacity: 0.7 }]}>
        <Icon name="notifications-outline" size={22} color={colors.ink} />
        {notificationCount > 0 ? <View style={s.notificationBadge}>
          <Text style={s.notificationBadgeText}>{notificationCount > 99 ? "99+" : notificationCount}</Text>
        </View> : null}
      </Pressable> : null}

      <Pressable accessibilityRole="button" accessibilityLabel="Profile and account options"
        accessibilityState={{ expanded: accountOpen }} onPress={() => setAccountOpen(true)}
        hitSlop={8} style={({ pressed }) => [s.avatarButton, pressed && { opacity: 0.7 }]}>
        <View style={s.avatar}><Text style={s.avatarText}>{initials(user.name)}</Text></View>
      </Pressable>
    </View>

    <Modal visible={accountOpen} transparent animationType="fade" onRequestClose={() => setAccountOpen(false)}>
      <View style={s.modal}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close profile" style={s.scrim} onPress={() => setAccountOpen(false)} />
        <View style={s.sheet}>
          <View style={s.profile}>
            <View style={[s.avatar, s.largeAvatar]}><Text style={s.largeAvatarText}>{initials(user.name)}</Text></View>
            <View style={s.profileText}>
              <Text numberOfLines={1} style={s.name}>{user.name}</Text>
              <Text numberOfLines={1} style={s.designation}>{user.designation || roleLabel(user.role)}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close profile" onPress={() => setAccountOpen(false)} hitSlop={8}>
              <Icon name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <View style={s.details}>
            {user.email ? <ProfileDetail label="Email" value={user.email} icon="mail-outline" /> : null}
            {user.phone ? <ProfileDetail label="Phone" value={user.phone} icon="call-outline" /> : null}
            <ProfileDetail label="Role" value={roleLabel(user.role)} icon="person-outline" />
            {user.staffType ? <ProfileDetail label="Staff type" value={user.staffType.replace(/_/g, " ")} icon="briefcase-outline" /> : null}
          </View>
          <Pressable accessibilityRole="button" onPress={signOut} style={({ pressed }) => [s.signOut, pressed && { opacity: 0.75 }]}>
            <Icon name="log-out-outline" size={20} color={colors.danger} />
            <Text style={s.signOutText}>Log out</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  </>;
}

function ProfileDetail({ label, value, icon }: { label: string; value: string; icon: ComponentProps<typeof Icon>["name"] }) {
  return <View style={s.detail}>
    <Icon name={icon} size={18} color={colors.muted} />
    <View style={s.detailText}>
      <Text style={s.detailLabel}>{label}</Text>
      <Text selectable style={s.detailValue}>{value}</Text>
    </View>
  </View>;
}

const s = StyleSheet.create({
  header: { minHeight: 64, flexDirection: "row", paddingHorizontal: 16, paddingVertical: 8, gap: 12, alignItems: "center", backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderColor: colors.border },
  headerStart: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  backButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  logo: { width: 42, height: 42 },
  logoFallback: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primaryLight, justifyContent: "center", alignItems: "center" },
  outlet: { flex: 1, minWidth: 0 },
  outletName: { fontSize: 14, fontWeight: "600", color: colors.ink },
  city: { marginTop: 1, color: colors.muted, fontSize: 12 },
  noOutlet: { flex: 1 },
  clock: { alignItems: "flex-end", gap: 1 },
  clockTime: { fontSize: 14, fontWeight: "600", color: colors.ink, fontVariant: ["tabular-nums"] },
  bellButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  notificationBadge: { position: "absolute", top: 0, right: 0, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#FFFFFF" },
  notificationBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
  avatarButton: { alignItems: "center", padding: 3 },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  modal: { flex: 1, justifyContent: "flex-end", backgroundColor: "#1a1c2966" },
  scrim: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  sheet: { ...surface, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, padding: 24, paddingBottom: 36, gap: 20 },
  profile: { flexDirection: "row", alignItems: "center", gap: 12 },
  largeAvatar: { width: 52, height: 52, borderRadius: 26 },
  largeAvatarText: { color: "#FFFFFF", fontSize: 18, fontWeight: "600" },
  profileText: { flex: 1, minWidth: 0, gap: 3 },
  name: { color: colors.ink, fontSize: 16, fontWeight: "600" },
  designation: { color: colors.muted, fontSize: 13 },
  details: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 8 },
  detail: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  detailText: { flex: 1, gap: 2 },
  detailLabel: { color: colors.muted, fontSize: 12 },
  detailValue: { color: colors.ink, fontSize: 14 },
  signOut: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.dangerLight },
  signOutText: { color: colors.danger, fontSize: 15, fontWeight: "600" },
});
