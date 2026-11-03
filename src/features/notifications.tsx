import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Icon } from "../ui/icon";
import { Text } from "../ui/typography";
import { canVisit } from "../core/navigation";
import { moduleForNotice, useNotifications } from "../core/notifications";
import { useSession } from "../core/session";
import { Empty, ErrorNotice, Loading, Screen, Stamp, colors } from "../ui";

export function NotificationsScreen() {
  const user = useSession(state => state.user);
  const outletId = useSession(state => state.outletId);
  const notifications = useNotifications();
  if (!user) return null;

  return <Screen title="Notifications" refreshing={notifications.isRefetching}
    onRefresh={() => { void notifications.refetch(); }}>
    {!outletId ? <ErrorNotice message="No outlet is selected." />
      : notifications.isPending ? <Loading /> : notifications.error
      ? <ErrorNotice message={notifications.error.message} retry={() => { void notifications.refetch(); }} />
      : notifications.data?.length
        ? notifications.data.map(notice => {
          const module = moduleForNotice(notice);
          const canOpen = !!module && canVisit(user, module);
          const tone = notice.tone === "bad" ? "bad" : notice.tone === "warn" ? "warn" : "ink";
          const icon = notice.tone === "bad" ? "alert-circle" : notice.tone === "warn" ? "warning-outline" : "information-circle-outline";
          const color = notice.tone === "bad" ? colors.danger : notice.tone === "warn" ? colors.warning : colors.primary;
          return <Pressable key={notice.id} accessibilityRole="button" accessibilityState={{ disabled: !canOpen }}
            disabled={!canOpen} onPress={() => {
              if (module) router.push({ pathname: "/module/[module]", params: { module } });
            }}
            style={({ pressed }) => [s.item, pressed && s.pressed, !canOpen && s.disabled]}>
            <Icon name={icon} size={22} color={color} />
            <View style={s.content}>
              <Text style={s.message}>{notice.text}</Text>
              <Stamp label={notice.tone === "bad" ? "Urgent" : notice.tone === "warn" ? "Review" : "Info"} tone={tone} />
            </View>
            {canOpen ? <Icon name="chevron-forward" size={18} color={colors.muted} /> : null}
          </Pressable>;
        })
        : <Empty text="No notifications." />}
  </Screen>;
}

const s = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, backgroundColor: colors.surface, borderRadius: 16, minHeight: 76 },
  content: { flex: 1, gap: 8 },
  message: { fontSize: 14, lineHeight: 20, color: colors.ink },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.65 },
});
