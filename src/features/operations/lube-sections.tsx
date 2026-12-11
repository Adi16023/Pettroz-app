import React, { useEffect, useState } from "react";
import { Animated, Easing, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { money, quantity, today, dateLabel } from "../../core/format";
import type { Document, DocumentLine, Product } from "../../core/types";
import {
  DateField, DeskCard, DeskRow, DeskSearch, Empty, FilterChips, InfoRows, KpiCard, KpiGrid, Label, Screen, Stamp, Stat,
} from "../../ui";
import { Icon } from "../../ui/icon";
import { Text } from "../../ui/typography";
import { colors, surface } from "../../ui/theme";
export type LubeTab = "overview" | "stock" | "sales";

export function ProductMark({ uri, name, size = 48, muted }: { uri?: string | null; name?: string; size?: number; muted?: boolean }) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const radius = size >= 68 ? 18 : 14;
  if (uri && failedUri !== uri) {
    return <Image source={{ uri }} accessibilityLabel={name ? `${name} image` : "Product image"} onError={() => setFailedUri(uri)}
      style={{ width: size, height: size, borderRadius: radius, backgroundColor: colors.subtle }} resizeMode="cover" />;
  }
  return <View style={[s.mark, { width: size, height: size, borderRadius: radius }, muted && s.markMuted]}>
    <Icon name="oil" size={Math.round(size * 0.46)} color={muted ? colors.muted : colors.primary} />
  </View>;
}

const LUBE_TABS: { value: LubeTab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "stock", label: "Stock" },
  { value: "sales", label: "Sales" },
];

export function LubeSectionTabs({ value, onChange }: { value: LubeTab; onChange: (value: LubeTab) => void }) {
  const index = Math.max(0, LUBE_TABS.findIndex(option => option.value === value));
  const [width, setWidth] = useState(0);
  const [slide] = useState(() => new Animated.Value(index));
  const tabWidth = width > 0 ? (width - 6) / LUBE_TABS.length : 0;

  useEffect(() => {
    Animated.timing(slide, {
      toValue: index,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [index, slide]);

  const translateX = slide.interpolate({
    inputRange: [0, LUBE_TABS.length - 1],
    outputRange: [0, tabWidth * (LUBE_TABS.length - 1)],
  });

  return <View style={s.tabs} accessibilityRole="tablist" onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {tabWidth > 0 ? <Animated.View pointerEvents="none" style={[s.tabIndicator, { width: tabWidth, transform: [{ translateX }] }]} /> : null}
    {LUBE_TABS.map(option => {
      const active = option.value === value;
      return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(option.value)}
        style={({ pressed }) => [s.tab, pressed && s.pressed]}>
        <Text style={[s.tabText, active && s.tabTextActive]}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

type Movement = { productId: string; kind: "purchase" | "sale" | "adjustment"; qty: number; at: string };
export type StockRange = "week" | "last-week" | "month" | "last-month" | "custom";
export type StockView = { productId: string; range: StockRange; from: string; to: string };

function addDays(day: string, amount: number) {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() + amount);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function weekdayMonday(day: string) {
  return (new Date(`${day}T12:00:00`).getDay() + 6) % 7;
}

function stockBounds(range: StockRange, from: string, to: string) {
  const current = today();
  const monday = addDays(current, -weekdayMonday(current));
  if (range === "week") return { from: monday, to: current };
  if (range === "last-week") {
    const start = addDays(monday, -7);
    return { from: start, to: addDays(start, 6) };
  }
  if (range === "month") return { from: `${current.slice(0, 7)}-01`, to: current };
  if (range === "last-month") {
    const first = new Date(`${current.slice(0, 7)}-01T12:00:00`);
    first.setDate(0);
    const end = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}-${String(first.getDate()).padStart(2, "0")}`;
    return { from: `${end.slice(0, 7)}-01`, to: end };
  }
  const start = from || current;
  const end = to || current;
  return start <= end ? { from: start, to: end } : { from: end, to: start };
}

function stockPeriods(from: string, to: string, weekly: boolean) {
  const periods: { day: string; from: string; to: string }[] = [];
  for (let day = from; day <= to;) {
    if (!weekly) {
      periods.push({ day, from: day, to: day });
      day = addDays(day, 1);
      continue;
    }
    const weekEnd = addDays(day, 6 - weekdayMonday(day));
    const end = weekEnd < to ? weekEnd : to;
    periods.push({ day: end, from: day, to: end });
    day = addDays(end, 1);
  }
  return periods;
}

function shortDay(day: string) {
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function weekdayLabel(day: string) {
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short" });
}

function matchProduct(line: DocumentLine, products: Product[]) {
  if (line.productId) {
    const byId = products.find(product => product.id === line.productId);
    if (byId) return byId;
  }
  const name = (line.productName || line.description || "").trim().toLowerCase();
  if (!name) return undefined;
  return products.find(product => product.name.trim().toLowerCase() === name);
}

function shopProducts(products: Product[]) {
  return products.filter(product => product.kind !== "fuel");
}

export function shopMovements(documents: Document[], products: Product[]): Movement[] {
  const catalog = shopProducts(products);
  return documents.flatMap(doc => {
    const kind = doc.kind === "purchase" || doc.kind === "sale" || doc.kind === "adjustment" ? doc.kind : null;
    if (!kind || doc.status.toLowerCase() === "cancelled") return [];
    const at = String(doc.docDate || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(at)) return [];
    return doc.lines.flatMap(line => {
      const product = matchProduct(line, catalog);
      if (!product) return [];
      const received = (line as DocumentLine & { qtyReceived?: number | null }).qtyReceived;
      const qty = kind === "purchase" ? Number(received ?? line.qty) : kind === "sale" ? -Math.abs(Number(line.qty)) : Number(line.qty);
      if (!Number.isFinite(qty) || qty === 0) return [];
      return [{ productId: product.id, kind, qty, at }];
    });
  });
}

function stockOnDay(current: number, movements: Movement[], day: string, currentDay: string) {
  const later = movements.filter(movement => movement.at > day && movement.at <= currentDay).reduce((sum, movement) => sum + movement.qty, 0);
  return Math.round((current - later) * 100) / 100;
}

export function isShopSale(doc: Document, products: Product[]) {
  if (doc.kind !== "sale" || doc.status === "cancelled" || doc.category === "shift_fuel" || doc.category === "other_income") return false;
  if (doc.category === "shift_lube") return true;
  const catalog = shopProducts(products);
  return doc.lines.some(line => Boolean(matchProduct(line, catalog)));
}

function saleDay(doc: Document) {
  return String(doc.docDate || "").slice(0, 10);
}

function saleProducts(doc: Document, products: Product[]) {
  const catalog = shopProducts(products);
  return doc.lines.map(line => matchProduct(line, catalog)).filter((product): product is Product => Boolean(product));
}

function paymentLabel(mode: string | null | undefined) {
  const value = (mode || "cash").trim();
  return value ? value.replace(/_/g, " ") : "cash";
}

export function LubeStockPanel({ products, documents, loading, error, onOpen, onOpenStock }: {
  products: Product[];
  documents: Document[];
  loading: boolean;
  error?: string | null;
  onOpen: (product: Product) => void;
  onOpenStock: (view: StockView) => void;
}) {
  const catalog = shopProducts(products);
  const [search, setSearch] = useState("");
  const [productId, setProductId] = useState("all");
  const [range, setRange] = useState<StockRange>("week");
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const bounds = stockBounds(range, from, to);
  const weekly = range === "month" || range === "last-month";
  const periods = stockPeriods(bounds.from, bounds.to, weekly);
  const movements = shopMovements(documents, catalog);
  const currentDay = today();
  const query = search.trim().toLowerCase();
  const rows = catalog.filter(product => (productId === "all" || product.id === productId) && product.name.toLowerCase().includes(query));
  const purchased = rows.reduce((sum, product) => sum + movements.filter(movement => movement.productId === product.id && movement.kind === "purchase" && movement.at >= bounds.from && movement.at <= bounds.to).reduce((total, movement) => total + movement.qty, 0), 0);
  const sold = rows.reduce((sum, product) => sum + movements.filter(movement => movement.productId === product.id && movement.kind === "sale" && movement.at >= bounds.from && movement.at <= bounds.to).reduce((total, movement) => total + Math.abs(movement.qty), 0), 0);
  const current = rows.reduce((sum, product) => sum + (product.onHand ?? 0), 0);

  return <>
    <KpiGrid>
      <KpiCard label="Products" value={String(rows.length)} icon="oil" />
      <KpiCard label="Restocked" value={quantity(purchased)} icon="package-check" wash="cash" />
      <KpiCard label="Sold" value={quantity(sold)} icon="shopping-cart" wash="fuel" />
      <KpiCard label="Current stock" value={quantity(current)} icon="package" wash="upi" />
    </KpiGrid>
    <DeskSearch value={search} onChangeText={setSearch} placeholder="Search stock" />
    <FilterChips label="Product" value={productId} onChange={setProductId} options={[{ value: "all", label: "All products" }, ...catalog.map(product => ({ value: product.id, label: product.name }))]} />
    <FilterChips label="Period" value={range} onChange={value => setRange(value as StockRange)} options={[
      { value: "week", label: "This week" },
      { value: "last-week", label: "Last week" },
      { value: "month", label: "This month" },
      { value: "last-month", label: "Last month" },
      { value: "custom", label: "Custom dates" },
    ]} />
    {range === "custom" ? <View style={s.dates}>
      <DateField label="From" value={from} onChange={setFrom} />
      <DateField label="To" value={to} onChange={setTo} />
    </View> : null}
    <Label muted>Closing quantity by product · {dateLabel(bounds.from)} – {dateLabel(bounds.to)}</Label>
    {error ? <Empty text={error} /> : null}
    {rows.map(product => {
      const productMoves = movements.filter(movement => movement.productId === product.id);
      const onHand = product.onHand ?? 0;
      const low = onHand <= (product.minQty ?? 0);
      const fmcg = product.kind === "fmcg";
      return <Pressable key={product.id} accessibilityRole="button" accessibilityLabel={`Full stock view for ${product.name}`}
        onPress={() => onOpenStock({ productId: product.id, range, from, to })}
        style={({ pressed }) => [s.stockCard, fmcg ? s.stockCardFmcg : s.stockCardLube, pressed && s.pressed]}>
        <View style={s.stockHead}>
          <ProductMark uri={product.imageUrl} name={product.name} size={46} muted={product.active === false} />
          <View style={s.flex}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${product.name} product details`} onPress={() => onOpen(product)} hitSlop={6}>
              <Text style={s.stockName}>{product.name}</Text>
            </Pressable>
            <Text style={s.stockMeta}>{fmcg ? "FMCG" : "Lubricant"} · {product.unit || "units"}</Text>
          </View>
          <View style={[s.stockNow, low ? s.stockNowLow : s.stockNowOk]}>
            <Text style={s.stockNowLabel}>Current</Text>
            <Text style={[s.stockNowValue, low && s.stockLow]}>{quantity(onHand)}</Text>
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.days}>
          {periods.map(period => {
            const qty = stockOnDay(onHand, productMoves, period.day, currentDay);
            const tone = qty <= 0 ? s.dayEmpty : qty <= (product.minQty ?? 0) ? s.dayLow : s.dayOk;
            const qtyTone = qty <= 0 ? s.dayQtyEmpty : qty <= (product.minQty ?? 0) ? s.dayQtyLow : s.dayQtyOk;
            return <View key={period.day} style={[s.day, tone]}>
              <Text style={s.dayLabel}>{period.from === period.to ? shortDay(period.day) : `${shortDay(period.from)}–${shortDay(period.to)}`}</Text>
              <Text style={s.dayHint}>{period.from === period.to ? weekdayLabel(period.day) : "Week"}</Text>
              <Text style={[s.dayQty, qtyTone]}>{quantity(qty)}</Text>
            </View>;
          })}
        </ScrollView>
        <Text style={s.stockHint}>Tap the card for the full stock view</Text>
      </Pressable>;
    })}
    {!loading && !rows.length ? <Empty text="No products match this stock view." /> : null}
  </>;
}

export function LubeSalesPanel({ products, documents, loading, onOpen }: {
  products: Product[];
  documents: Document[];
  loading: boolean;
  onOpen: (sale: Document) => void;
}) {
  const catalog = shopProducts(products);
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState("all");
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [productId, setProductId] = useState("all");
  const [kind, setKind] = useState("all");
  const [pay, setPay] = useState("all");
  const sales = documents.filter(doc => isShopSale(doc, catalog));
  const modes = [...new Set(["cash", "upi", "card", "credit", ...sales.map(doc => (doc.mode || "cash").trim().toLowerCase())])];
  const bounds = period === "today" ? { from: today(), to: today() }
    : period === "week" ? stockBounds("week", from, to)
    : period === "month" ? stockBounds("month", from, to)
    : period === "custom" ? stockBounds("custom", from, to)
    : null;
  const query = search.trim().toLowerCase();
  const rows = sales.filter(doc => {
    const day = saleDay(doc);
    if (bounds && (day < bounds.from || day > bounds.to)) return false;
    const matched = saleProducts(doc, catalog);
    if (productId !== "all" && !matched.some(product => product.id === productId) && !doc.lines.some(line => line.productId === productId)) return false;
    if (kind !== "all" && !matched.some(product => product.kind === kind)) return false;
    if (pay !== "all" && (doc.mode || "cash").trim().toLowerCase() !== pay) return false;
    const haystack = `${doc.docNo ?? ""} ${doc.partyName ?? ""} ${doc.vehicle ?? ""} ${doc.lines.map(line => line.productName || line.description || "").join(" ")}`.toLowerCase();
    return haystack.includes(query);
  }).sort((a, b) => saleDay(b).localeCompare(saleDay(a)));
  const posted = rows.filter(doc => !["cancelled", "draft", "rejected", "reversed"].includes(doc.status));

  return <>
    <KpiGrid>
      <KpiCard featured label="Sales value" value={money(posted.reduce((sum, doc) => sum + doc.net, 0))} icon="banknote" />
      <KpiCard label="Sales" value={String(posted.length)} icon="shopping-cart" wash="shop" />
    </KpiGrid>
    <DeskSearch value={search} onChangeText={setSearch} placeholder="Search sale, customer or product" />
    <FilterChips label="Period" value={period} onChange={setPeriod} options={[
      { value: "all", label: "All dates" },
      { value: "today", label: "Today" },
      { value: "week", label: "This week" },
      { value: "month", label: "This month" },
      { value: "custom", label: "Custom dates" },
    ]} />
    {period === "custom" ? <View style={s.dates}>
      <DateField label="From" value={from} onChange={setFrom} />
      <DateField label="To" value={to} onChange={setTo} />
    </View> : null}
    <FilterChips label="Product" value={productId} onChange={setProductId} options={[{ value: "all", label: "All products" }, ...catalog.map(product => ({ value: product.id, label: product.name }))]} />
    <FilterChips label="Category" value={kind} onChange={setKind} options={[{ value: "all", label: "All categories" }, { value: "lube", label: "Lubricants" }, { value: "fmcg", label: "FMCG" }]} />
    <FilterChips label="Payment" value={pay} onChange={setPay} options={[{ value: "all", label: "All payment modes" }, ...modes.map(mode => ({ value: mode, label: paymentLabel(mode) }))]} />
    {rows.map(doc => <DeskRow key={doc.id} title={doc.docNo || doc.partyName || "Shop sale"}
      subtitle={`${dateLabel(saleDay(doc))} · ${paymentLabel(doc.mode)} · ${doc.lines.map(line => line.productName || line.description).filter(Boolean).join(", ") || "Product"}`}
      meta={`${doc.partyName || "Walk-in"}${doc.vehicle ? ` · ${doc.vehicle}` : ""}`}
      amount={money(doc.net)} badge={doc.status} onPress={() => onOpen(doc)} />)}
    {!loading && !rows.length ? <Empty text="No shop sales match these filters." /> : null}
  </>;
}

export function LubeTopSellers({ products, documents, onOpen }: {
  products: Product[];
  documents: Document[];
  onOpen: (product: Product) => void;
}) {
  const catalog = shopProducts(products);
  const amounts = new Map(catalog.map(product => [product.id, { product, amount: 0, qty: 0 }]));
  for (const doc of documents) {
    if (!isShopSale(doc, catalog)) continue;
    for (const line of doc.lines) {
      const product = matchProduct(line, catalog);
      const row = product ? amounts.get(product.id) : undefined;
      if (!row) continue;
      row.amount += Number(line.amount ?? Number(line.qty) * Number(line.rate)) || 0;
      row.qty += Number(line.qty) || 0;
    }
  }
  const ranked = [...amounts.values()].sort((a, b) => b.amount - a.amount || a.product.name.localeCompare(b.product.name)).slice(0, 5);
  const max = Math.max(...ranked.map(row => row.amount), 1);
  const barColors = [colors.primary, "#0284c7", "#7c3aed", "#059669", "#d97706"];
  return <DeskCard title="Top selling products" hint="Sales amount by product">
    {ranked.length ? ranked.map((row, index) => <Pressable key={row.product.id} accessibilityRole="button" accessibilityLabel={`${row.product.name} product details`}
      onPress={() => onOpen(row.product)} style={({ pressed }) => [s.seller, index > 0 && s.sellerSplit, pressed && s.pressed]}>
      <ProductMark uri={row.product.imageUrl} name={row.product.name} size={40} muted={row.product.active === false} />
      <View style={s.flex}>
        <View style={s.sellerHead}>
          <Text style={s.stockName} numberOfLines={1}>{row.product.name}</Text>
          <Text style={s.sellerAmount}>{money(row.amount)}</Text>
        </View>
        <Text style={s.stockMeta}>{row.product.kind === "fmcg" ? "FMCG" : "Lubricant"} · Sold {quantity(row.qty)}</Text>
        <View style={s.sellerTrack}>
          <View style={[s.sellerFill, { width: `${row.amount > 0 ? Math.max(row.amount / max * 100, 4) : 0}%`, backgroundColor: barColors[index % barColors.length] }]} />
        </View>
      </View>
    </Pressable>) : <Empty text="No products to rank yet." />}
  </DeskCard>;
}

export function LubeProductCard({ product, onPress }: { product: Product; onPress: () => void }) {
  const onHand = product.onHand ?? 0;
  const low = onHand <= (product.minQty ?? 0);
  const inactive = product.active === false;
  const fmcg = product.kind === "fmcg";
  const unit = product.unit || "units";
  return <Pressable accessibilityRole="button" accessibilityLabel={`${product.name} product details`} onPress={onPress}
    style={({ pressed }) => [s.productCard, fmcg ? s.productFmcg : s.productLube, inactive && s.productInactive, pressed && s.pressed]}>
    <ProductMark uri={product.imageUrl} name={product.name} size={56} muted={inactive} />
    <View style={s.flex}>
      <Text style={s.stockName} numberOfLines={2}>{product.name}</Text>
      <Text style={s.stockMeta}>{fmcg ? "FMCG" : "Lubricant"} · {quantity(onHand)} {unit}</Text>
      <View style={s.productStamps}>
        <Stamp label={inactive ? "Inactive" : low ? "Low stock" : "In stock"} tone={inactive ? "ink" : low ? "warn" : "ok"} />
        <Stamp label={fmcg ? "FMCG" : "Lubricant"} tone="ink" />
      </View>
    </View>
    <View style={s.productSide}>
      <Text style={s.productPrice}>{money(product.sellingPrice)}</Text>
      <Icon name="chevron-forward" size={18} color={colors.muted} />
    </View>
  </Pressable>;
}

export function LubeStockDetail({ view, products, documents, onOpenProduct }: {
  view: StockView;
  products: Product[];
  documents: Document[];
  onOpenProduct: (product: Product) => void;
}) {
  const product = products.find(item => item.id === view.productId);
  if (!product) return <Screen title="Stock"><Empty text="This product is no longer available." /></Screen>;
  const bounds = stockBounds(view.range, view.from, view.to);
  const movements = shopMovements(documents, products).filter(movement => movement.productId === product.id);
  const currentDay = today();
  const onHand = product.onHand ?? 0;
  const unit = product.unit || "units";
  const days: string[] = [];
  for (let day = bounds.from; day <= bounds.to; day = addDays(day, 1)) days.push(day);
  const opening = stockOnDay(onHand, movements, addDays(bounds.from, -1), currentDay);
  const closing = stockOnDay(onHand, movements, bounds.to, currentDay);
  const inRange = movements.filter(movement => movement.at >= bounds.from && movement.at <= bounds.to);
  const purchased = inRange.filter(movement => movement.kind === "purchase").reduce((sum, movement) => sum + movement.qty, 0);
  const sold = inRange.filter(movement => movement.kind === "sale").reduce((sum, movement) => sum + Math.abs(movement.qty), 0);
  const adjusted = inRange.filter(movement => movement.kind === "adjustment").reduce((sum, movement) => sum + movement.qty, 0);
  const low = onHand <= (product.minQty ?? 0);

  return <Screen title={product.name} showHeading={false}>
    <View style={s.detailHero}>
      <View style={s.detailHeroTop}>
        <ProductMark uri={product.imageUrl} name={product.name} size={68} muted={product.active === false} />
        <View style={s.flex}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${product.name} product details`} onPress={() => onOpenProduct(product)}>
            <Text style={s.detailName}>{product.name}</Text>
          </Pressable>
          <Text style={s.stockMeta}>{product.kind === "fmcg" ? "FMCG" : "Lubricant"} · {unit}</Text>
          <Text style={s.stockHint}>Tap the product name for product details</Text>
        </View>
      </View>
      <View style={s.detailStats}>
        <View style={[s.detailStat, s.detailOpen]}><Text style={s.detailOpenLabel}>Opening</Text><Text style={s.detailOpenValue}>{quantity(opening)} {unit}</Text></View>
        <View style={[s.detailStat, s.detailClose]}><Text style={s.detailCloseLabel}>Closing</Text><Text style={s.detailCloseValue}>{quantity(closing)} {unit}</Text></View>
        <View style={[s.detailStat, low ? s.detailNowLow : s.detailNow]}><Text style={low ? s.detailNowLowLabel : s.detailNowLabel}>Current</Text><Text style={low ? s.detailNowLowValue : s.detailNowValue}>{quantity(onHand)} {unit}</Text></View>
      </View>
    </View>
    <KpiGrid>
      <KpiCard label="Restocked" value={quantity(purchased)} icon="package-check" wash="cash" />
      <KpiCard label="Sold" value={quantity(sold)} icon="shopping-cart" wash="fuel" />
      <KpiCard label="Adjusted" value={quantity(adjusted)} icon="package" wash="upi" />
    </KpiGrid>
    <DeskCard title="Daily closing stock" hint={`${dateLabel(bounds.from)} – ${dateLabel(bounds.to)}`}>
      {days.map((day, index) => {
        const qty = stockOnDay(onHand, movements, day, currentDay);
        const dayMoves = movements.filter(movement => movement.at === day);
        const dayIn = dayMoves.filter(movement => movement.kind === "purchase").reduce((sum, movement) => sum + movement.qty, 0);
        const dayOut = dayMoves.filter(movement => movement.kind === "sale").reduce((sum, movement) => sum + Math.abs(movement.qty), 0);
        const dayAdjust = dayMoves.filter(movement => movement.kind === "adjustment").reduce((sum, movement) => sum + movement.qty, 0);
        const moved = Boolean(dayIn || dayOut || dayAdjust);
        const tone = qty <= 0 ? s.dayEmpty : qty <= (product.minQty ?? 0) ? s.dayLow : s.dayOk;
        const qtyTone = qty <= 0 ? s.dayQtyEmpty : qty <= (product.minQty ?? 0) ? s.dayQtyLow : s.dayQtyOk;
        return <View key={day} style={[s.detailRow, index > 0 && s.detailSplit, tone]}>
          <View style={s.flex}>
            <Text style={s.stockName}>{shortDay(day)} · {weekdayLabel(day)}</Text>
            {moved ? <View style={s.moveRow}>
              {dayIn ? <View style={[s.moveChip, s.moveIn]}><Text style={s.moveInText}>In {quantity(dayIn)}</Text></View> : null}
              {dayOut ? <View style={[s.moveChip, s.moveOut]}><Text style={s.moveOutText}>Sold {quantity(dayOut)}</Text></View> : null}
              {dayAdjust ? <View style={[s.moveChip, s.moveAdjust]}><Text style={s.moveAdjustText}>Adjusted {quantity(dayAdjust)}</Text></View> : null}
            </View> : <Text style={s.stockMeta}>No stock movement</Text>}
          </View>
          <Text style={[s.detailQty, qtyTone]}>{quantity(qty)} {unit}</Text>
        </View>;
      })}
      {!days.length ? <Empty text="No days in this stock period." /> : null}
    </DeskCard>
  </Screen>;
}

export function LubeSaleDetail({ sale, products }: { sale: Document; products: Product[] }) {
  const matched = saleProducts(sale, products);
  return <Screen title={sale.docNo || "Shop sale"}>
    <DeskCard title={sale.status} hint={`${dateLabel(saleDay(sale))} · ${paymentLabel(sale.mode)}`}>
      <InfoRows rows={[
        { label: "Customer", value: sale.partyName || "Walk-in" },
        { label: "Vehicle", value: sale.vehicle || "No vehicle" },
        { label: "Category", value: matched[0]?.kind === "fmcg" ? "FMCG" : matched.length ? "Lubricant" : sale.category || "Shop sale" },
        { label: "Reference", value: sale.reference || "—" },
        { label: "Note", value: sale.note || "No note" },
      ]} />
    </DeskCard>
    {sale.lines.map((line, index) => <DeskRow key={line.id ?? index} title={line.productName || line.description || "Product"}
      subtitle={`${quantity(line.qty)} × ${money(line.rate)}`} amount={money(line.amount)} />)}
    <Stat label="Net amount" value={money(sale.net)} />
    {sale.category?.startsWith("shift_") ? <Label muted>Edit this generated sale through its shift entry, not as a separate document.</Label> : null}
  </Screen>;
}

const s = StyleSheet.create({
  tabs: { flexDirection: "row", backgroundColor: "#ece7e2", borderRadius: 12, padding: 3 },
  tabIndicator: { position: "absolute", top: 3, bottom: 3, left: 3, borderRadius: 10, backgroundColor: colors.secondary },
  tab: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, zIndex: 1 },
  tabText: { fontSize: 14, fontWeight: "600", color: colors.muted },
  tabTextActive: { color: colors.secondaryForeground },
  pressed: { opacity: 0.75 },
  dates: { gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  mark: { backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  markMuted: { backgroundColor: colors.subtle },
  stockCard: { ...surface, padding: 14, gap: 12 },
  stockCardLube: { backgroundColor: "#fffafa" },
  stockCardFmcg: { backgroundColor: "#faf8ff" },
  stockHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  stockName: { fontSize: 16, fontWeight: "600", color: colors.ink },
  stockMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  stockNow: { alignItems: "flex-end", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  stockNowOk: { backgroundColor: "#ecfdf5" },
  stockNowLow: { backgroundColor: "#fffbeb" },
  stockNowLabel: { fontSize: 11, fontWeight: "600", color: colors.muted },
  stockNowValue: { fontSize: 16, fontWeight: "700", color: colors.ink },
  stockLow: { color: colors.warning },
  days: { gap: 6, paddingRight: 4 },
  day: { minWidth: 64, borderRadius: 10, backgroundColor: colors.background, paddingHorizontal: 8, paddingVertical: 8, alignItems: "center", gap: 2 },
  dayOk: { backgroundColor: "#ecfdf5" },
  dayEmpty: { backgroundColor: "#fef2f2" },
  dayLow: { backgroundColor: "#fffbeb" },
  dayLabel: { fontSize: 11, fontWeight: "600", color: colors.ink },
  dayHint: { fontSize: 10, color: colors.muted },
  dayQty: { fontSize: 14, fontWeight: "700", color: colors.ink, marginTop: 2 },
  dayQtyOk: { color: "#047857" },
  dayQtyLow: { color: "#a16207" },
  dayQtyEmpty: { color: "#b91c1c" },
  stockHint: { fontSize: 12, color: colors.muted },
  detailHero: { ...surface, padding: 16, gap: 12, backgroundColor: "#fff7f6" },
  detailHeroTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  detailName: { fontSize: 20, fontWeight: "700", color: colors.primary },
  detailStats: { flexDirection: "row", gap: 8 },
  detailStat: { flex: 1, borderRadius: 12, padding: 10, gap: 2 },
  detailOpen: { backgroundColor: "#e0f2fe" },
  detailOpenLabel: { fontSize: 11, fontWeight: "700", color: "#075985" },
  detailOpenValue: { fontSize: 14, fontWeight: "700", color: "#0c4a6e" },
  detailClose: { backgroundColor: "#d1fae5" },
  detailCloseLabel: { fontSize: 11, fontWeight: "700", color: "#047857" },
  detailCloseValue: { fontSize: 14, fontWeight: "700", color: "#065f46" },
  detailNow: { backgroundColor: "#ede9fe" },
  detailNowLabel: { fontSize: 11, fontWeight: "700", color: "#6d28d9" },
  detailNowValue: { fontSize: 14, fontWeight: "700", color: "#5b21b6" },
  detailNowLow: { backgroundColor: "#fef3c7" },
  detailNowLowLabel: { fontSize: 11, fontWeight: "700", color: "#92400e" },
  detailNowLowValue: { fontSize: 14, fontWeight: "700", color: "#a16207" },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10 },
  detailSplit: { marginTop: 4 },
  detailQty: { fontSize: 14, fontWeight: "700", color: colors.ink },
  moveRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  moveChip: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  moveIn: { backgroundColor: "#d1fae5" },
  moveInText: { fontSize: 11, fontWeight: "700", color: "#047857" },
  moveOut: { backgroundColor: "#dbeafe" },
  moveOutText: { fontSize: 11, fontWeight: "700", color: "#1d4ed8" },
  moveAdjust: { backgroundColor: "#fef3c7" },
  moveAdjustText: { fontSize: 11, fontWeight: "700", color: "#92400e" },
  productCard: { ...surface, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  productLube: { backgroundColor: "#fffafa" },
  productFmcg: { backgroundColor: "#faf8ff" },
  productInactive: { opacity: 0.78 },
  productStamps: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  productSide: { alignItems: "flex-end", gap: 6 },
  productPrice: { fontSize: 14, fontWeight: "700", color: colors.ink },
  seller: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  sellerSplit: { borderTopWidth: 1, borderTopColor: colors.border },
  sellerHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  sellerAmount: { fontSize: 13, fontWeight: "700", color: colors.ink },
  sellerTrack: { height: 6, borderRadius: 999, backgroundColor: colors.subtle, overflow: "hidden", marginTop: 6 },
  sellerFill: { height: 6, borderRadius: 999 },
});
