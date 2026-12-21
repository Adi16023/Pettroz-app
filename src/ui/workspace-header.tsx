import { useEffect, useState } from "react";
import { Alert, Animated, Dimensions, Easing, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View, type ImageSourcePropType } from "react-native";
import { router, usePathname } from "expo-router";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import type { ComponentProps } from "react";
import { Text } from "./typography";
import { Icon } from "./icon";
import { PetrozzLogo } from "./petrozz-logo";
import { brandLogoSource } from "../core/brands";
import { scoped } from "../core/api";
import { useResource } from "../core/query";
import { useSession } from "../core/session";
import { useNotifications } from "../core/notifications";
import { canVisit, modulesFor, roleLabel, type Module } from "../core/navigation";
import { Picker } from "./index";
import { colors } from "./theme";
import { dismissNestedBack } from "./nested-back";
import { isTenantRole } from "../core/roles";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "P";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const DRAWER_LINKS: { id: string; label: string; icon: ComponentProps<typeof Icon>["name"] }[] = [
  { id: "settings", label: "Settings", icon: "settings-outline" },
  { id: "offers", label: "Offers", icon: "ticket" },
  { id: "exports", label: "Exports", icon: "download-outline" },
  { id: "audit", label: "Activity log", icon: "scroll-text" },
  { id: "support", label: "Support", icon: "life-buoy" },
  { id: "admin-support", label: "Support", icon: "life-buoy" },
];

/** Sticky app header: official Petrozz logo, notifications, profile drawer. */
export function WorkspaceHeader() {
  const { user, outlets, outletId, setOutlet, logout } = useSession();
  const pathname = usePathname();
  const [accountOpen, setAccountOpen] = useState(false);
  const [slide] = useState(() => new Animated.Value(0));
  const notifications = useNotifications();
  const notificationCount = notifications.data?.length ?? 0;
  const drawerWidth = Math.round(Dimensions.get("window").width * 0.75);
  const dealer = useResource<{ companyImage?: string | null }>(outletId ? scoped("/api/dealer?images=1", outletId) : null);

  useEffect(() => {
    if (!accountOpen) return;
    slide.setValue(0);
    Animated.timing(slide, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [accountOpen, slide]);

  function closeAccount() {
    Animated.timing(slide, {
      toValue: 0,
      duration: 280,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setAccountOpen(false);
    });
  }

  function signOut() {
    closeAccount();
    if (Platform.OS === "web") {
      if (window.confirm("Sign out?")) void logout();
      return;
    }
    Alert.alert("Sign out?", "You can sign back in using your existing account.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => { void logout(); } },
    ]);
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
    if (dismissNestedBack()) return;
    if (pathname === "/notifications" || pathname.startsWith("/module/")) {
      if (router.canGoBack()) router.back();
      else router.replace("/");
    }
    else router.replace("/");
  }

  function openModule(module: string) {
    closeAccount();
    router.push({ pathname: "/module/[module]", params: { module } });
  }

  if (!user) return null;
  const hrmsMode = isTenantRole(user.role);
  const outlet = outlets.find(item => item.id === outletId);
  const outletOptions = outlets.map(item => ({
    value: item.id,
    label: item.city ? `${item.name} · ${item.city}` : item.name,
  }));
  const companyImage = dealer.data?.companyImage?.trim() || null;
  const outletLogo = companyImage
    ? { uri: companyImage }
    : brandLogoSource(outlet?.brand);
  const allowed = new Set(modulesFor(user).map(item => item.id));
  const drawerLinks = (hrmsMode
    ? [{ id: "support", label: "Support", icon: "life-buoy" as const }]
    : DRAWER_LINKS
  ).filter(link => {
    if (hrmsMode) return true;
    if (link.id === "support" && allowed.has("admin-support")) return false;
    return canVisit(user, link.id);
  });

  const translateX = slide.interpolate({ inputRange: [0, 1], outputRange: [drawerWidth, 0] });
  const scrimOpacity = slide.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  const ink = colors.secondary;

  return <>
    <View style={s.shell}>
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Petrozz" onPress={goBack} style={s.brand}>
          <PetrozzLogo height={28} />
        </Pressable>

        <View style={s.actions}>
          {outletId || hrmsMode ? <Pressable accessibilityRole="button"
            accessibilityLabel={notificationCount ? `Notifications, ${notificationCount} active` : "Notifications"}
            onPress={() => router.push("/notifications")}
            style={({ pressed }) => [s.bellButton, pressed && { opacity: 0.7 }]}>
            <Icon name="notifications-outline" size={20} color={ink} />
            {notificationCount > 0 ? <View style={s.dot} /> : null}
          </Pressable> : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Profile and account options"
            accessibilityState={{ expanded: accountOpen }} onPress={() => setAccountOpen(true)}
            style={({ pressed }) => [s.avatarButton, pressed && { opacity: 0.7 }]}>
            <Text style={s.avatarText}>{initials(user.name)}</Text>
          </Pressable>
        </View>
      </View>
    </View>

    <Modal
      visible={accountOpen}
      transparent
      animationType="none"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={closeAccount}
    >
      <SafeAreaProvider>
        <View style={s.modal}>
          <Animated.View style={[StyleSheet.absoluteFill, s.scrimFade, { opacity: scrimOpacity }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close profile" style={s.scrim} onPress={closeAccount} />
          </Animated.View>
          <Animated.View
            style={[
              s.drawer,
              { width: drawerWidth, transform: [{ translateX }] },
            ]}
          >
            <SafeAreaView edges={["top", "bottom"]} style={s.drawerInner}>
              <View style={s.profile}>
                <View style={s.largeAvatar}><Text style={s.largeAvatarText}>{initials(user.name)}</Text></View>
                <View style={s.profileText}>
                  <Text numberOfLines={1} style={s.name}>{user.name}</Text>
                  <Text numberOfLines={1} style={s.designation}>{user.designation || roleLabel(user.role)}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Close profile" onPress={closeAccount} hitSlop={8}>
                  <Icon name="close" size={22} color={colors.muted} />
                </Pressable>
              </View>

              <ScrollView
                style={s.drawerScroll}
                contentContainerStyle={s.drawerContent}
                contentInsetAdjustmentBehavior="never"
                automaticallyAdjustContentInsets={false}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {outlet && outlets.length > 1 ? <View style={s.outletRow}>
                  <OutletMark source={outletLogo} />
                  <View style={s.outletPicker}>
                    <Text style={s.detailLabel}>Outlet</Text>
                    <Picker label="Choose outlet" value={outletId} options={outletOptions} onChange={id => { switchOutlet(id); closeAccount(); }} />
                  </View>
                </View> : outlet ? <ProfileDetail
                  label="Outlet"
                  value={outlet.city ? `${outlet.name} · ${outlet.city}` : outlet.name}
                  logo={outletLogo}
                  icon="map-pin"
                /> : null}

                <View style={s.details}>
                  {user.email ? <ProfileDetail label="Email" value={user.email} icon="mail-outline" /> : null}
                  {user.phone ? <ProfileDetail label="Phone" value={user.phone} icon="call-outline" /> : null}
                  <ProfileDetail label="Role" value={roleLabel(user.role)} icon="users" />
                  {user.staffType ? <ProfileDetail label="Staff type" value={user.staffType.replace(/_/g, " ")} icon="briefcase-outline" /> : null}
                </View>

                {drawerLinks.length ? <View style={s.menu}>
                  {drawerLinks.map(link => <DrawerLink key={link.id} module={link} onPress={() => openModule(link.id)} />)}
                </View> : null}
              </ScrollView>

              <Pressable accessibilityRole="button" onPress={signOut} style={({ pressed }) => [s.signOut, pressed && { opacity: 0.75 }]}>
                <Icon name="log-out-outline" size={20} color={colors.danger} />
                <Text style={s.signOutText}>Log out</Text>
              </Pressable>
            </SafeAreaView>
          </Animated.View>
        </View>
      </SafeAreaProvider>
    </Modal>
  </>;
}

function DrawerLink({ module, onPress }: { module: Pick<Module, "id" | "label"> & { icon: ComponentProps<typeof Icon>["name"] }; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.menuItem, pressed && { opacity: 0.7 }]}>
    <View style={s.menuIcon}><Icon name={module.icon} size={20} color={colors.primary} /></View>
    <Text style={s.menuLabel}>{module.label}</Text>
    <Icon name="chevron-forward" size={18} color={colors.muted} />
  </Pressable>;
}

function OutletMark({ source }: { source: ImageSourcePropType | null }) {
  if (!source) {
    return <View style={s.outletMarkFallback}><Icon name="map-pin" size={16} color={colors.muted} /></View>;
  }
  return <Image source={source} style={s.outletMark} resizeMode="contain" accessibilityLabel="Outlet logo" />;
}

function ProfileDetail({ label, value, icon, logo }: {
  label: string;
  value: string;
  icon: ComponentProps<typeof Icon>["name"];
  logo?: ImageSourcePropType | null;
}) {
  return <View style={s.detail}>
    {logo !== undefined ? <OutletMark source={logo} /> : <Icon name={icon} size={18} color={colors.muted} />}
    <View style={s.detailText}>
      <Text style={s.detailLabel}>{label}</Text>
      <Text selectable style={s.detailValue}>{value}</Text>
    </View>
  </View>;
}

const s = StyleSheet.create({
  shell: {
    backgroundColor: colors.background,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 8,
  },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 },
  brand: { flexShrink: 1, justifyContent: "center" },
  actions: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  bellButton: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface,
    alignItems: "center", justifyContent: "center",
  },
  dot: {
    position: "absolute", top: 8, right: 9, width: 8, height: 8, borderRadius: 4,
    backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.surface,
  },
  avatarButton: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: "#dbeafe",
    alignItems: "center", justifyContent: "center",
  },
  avatarText: { color: colors.secondary, fontSize: 13, fontWeight: "700" },
  modal: { flex: 1 },
  scrimFade: { backgroundColor: "#1a1c2966" },
  scrim: { flex: 1 },
  drawer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    shadowColor: "#000",
    shadowOffset: { width: -8, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 16,
  },
  drawerInner: { flex: 1, paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  drawerScroll: { flex: 1 },
  drawerContent: { gap: 16, paddingBottom: 8 },
  profile: { flexDirection: "row", alignItems: "center", gap: 12 },
  largeAvatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#dbeafe", alignItems: "center", justifyContent: "center" },
  largeAvatarText: { color: colors.secondary, fontSize: 18, fontWeight: "700" },
  profileText: { flex: 1, minWidth: 0, gap: 3 },
  name: { color: colors.ink, fontSize: 16, fontWeight: "600" },
  designation: { color: colors.muted, fontSize: 13 },
  outletRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  outletPicker: { flex: 1, gap: 6 },
  outletMark: { width: 36, height: 36, borderRadius: 8, backgroundColor: colors.subtle },
  outletMarkFallback: {
    width: 36, height: 36, borderRadius: 8, backgroundColor: colors.subtle,
    alignItems: "center", justifyContent: "center",
  },
  details: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 8 },
  detail: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  detailText: { flex: 1, gap: 2 },
  detailLabel: { color: colors.muted, fontSize: 12 },
  detailValue: { color: colors.ink, fontSize: 14 },
  menu: { gap: 2 },
  menuItem: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  menuIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  menuLabel: { flex: 1, fontSize: 15, fontWeight: "500", color: colors.ink },
  signOut: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.dangerLight },
  signOutText: { color: colors.danger, fontSize: 15, fontWeight: "600" },
});
