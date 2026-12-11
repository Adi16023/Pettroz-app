import { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../ui/typography";
import { router } from "expo-router";
import { Icon } from "../ui/icon";
import { messageOf, scoped } from "../core/api";
import { compactMoney, dateLabel, money, numberInput, today } from "../core/format";
import { modulesFor, type Module } from "../core/navigation";
import { useResource, useWrite } from "../core/query";
import { useSession } from "../core/session";
import type { Product, Shift } from "../core/types";
import { dailyOverview } from "./operations/daily-model";
import { useDailyOverview, useOperationsBooks } from "./operations/daily-overview";
import {
  Button, ChartCard, ErrorNotice, Field, KpiCard, KpiGrid, Loading, MoneyBars, RecordCard, Row, Screen, Stat,
  TankGauges, colors,
} from "../ui";
import { stockKl } from "./finance/fuel-stock";

interface Dashboard {
  openShift: Shift | null;
  totals: { sales: number; fuel: number; shop: number; cash: number; credit: number };
  byTender: { tender: string; amount: number }[];
  byProduct: { product: string; amount: number }[];
  tanks: { id: string; label: string; product: string; liveQty: number | null; capacity: number | null }[];
}

function openModule(module: string) { router.push({ pathname: "/module/[module]", params: { module } }); }
function openCreateShift() { router.push({ pathname: "/shifts", params: { create: "1" } }); }

/** Soft tint chips for the home grid — distinct per tool, no card chrome. */
const ACTION_TINT: Record<string, { bg: string; fg: string }> = {
  "admin-users": { bg: "#e8eaf6", fg: "#283593" },
  sales: { bg: "#e8f5e9", fg: "#2e7d32" },
  dip: { bg: "#e3f2fd", fg: "#1565c0" },
  "stock-variation": { bg: "#e0f7fa", fg: "#00838f" },
  lube: { bg: "#fff3e0", fg: "#ef6c00" },
  staff: { bg: "#f3e5f5", fg: "#6a1b9a" },
  attendance: { bg: "#e8eaf6", fg: "#3949ab" },
  contacts: { bg: "#eceff1", fg: "#455a64" },
  credit: { bg: "#fce4ec", fg: "#c2185b" },
  ledger: { bg: "#fce4ec", fg: "#ad1457" },
  cash: { bg: "#fff8e1", fg: "#f9a825" },
  vendors: { bg: "#efebe9", fg: "#5d4037" },
  purchases: { bg: "#e0f2f1", fg: "#00695c" },
  banking: { bg: "#e3f2fd", fg: "#0277bd" },
  capital: { bg: "#ede7f6", fg: "#5e35b1" },
  expenses: { bg: "#fcebe9", fg: "#c62828" },
  dsr: { bg: "#e8f5e9", fg: "#1b5e20" },
  shifts: { bg: "#e3f2fd", fg: "#0d47a1" },
  exports: { bg: "#e0f7fa", fg: "#006064" },
  offers: { bg: "#fce4ec", fg: "#ad1457" },
};
const DEFAULT_TINT = { bg: colors.primaryLight, fg: colors.primary };

/** Modules already reachable from the tab bar — omit from the home grid. */
const TAB_BAR_MODULES = new Set(["dsr", "billing", "shifts", "attendance"]);
/** Account-drawer destinations — omit from the home grid. */
const DRAWER_MODULES = new Set(["settings", "offers", "exports", "audit", "support", "admin-support"]);

const HOME_MODULES = [
  "admin-users", "sales", "lube", "expenses", "dip", "stock-variation", "capital", "cash",
  "credit", "purchases", "banking", "vendors", "staff", "contacts",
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

export function DashboardScreen() {
  const { outletId, user } = useSession();
  const daily = useDailyOverview();
  const dashboard = useResource<Dashboard>(outletId ? scoped("/api/dashboard", outletId) : null);
  const branding = useResource<{ bannerImage?: string | null }>(outletId ? scoped("/api/dealer?images=1", outletId) : null);
  const days = weekKeys();
  const week = useOperationsBooks(days[0], days[6]);
  const allowed = user ? modulesFor(user) : [];
  const canShift = allowed.some(item => item.id === "shifts");
  const gridActions = HOME_MODULES.flatMap(id => {
    if (TAB_BAR_MODULES.has(id) || DRAWER_MODULES.has(id)) return [];
    const module = allowed.find(item => item.id === id);
    return module ? [module] : [];
  });
  const data = dashboard.data;
  const books = week.data;
  const byWeek = books ? days.map(key => {
    const stats = dailyOverview(key, books.shifts, books.sales, books.cutoff);
    return { key, label: new Date(`${key}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short" }), value: stats.sales, display: compactMoney(stats.sales) };
  }) : null;

  return <Screen title="Home" showHeading={false}
    refreshing={dashboard.isRefetching}
    onRefresh={() => { void daily.refetch(); void dashboard.refetch(); void branding.refetch(); void week.refetch(); }}>
    {user ? <View style={s.greetingRow}>
      <View style={s.greetingText}>
        <Text style={s.hello}>{dayGreeting()}</Text>
        <Text numberOfLines={1} style={s.userName}>{user.name}</Text>
        <Text style={s.subtitle}>Here’s what’s happening at your pump today.</Text>
      </View>
      <View style={s.datePill}>
        <Icon name="calendar-days" size={14} color={colors.secondary} />
        <Text style={s.dateText}>{datePillLabel()}</Text>
      </View>
    </View> : null}

    {branding.data?.bannerImage ? <Image source={{ uri: branding.data.bannerImage }} style={s.banner} resizeMode="cover" accessibilityLabel="Outlet banner" /> : null}

    {daily.isPending ? <Loading rows={2} /> : daily.error ? <ErrorNotice message={daily.error.message} retry={() => { void daily.refetch(); }} /> : daily.data ? <View style={s.kpiStack}>
      <KpiGrid>
        <KpiCard label="Total sales" value={compactMoney(daily.data.sales)} icon="fuel" wash="emerald" />
        <KpiCard label="Fuel sales" value={compactMoney(daily.data.fuel)} icon="droplets" wash="sky" />
        <KpiCard label="Shop sales" value={compactMoney(daily.data.shop)} icon="shopping-bag" wash="violet" />
      </KpiGrid>
      <KpiGrid>
        <KpiCard label="Cash" value={compactMoney(daily.data.cash)} icon="wallet" wash="amber" span="half" />
        <KpiCard label="Credit" value={compactMoney(daily.data.credit)} icon="users" wash="rose" span="half" />
      </KpiGrid>
    </View> : null}

    {canShift ? <Pressable accessibilityRole="button" onPress={openCreateShift}
      style={({ pressed }) => [s.cta, pressed && s.ctaPressed]}>
      <View style={s.ctaGlow} pointerEvents="none" />
      <View style={s.ctaOrb} pointerEvents="none" />
      <View style={s.ctaIconSkew}>
        <View style={s.ctaIconFace}>
          <Icon name="timer" size={22} color="#FFFFFF" />
        </View>
      </View>
      <View style={s.flex}>
        <Text style={s.ctaTitle}>Create shift</Text>
        <Text style={s.ctaSub}>Open the till and start recording today’s sales.</Text>
      </View>
      <View style={s.ctaArrow}>
        <Icon name="arrow-forward" size={16} color="#FFFFFF" />
      </View>
    </Pressable> : null}

    {gridActions.length ? <View style={s.grid}>
      {gridActions.map(action => <QuickTile key={action.id} module={action} />)}
    </View> : null}

    <ErrorNotice message={branding.error?.message} retry={branding.error ? () => { void branding.refetch(); } : undefined} />
    <ErrorNotice message={dashboard.error?.message} retry={dashboard.error ? () => { void dashboard.refetch(); } : undefined} />

    {data?.openShift ? <RecordCard title={data.openShift.label} subtitle={`${dateLabel(data.openShift.startsAt)} · Open shift`} badge="Open"
      onPress={allowed.some(item => item.id === "shifts") ? () => openModule("shifts") : undefined}>
      <Row><Stat label="Recorded cash sales" value={money(data.totals.cash)} /><Stat label="Recorded credit sales" value={money(data.totals.credit)} /></Row>
    </RecordCard> : null}

    <FuelRateCard />

    <ChartCard title="Fuel left in the tanks" hint="The tanker fills as fuel is left"
      aside={allowed.some(item => item.id === "dip") ? <Pressable accessibilityRole="button" onPress={() => openModule("dip")} hitSlop={8}>
        <Text style={s.link}>View all</Text>
      </Pressable> : undefined}>
      {!data && dashboard.isPending ? <Loading /> : <TankGauges tanks={(data?.tanks ?? []).map(tank => ({
        id: tank.id, label: tank.label, product: tank.product,
        live: stockKl(tank.liveQty), capacity: stockKl(tank.capacity), unit: "KL",
      }))} />}
    </ChartCard>

    <ChartCard title="Weekly sales" hint="Last 7 days">
      {week.isPending ? <Loading /> : week.error ? <ErrorNotice message={week.error.message} retry={() => { void week.refetch(); }} /> : byWeek ? <MoneyBars items={byWeek} /> : null}
    </ChartCard>
  </Screen>;
}

function QuickTile({ module }: { module: Module }) {
  const tint = ACTION_TINT[module.id] ?? DEFAULT_TINT;
  return <Pressable accessibilityRole="button" onPress={() => openModule(module.id)}
    style={({ pressed }) => [s.tile, pressed && { opacity: 0.7 }]}>
    <View style={[s.tileIcon, { backgroundColor: tint.bg }]}>
      <Icon name={module.icon} size={24} color={tint.fg} />
    </View>
    <Text numberOfLines={2} style={s.tileLabel}>{module.label}</Text>
  </Pressable>;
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
  return <ChartCard title="Fuel rates" hint="Used on shift entry and bills"
    aside={canEdit && fuels.length ? <Button title="Save rates" busy={write.busy} onPress={() => { void save(); }} /> : undefined}>
    {products.isPending ? <Loading /> : products.error ? <ErrorNotice message={products.error.message} retry={() => { void products.refetch(); }} /> : !fuels.length
      ? <Text style={s.small}>No fuel products on this outlet yet.</Text>
      : <View style={{ gap: 12 }}>{fuels.map(fuel => <Field key={fuel.id} label={`${fuel.name} · rate per litre`} keyboardType="decimal-pad" placeholder="-"
          editable={canEdit && !write.busy} value={valueOf(fuel)} onChangeText={value => setDraft(current => ({ ...current, [fuel.id]: value }))} />)}</View>}
    <ErrorNotice message={error} />
  </ChartCard>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  kpiStack: { gap: 8, width: "100%" },
  greetingRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  greetingText: { flex: 1, minWidth: 0, gap: 1 },
  hello: { fontSize: 15, fontWeight: "500", color: colors.secondary },
  userName: { fontSize: 22, fontWeight: "700", color: colors.secondary, letterSpacing: -0.4 },
  subtitle: { marginTop: 2, fontSize: 12, lineHeight: 16, color: colors.muted },
  datePill: {
    flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2,
    backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 8,
  },
  dateText: { fontSize: 12, fontWeight: "600", color: colors.secondary },
  banner: { height: 72, width: "100%", borderRadius: 14 },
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
  link: { fontSize: 14, fontWeight: "500", color: colors.primary },
  small: { color: colors.muted, fontSize: 14, lineHeight: 21 },
});
