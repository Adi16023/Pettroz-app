import { Image, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../ui/typography";
import { router } from "expo-router";
import { Icon as Ionicons } from "../ui/icon";
import { scoped } from "../core/api";
import { dateLabel, money, quantity } from "../core/format";
import { modulesFor } from "../core/navigation";
import { useResource } from "../core/query";
import { useSession } from "../core/session";
import type { Shift } from "../core/types";
import { useDailyOverview } from "./operations/daily-overview";
import { Badge, Empty, ErrorNotice, Loading, RecordCard, Row, Screen, Section, Stat, colors } from "../ui";

interface Dashboard {
  openShift: Shift | null;
  totals: { sales: number; fuel: number; shop: number; cash: number; credit: number };
  byTender: { tender: string; amount: number }[];
  byProduct: { product: string; amount: number }[];
  tanks: { id: string; label: string; product: string; liveQty: number | null; capacity: number | null }[];
}
interface Notice { id: string; tone: "bad" | "warn" | "info"; text: string; href: string }
function openModule(module: string) { router.push({ pathname: "/module/[module]", params: { module } }); }
export function DashboardScreen() {
  const { outletId, user } = useSession();
  const daily = useDailyOverview();
  const dashboard = useResource<Dashboard>(outletId ? scoped("/api/dashboard", outletId) : null);
  const notifications = useResource<Notice[]>(outletId ? scoped("/api/notifications", outletId) : null);
  const branding = useResource<{ bannerImage?: string | null }>(outletId ? scoped("/api/dealer?images=1", outletId) : null);
  const allowed = user ? modulesFor(user) : [];
  const quickActions = ["billing", "shifts", "dip", "expenses"].flatMap(id => allowed.filter(item => item.id === id));
  const data = dashboard.data;
  return <Screen title={`Welcome back, ${user?.name.split(" ")[0] ?? "there"}.`}
    refreshing={dashboard.isRefetching || notifications.isRefetching}
    onRefresh={() => { void daily.refetch(); void dashboard.refetch(); void notifications.refetch(); void branding.refetch(); }}>
    {branding.data?.bannerImage ? <Image source={{ uri: branding.data.bannerImage }} style={s.banner} resizeMode="cover" accessibilityLabel="Outlet banner" /> : null}
    <View style={s.hero}><View style={s.heroTop}><Text style={s.eyebrow}>TODAY AT YOUR OUTLET</Text><View style={s.live}><View style={s.dot} /><Text style={s.liveText}>Live overview</Text></View></View>
      {daily.isPending ? <Loading /> : daily.error ? <ErrorNotice message={daily.error.message} retry={() => { void daily.refetch(); }} /> : daily.data ? <>
        <Text style={s.heroLabel}>Business day · {daily.data.date}</Text>
        <Text style={s.heroAmount}>{money(daily.data.sales)}</Text><Text style={s.heroCaption}>Total sales across the business day</Text>
        <View style={s.heroRule} /><View style={s.heroSplit}><View style={{ flex: 1 }}><Text style={s.heroCaption}>Fuel</Text><Text style={s.heroNumber}>{money(daily.data.fuel)}</Text></View><View style={{ flex: 1 }}><Text style={s.heroCaption}>Lube / Products</Text><Text style={s.heroNumber}>{money(daily.data.shop)}</Text></View></View>
      </> : null}
    </View>
    {daily.data ? <Section><Row><Stat label="Cash collected" value={money(daily.data.cash)} /><Stat label="Credit sales" value={money(daily.data.credit)} /></Row></Section> : null}
    <View style={s.sectionHeading}><Text style={s.sectionTitle}>Quick tools</Text></View>
    <View style={s.quick}>{quickActions.map(action => <Pressable key={action.id} accessibilityRole="button" onPress={() => openModule(action.id)} style={({ pressed }) => [s.quickItem, pressed && { opacity: 0.6 }]}>
      <View style={s.quickIcon}><Ionicons name={action.icon} size={25} color={colors.primary} /></View><Text style={s.quickLabel}>{action.label}</Text>
    </Pressable>)}</View>
    <ErrorNotice message={branding.error?.message} retry={branding.error ? () => { void branding.refetch(); } : undefined} />
    <ErrorNotice message={dashboard.error?.message} retry={dashboard.error ? () => { void dashboard.refetch(); } : undefined} />
    {data?.openShift ? <RecordCard title={data.openShift.label} subtitle={`${dateLabel(data.openShift.startsAt)} · Open shift`} badge="Open"
      onPress={allowed.some(item => item.id === "shifts") ? () => openModule("shifts") : undefined}>
      <Row><Stat label="Recorded cash sales" value={money(data.totals.cash)} /><Stat label="Recorded credit sales" value={money(data.totals.credit)} /></Row>
    </RecordCard> : null}
    <Section title="Needs your attention">
      {notifications.isPending ? <Loading /> : notifications.error ? <ErrorNotice message={notifications.error.message} retry={() => { void notifications.refetch(); }} /> : notifications.data?.length ?
        notifications.data.slice(0, 6).map(notice => {
          const module = notice.href.split("?")[0].split("/")[1];
          return <Pressable key={notice.id} disabled={!allowed.some(item => item.id === module)} onPress={() => openModule(module)} style={s.notice}>
            <Ionicons name={notice.tone === "bad" ? "alert-circle" : notice.tone === "warn" ? "warning-outline" : "information-circle-outline"} size={22} color={notice.tone === "bad" ? colors.danger : notice.tone === "warn" ? colors.warning : colors.primary} />
            <Text style={s.noticeText}>{notice.text}</Text><Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>;
        }) : <Empty text="You're all caught up." />}
    </Section>
    <Section title="Tank levels">
      {!data && dashboard.isPending ? <Loading /> : !data?.tanks.length ? <Empty text="No tanks available." /> : data.tanks.map(tank => {
        const ratio = tank.capacity && tank.liveQty != null ? Math.max(0, Math.min(1, tank.liveQty / tank.capacity)) : null;
        return <View key={tank.id} style={s.tank}>
          <Row><View style={{ flex: 1 }}><Text style={s.tankTitle}>{tank.label}</Text><Text style={s.small}>{tank.product}</Text></View>{ratio != null ? <Badge label={`${Math.round(ratio * 100)}%`} /> : null}</Row>
          <View style={s.track}><View style={[s.fill, { width: `${(ratio ?? 0) * 100}%`, backgroundColor: ratio != null && ratio < 0.2 ? colors.orange : colors.primary }]} /></View>
          <Text style={s.small}>{tank.liveQty == null ? "Not measured" : `${quantity(tank.liveQty)} KL`}{tank.capacity ? ` / ${quantity(tank.capacity)} KL` : ""}</Text>
        </View>;
      })}
    </Section>
    {data?.byProduct.length ? <Section title="Current shift · sales mix">{data.byProduct.map(product => <View key={product.product} style={{ gap: 8 }}><Row><Text style={[s.tankTitle, { flex: 1 }]}>{product.product}</Text><Text style={s.tankTitle}>{money(product.amount)}</Text></Row><View style={s.track}><View style={[s.fill, { width: `${Math.min(100, data.totals.sales ? product.amount / data.totals.sales * 100 : 0)}%` }]} /></View></View>)}</Section> : null}
    {allowed.some(item => item.id === "dsr") ? <RecordCard title="Looking for the full day?" subtitle="Open the daily sales report for day-wise collections and shifts." onPress={() => openModule("dsr")} /> : null}
  </Screen>;
}
const s = StyleSheet.create({
  banner: { height: 140, width: "100%", borderRadius: 8 },
  hero: { backgroundColor: colors.secondary, borderRadius: 16, padding: 20, gap: 10, overflow: "hidden" },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" },
  eyebrow: { color: colors.secondaryForeground, fontSize: 12, fontWeight: "500", letterSpacing: 0.5 },
  live: { flexDirection: "row", gap: 6, alignItems: "center", backgroundColor: "#FFFFFF15", paddingVertical: 6, paddingHorizontal: 10, borderRadius: 4 },
  dot: { width: 5, height: 5, borderRadius: 4, backgroundColor: colors.primary }, liveText: { color: "#FFFFFF", fontSize: 12, fontWeight: "500" },
  heroLabel: { color: "#FFFFFF", fontWeight: "600", fontSize: 14, marginTop: 12 },
  heroAmount: { color: "#FFFFFF", fontWeight: "600", fontSize: 36, letterSpacing: -0.5 }, heroCaption: { color: "#d1d1d1", fontSize: 14, lineHeight: 21 },
  heroRule: { height: 1, backgroundColor: "#FFFFFF22", marginVertical: 8 }, heroSplit: { flexDirection: "row", gap: 12 },
  heroNumber: { color: "#FFFFFF", fontSize: 20, fontWeight: "600", marginTop: 6 },
  sectionHeading: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: 8, gap: 10, flexWrap: "wrap" },
  sectionTitle: { fontWeight: "600", fontSize: 18, color: colors.ink }, small: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  quick: { flexDirection: "row", gap: 10, flexWrap: "wrap" }, quickItem: { flex: 1, minWidth: 65, alignItems: "center", gap: 9, paddingVertical: 10 },
  quickIcon: { width: 48, height: 48, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 6, justifyContent: "center", alignItems: "center" },
  quickLabel: { fontSize: 14, fontWeight: "500", color: colors.ink, textAlign: "center" },
  notice: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.border },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 20, color: colors.ink },
  tank: { paddingVertical: 10, gap: 10 }, tankTitle: { color: colors.ink, fontWeight: "600", fontSize: 14 },
  track: { height: 8, borderRadius: 6, backgroundColor: colors.background, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.primary, borderRadius: 6 },
});
