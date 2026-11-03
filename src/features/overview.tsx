import { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../ui/typography";
import { router } from "expo-router";
import { Icon } from "../ui/icon";
import { messageOf, scoped } from "../core/api";
import { compactMoney, dateLabel, money, numberInput, today } from "../core/format";
import { modulesFor } from "../core/navigation";
import { useResource, useWrite } from "../core/query";
import { useSession } from "../core/session";
import type { Product, Shift } from "../core/types";
import { dailyOverview } from "./operations/daily-model";
import { useDailyOverview, useOperationsBooks } from "./operations/daily-overview";
import {
  Button, ChartCard, Empty, ErrorNotice, Field, HorizontalBars, KpiCard, KpiGrid, Loading,
  MoneyBars, RecordCard, Row, Screen, Stat, TankGauges, colors, productColor,
} from "../ui";

interface Dashboard {
  openShift: Shift | null;
  totals: { sales: number; fuel: number; shop: number; cash: number; credit: number };
  byTender: { tender: string; amount: number }[];
  byProduct: { product: string; amount: number }[];
  tanks: { id: string; label: string; product: string; liveQty: number | null; capacity: number | null }[];
}
function openModule(module: string) { router.push({ pathname: "/module/[module]", params: { module } }); }
const quickActionCategories: { id: string; title: string; moduleIds: string[] }[] = [
  { id: "access", title: "", moduleIds: ["admin-users"] },
  { id: "fuel", title: "Fuel", moduleIds: ["sales", "billing", "dip", "stock-variation", "lube"] },
  { id: "people", title: "People", moduleIds: ["staff", "attendance", "contacts", "credit", "ledger"] },
  { id: "money", title: "Money", moduleIds: ["cash", "vendors", "purchases", "banking", "capital", "expenses"] },
];
function weekKeys(): string[] {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
  const end = new Date(`${today()}T12:00:00+05:30`);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(end);
    date.setDate(date.getDate() - (6 - index));
    return day.format(date);
  });
}
export function DashboardScreen() {
  const { outletId, user } = useSession();
  const daily = useDailyOverview();
  const dashboard = useResource<Dashboard>(outletId ? scoped("/api/dashboard", outletId) : null);
  const branding = useResource<{ bannerImage?: string | null }>(outletId ? scoped("/api/dealer?images=1", outletId) : null);
  const days = weekKeys();
  const week = useOperationsBooks(days[0], days[6]);
  const allowed = user ? modulesFor(user) : [];
  const quickActionGroups = quickActionCategories.map(category => ({
    ...category,
    actions: category.moduleIds.flatMap(id => {
      const module = allowed.find(item => item.id === id);
      return module ? [module] : [];
    }),
  })).filter(group => group.actions.length > 0);
  const data = dashboard.data;
  const books = week.data;
  const byWeek = books ? days.map(key => {
    const stats = dailyOverview(key, books.shifts, books.sales, books.cutoff);
    return { key, label: new Date(`${key}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short" }), value: stats.sales, display: compactMoney(stats.sales) };
  }) : null;
  return <Screen title={`Welcome back, ${user?.name.split(" ")[0] ?? "there"}.`}
    refreshing={dashboard.isRefetching}
    onRefresh={() => { void daily.refetch(); void dashboard.refetch(); void branding.refetch(); void week.refetch(); }}>
    {branding.data?.bannerImage ? <Image source={{ uri: branding.data.bannerImage }} style={s.banner} resizeMode="cover" accessibilityLabel="Outlet banner" /> : null}
    {daily.isPending ? <Loading /> : daily.error ? <ErrorNotice message={daily.error.message} retry={() => { void daily.refetch(); }} /> : daily.data ? <KpiGrid>
      <KpiCard label="Total sales" value={money(daily.data.sales)} icon="speedometer-outline" wash="emerald" />
      <KpiCard label="Fuel sales" value={money(daily.data.fuel)} icon="water-outline" wash="sky" />
      <KpiCard label="Lube/Product Sales" value={money(daily.data.shop)} icon="basket-outline" wash="violet" />
      <KpiCard label="Cash collected" value={money(daily.data.cash)} icon="wallet-outline" wash="amber" />
      <KpiCard label="Credit sales" value={money(daily.data.credit)} icon="people-outline" wash="rose" />
    </KpiGrid> : null}
    <View style={s.quickGroups}>{quickActionGroups.map(group => <View key={group.id} style={s.quickGroup}>
      {group.title ? <Text style={s.quickGroupTitle}>{group.title}</Text> : null}
      <View style={s.quickGrid}>{group.actions.map(action => <Pressable key={action.id} accessibilityRole="button"
        onPress={() => openModule(action.id)} style={({ pressed }) => [s.quickItem, pressed && { opacity: 0.6 }]}>
        <View style={s.quickIcon}><Icon name={action.icon} size={24} color={colors.primary} /></View>
        <Text numberOfLines={2} style={s.quickLabel}>{action.label}</Text>
      </Pressable>)}</View>
    </View>)}</View>
    <ErrorNotice message={branding.error?.message} retry={branding.error ? () => { void branding.refetch(); } : undefined} />
    <ErrorNotice message={dashboard.error?.message} retry={dashboard.error ? () => { void dashboard.refetch(); } : undefined} />
    {data?.openShift ? <RecordCard title={data.openShift.label} subtitle={`${dateLabel(data.openShift.startsAt)} · Open shift`} badge="Open"
      onPress={allowed.some(item => item.id === "shifts") ? () => openModule("shifts") : undefined}>
      <Row><Stat label="Recorded cash sales" value={money(data.totals.cash)} /><Stat label="Recorded credit sales" value={money(data.totals.credit)} /></Row>
    </RecordCard> : null}
    <FuelRateCard />
    <ChartCard title="Fuel left in the tanks" hint="The tanker fills as fuel is left">
      {!data && dashboard.isPending ? <Loading /> : <TankGauges tanks={(data?.tanks ?? []).map(tank => ({
        id: tank.id, label: tank.label, product: tank.product, live: tank.liveQty, capacity: tank.capacity, unit: "KL",
      }))} />}
    </ChartCard>
    <ChartCard title="What we sold" hint="Petrol, diesel, and the shop">
      {!data && dashboard.isPending ? <Loading /> : data?.byProduct.length ? <HorizontalBars items={data.byProduct.map(product => ({
        key: product.product, label: product.product, value: product.amount, display: money(product.amount), color: productColor(product.product),
      }))} /> : <Empty text="No sales on the current shift." />}
    </ChartCard>
    <ChartCard title="Weekly sales" hint="Last 7 days, every shift on each day">
      {week.isPending ? <Loading /> : week.error ? <ErrorNotice message={week.error.message} retry={() => { void week.refetch(); }} /> : byWeek ? <MoneyBars items={byWeek} /> : null}
    </ChartCard>
  </Screen>;
}
function FuelRateCard() {
  const { outletId, user } = useSession();
  const products = useResource<Product[]>(outletId ? scoped("/api/products", outletId) : null);
  const write = useWrite();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const canEdit = !!user && ["owner", "manager", "super_admin"].includes(user.role);
  const fuels = (products.data ?? []).filter(product => product.kind === "fuel" && product.active !== false);
  const valueOf = (fuel: Product) => draft[fuel.id] ?? (fuel.sellingPrice ? String(fuel.sellingPrice) : "");
  async function save() {
    try {
      const changed = fuels.filter(fuel => valueOf(fuel) !== (fuel.sellingPrice ? String(fuel.sellingPrice) : ""));
      const rates = changed.map(fuel => ({ fuel, rate: numberInput(valueOf(fuel), `Rate for ${fuel.name}`, false) }));
      for (const { fuel, rate } of rates) await write.save(`/api/products/${fuel.id}`, { outletId, sellingPrice: rate }, "PATCH");
      setDraft({}); setError(null);
    } catch (failure) { setError(messageOf(failure)); }
  }
  return <ChartCard title="Fuel rates" hint="These are the rates used on shift entry and bills"
    aside={canEdit && fuels.length ? <Button title="Save rates" busy={write.busy} onPress={() => { void save(); }} /> : undefined}>
    {products.isPending ? <Loading /> : products.error ? <ErrorNotice message={products.error.message} retry={() => { void products.refetch(); }} /> : !fuels.length
      ? <Text style={s.small}>No fuel products on this outlet yet.</Text>
      : <View style={{ gap: 12 }}>{fuels.map(fuel => <Field key={fuel.id} label={`${fuel.name} · rate per litre`} keyboardType="decimal-pad" placeholder="-"
          editable={canEdit && !write.busy} value={valueOf(fuel)} onChangeText={value => setDraft(current => ({ ...current, [fuel.id]: value }))} />)}</View>}
    <ErrorNotice message={error} />
  </ChartCard>;
}
const s = StyleSheet.create({
  banner: { height: 140, width: "100%", borderRadius: 16 },
  sectionHeading: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: 8, gap: 10, flexWrap: "wrap" },
  sectionTitle: { fontWeight: "600", fontSize: 18, color: colors.ink }, small: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  quickGroups: { gap: 16 }, quickGroup: { gap: 8 },
  quickGroupTitle: { fontSize: 15, fontWeight: "600", color: colors.ink },
  quickGrid: { flexDirection: "row", flexWrap: "wrap" },
  quickItem: { width: "25%", alignItems: "center", gap: 6, paddingHorizontal: 2, paddingVertical: 6 },
  quickIcon: { width: 48, height: 48, backgroundColor: colors.primaryLight, borderRadius: 24, justifyContent: "center", alignItems: "center" },
  quickLabel: { minHeight: 32, fontSize: 12, lineHeight: 16, color: colors.ink, textAlign: "center" },
});
