import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Icon } from "../ui/icon";
import { Text } from "../ui/typography";
import { canVisit } from "../core/navigation";
import { markNotificationsRead, moduleForNotice, useNotificationHistory, useNotifications } from "../core/notifications";
import { useSession } from "../core/session";
import { Button, Empty, ErrorNotice, FilterChips, Loading, Screen, Stamp, colors } from "../ui";

export function NotificationsScreen() {
  const user = useSession(state => state.user);
  const outletId = useSession(state => state.outletId);
  const notifications = useNotifications();
  const history = useNotificationHistory();
  const [tab, setTab] = useState("open");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  async function markAllRead() {
    if (!outletId || !notifications.data?.length) return;
    setBusy(true); setError(null);
    try {
      await markNotificationsRead(outletId, notifications.data);
      await Promise.all([notifications.refetch(), history.refetch()]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not mark notifications read.");
    } finally { setBusy(false); }
  }

  const pending = tab === "open" ? notifications.isPending : history.isPending;
  const queryError = tab === "open" ? notifications.error : history.error;
  const rows = tab === "open" ? notifications.data ?? [] : history.data ?? [];

  return <Screen title="Notifications" refreshing={notifications.isRefetching || history.isRefetching}
    onRefresh={() => { void notifications.refetch(); void history.refetch(); }}
    action={tab === "open" && notifications.data?.length
      ? <Button title="Mark all read" busy={busy} variant="secondary" onPress={() => { void markAllRead(); }} />
      : undefined}>
    {!outletId ? <ErrorNotice message="No outlet is selected." /> : <>
      <FilterChips value={tab} options={[{ value: "open", label: "Open" }, { value: "history", label: "History" }]} onChange={setTab} />
      <ErrorNotice message={error} />
      {pending ? <Loading /> : null}
      {queryError ? <ErrorNotice message={queryError.message}
        retry={() => { void (tab === "open" ? notifications.refetch() : history.refetch()); }} /> : null}
      {!pending && !queryError && rows.length ? rows.map(notice => {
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
            {"readAt" in notice && notice.readAt ? <Text style={s.meta}>Read {new Date(String(notice.readAt)).toLocaleString()}</Text> : null}
          </View>
          {canOpen ? <Icon name="chevron-forward" size={18} color={colors.muted} /> : null}
        </Pressable>;
      }) : null}
      {!pending && !queryError && !rows.length
        ? <Empty text={tab === "open" ? "No notifications." : "No notification history yet."} />
        : null}
    </>}
  </Screen>;
}

const s = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, backgroundColor: colors.surface, borderRadius: 16, minHeight: 76 },
  content: { flex: 1, gap: 8 },
  message: { fontSize: 14, lineHeight: 20, color: colors.ink },
  meta: { fontSize: 12, color: colors.muted },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.65 },
});
