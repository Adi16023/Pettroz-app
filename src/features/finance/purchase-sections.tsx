import React, { useEffect, useRef, useState } from "react";
import { Animated, Dimensions, Easing, Modal, Pressable, StyleSheet, View } from "react-native";
import { dateLabel, money, quantity } from "../../core/format";
import { DeskCard, Empty, ErrorNotice, InfoRows, Screen, Stamp, type StampTone } from "../../ui";
import { DeleteAction } from "./shared";
import { Icon, type IconName } from "../../ui/icon";
import { Text } from "../../ui/typography";
import { colors, surface } from "../../ui/theme";
import { AttachmentLink } from "./attachments";
import { klAsLitres } from "./fuel-stock";
import { unpackPurchaseNote } from "./purchase-model";
import { docParty, type FinanceDoc } from "./shared";

export type PurchaseTab = "overview" | "orders";
export type PurchaseKind = "fuel" | "shop" | "order" | "payment";

const PURCHASE_TABS: { value: PurchaseTab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "orders", label: "Orders" },
];

export function purchaseKind(doc: FinanceDoc): PurchaseKind {
  if (doc.kind === "purchase_order") return "order";
  if (doc.kind === "payment" || doc.kind === "receipt") return "payment";
  if (doc.category === "lube") return "shop";
  return "fuel";
}

export function purchaseKindLabel(kind: PurchaseKind) {
  if (kind === "shop") return "Lube / product";
  if (kind === "order") return "Purchase order";
  if (kind === "payment") return "Vendor payment";
  return "Fuel";
}

export function purchasePaid(status: string) {
  const value = status.trim().toLowerCase();
  return value === "paid" || value === "completed";
}

export function purchasePartial(status: string) {
  return status.trim().toLowerCase().includes("partial");
}

export function purchaseUnpaid(status: string) {
  return !purchasePaid(status) && !purchasePartial(status);
}

export function orderOpen(status: string) {
  const value = status.trim().toLowerCase();
  return value !== "received" && value !== "cancelled";
}

export function purchaseDay(doc: FinanceDoc) {
  return String(doc.docDate || "").slice(0, 10);
}

export function purchaseProducts(doc: FinanceDoc) {
  return doc.lines.map(line => line.productName || line.description || "").filter(Boolean);
}

export function fuelLitres(doc: FinanceDoc, received = true) {
  return doc.lines.reduce((total, line) => total + klAsLitres(received ? line.qtyReceived ?? line.qty : line.qty), 0);
}

export function shopQty(doc: FinanceDoc) {
  return doc.lines.reduce((total, line) => total + (Number(line.qty) || 0), 0);
}

function statusTone(status: string): StampTone {
  const value = status.trim().toLowerCase();
  if (purchasePaid(value) || value === "received") return "ok";
  if (value === "cancelled" || value === "rejected" || value === "reversed") return "bad";
  if (purchasePartial(value) || purchaseUnpaid(value) || value === "draft" || value === "sent" || value === "open") return "warn";
  return "ink";
}

function kindIcon(kind: PurchaseKind): IconName {
  if (kind === "shop") return "oil";
  if (kind === "order") return "clipboard-list";
  if (kind === "payment") return "cash";
  return "fuel";
}

function kindWash(kind: PurchaseKind) {
  if (kind === "shop") return s.cardShop;
  if (kind === "order") return s.cardOrder;
  if (kind === "payment") return s.cardPay;
  return s.cardFuel;
}

export function PurchaseSectionTabs({ value, onChange }: { value: PurchaseTab; onChange: (value: PurchaseTab) => void }) {
  const index = Math.max(0, PURCHASE_TABS.findIndex(option => option.value === value));
  const [width, setWidth] = useState(0);
  const [slide] = useState(() => new Animated.Value(index));
  const tabWidth = width > 0 ? (width - 6) / PURCHASE_TABS.length : 0;

  useEffect(() => {
    Animated.timing(slide, {
      toValue: index,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [index, slide]);

  const translateX = slide.interpolate({
    inputRange: [0, PURCHASE_TABS.length - 1],
    outputRange: [0, tabWidth * (PURCHASE_TABS.length - 1)],
  });

  return <View style={s.tabs} accessibilityRole="tablist" onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {tabWidth > 0 ? <Animated.View pointerEvents="none" style={[s.tabIndicator, { width: tabWidth, transform: [{ translateX }] }]} /> : null}
    {PURCHASE_TABS.map(option => {
      const active = option.value === value;
      return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(option.value)}
        style={({ pressed }) => [s.tab, pressed && s.pressed]}>
        <Text style={[s.tabText, active && s.tabTextActive]} numberOfLines={1} adjustsFontSizeToFit>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

export function PurchaseActions({ actions }: { actions: { label: string; icon: IconName; onPress: () => void }[] }) {
  const anchor = useRef<{ measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void } | null>(null);
  const closedAt = useRef(0);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, left: 0 });
  if (!actions.length) return null;

  function close() {
    closedAt.current = Date.now();
    setOpen(false);
  }

  function toggle() {
    if (Date.now() - closedAt.current < 350) return;
    if (open) {
      close();
      return;
    }
    anchor.current?.measureInWindow((x, y, width, height) => {
      const window = Dimensions.get("window");
      const menuWidth = 210;
      const menuHeight = actions.length * 46 + 8;
      const left = Math.max(12, Math.min(x + width - menuWidth, window.width - menuWidth - 12));
      const below = y + height + 6;
      const top = below + menuHeight > window.height - 12 ? Math.max(12, y - menuHeight - 6) : below;
      setPlace({ top, left });
      setOpen(true);
    });
  }

  return <>
    <View ref={node => { anchor.current = node as typeof anchor.current; }} collapsable={false}>
      <Pressable accessibilityRole="button" accessibilityLabel="Actions" accessibilityState={{ expanded: open }} onPress={toggle}
        style={({ pressed }) => [s.actionsButton, pressed && s.pressed]}>
        <Text style={s.actionsLabel}>Actions</Text>
        <Icon name="chevron-down" size={16} color={colors.ink} />
      </Pressable>
    </View>
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <View style={s.menuRoot} pointerEvents="box-none">
        <Pressable accessibilityRole="button" accessibilityLabel="Close actions" pointerEvents="auto" onPress={close} onPressIn={close} style={s.backdrop} />
        <View style={[s.menu, s.actionsMenu, { top: place.top, left: place.left }]}>
          {actions.map((action, index) => <Pressable key={action.label} accessibilityRole="button" onPress={() => { close(); action.onPress(); }}
            style={({ pressed }) => [s.menuItem, index > 0 && s.menuSplit, pressed && s.pressed]}>
            <Icon name={action.icon} size={16} color={colors.primary} />
            <Text style={s.menuLabel}>{action.label}</Text>
          </Pressable>)}
        </View>
      </View>
    </Modal>
  </>;
}

export function PurchaseCard({ doc, onPress }: { doc: FinanceDoc; onPress: () => void }) {
  const kind = purchaseKind(doc);
  const products = purchaseProducts(doc);
  const vendor = docParty(doc) || doc.partyName || "Vendor";
  const qty = kind === "fuel" ? `${quantity(fuelLitres(doc))} L` : kind === "payment" ? doc.mode || "Payment" : `${quantity(shopQty(doc))} ${kind === "order" ? "ordered" : "units"}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${doc.docNo || vendor} purchase details`} onPress={onPress}
    style={({ pressed }) => [s.card, kindWash(kind), pressed && s.pressed]}>
    <View style={s.mark}><Icon name={kindIcon(kind)} size={24} color={colors.primary} /></View>
    <View style={s.flex}>
      <Text style={s.name} numberOfLines={2}>{doc.docNo || vendor}</Text>
      <Text style={s.meta} numberOfLines={2}>{vendor} · {dateLabel(doc.docDate)} · {products.join(", ") || purchaseKindLabel(kind)}</Text>
      <View style={s.stamps}>
        <Stamp label={purchaseKindLabel(kind)} tone="ink" />
        <Stamp label={doc.status.replace(/_/g, " ")} tone={statusTone(doc.status)} />
      </View>
    </View>
    <View style={s.side}>
      <Text style={s.amount}>{money(doc.net)}</Text>
      <Text style={s.amountHint}>{qty}</Text>
      <Icon name="chevron-forward" size={18} color={colors.muted} />
    </View>
  </Pressable>;
}

function AboutGrid({ rows }: { rows: { label: string; value: string }[] }) {
  const pairs: { label: string; value: string }[][] = [];
  for (let index = 0; index < rows.length; index += 2) pairs.push(rows.slice(index, index + 2));
  return <View style={s.aboutSheet}>
    {pairs.map((pair, index) => <View key={pair[0].label} style={[s.aboutLine, index > 0 && s.aboutSplit]}>
      {pair.map((item, column) => <React.Fragment key={item.label}>
        {column > 0 ? <View style={s.aboutRule} /> : null}
        <View style={s.aboutCol}>
          <Text style={s.aboutLabel}>{item.label}</Text>
          <Text style={s.aboutValue}>{item.value}</Text>
        </View>
      </React.Fragment>)}
      {pair.length === 1 ? <View style={s.aboutCol} /> : null}
    </View>)}
  </View>;
}

export function PurchaseDetail({ doc, dealer, error, busy, onEdit, onPay, onSent, onDelete, children }: {
  doc: FinanceDoc;
  dealer: boolean;
  error: string | null;
  busy: boolean;
  onEdit: () => void;
  onPay: () => void;
  onSent: () => void;
  onDelete: (reason: string) => Promise<void>;
  children?: React.ReactNode;
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const kind = purchaseKind(doc);
  const note = unpackPurchaseNote(doc.note);
  const vendor = docParty(doc) || "Vendor";
  const actions = dealer ? [
    ...(["purchase", "purchase_order"].includes(doc.kind) ? [{ label: "Edit", icon: "pencil" as IconName, onPress: onEdit }] : []),
    ...(doc.kind === "purchase" ? [{ label: "Record payment", icon: "cash" as IconName, onPress: onPay }] : []),
    ...(doc.kind === "purchase_order" && doc.status === "draft" ? [{ label: "Mark order sent", icon: "checkmark-circle" as IconName, onPress: onSent }] : []),
    { label: "Delete record", icon: "trash" as IconName, onPress: () => setDeleteOpen(true) },
  ] : [];
  const about = [
    { label: "Date", value: dateLabel(doc.docDate) },
    { label: "Vendor", value: vendor },
    { label: "Invoice", value: doc.docNo || "—" },
    { label: "Type", value: purchaseKindLabel(kind) },
    { label: "Status", value: doc.status.replace(/_/g, " ") },
    { label: "Mode", value: doc.mode || "—" },
    ...(doc.dueDate ? [{ label: "Expected / due", value: dateLabel(doc.dueDate) }] : []),
    ...(note.tank ? [{ label: "Tank", value: note.tank }] : []),
    ...(note.delivery ? [{ label: "Delivery", value: note.delivery }] : []),
    ...(note.driver ? [{ label: "Driver", value: note.driver }] : []),
    ...(note.contact ? [{ label: "Contact", value: note.contact }] : []),
    ...(note.vehicle || doc.vehicle ? [{ label: "Vehicle", value: note.vehicle || doc.vehicle || "—" }] : []),
    ...(note.batch ? [{ label: "Batch", value: note.batch }] : []),
    ...(note.gst ? [{ label: "GST", value: note.gst }] : []),
    ...(note.pay ? [{ label: "Paid from", value: note.pay }] : []),
    ...(note.bank ? [{ label: "Bank", value: note.bank }] : []),
    ...(note.remarks ? [{ label: "Remarks", value: note.remarks }] : []),
  ];
  const received = kind === "fuel" ? `${quantity(fuelLitres(doc))} L` : kind === "order" ? quantity(shopQty(doc)) : quantity(doc.lines.reduce((total, line) => total + Number(line.qtyReceived ?? line.qty ?? 0), 0));

  return <Screen title={doc.docNo || vendor} showHeading={false}>
    <ErrorNotice message={error} />
    <View style={[s.hero, kindWash(kind)]}>
      <View style={s.heroTop}>
        <View style={s.markLarge}><Icon name={kindIcon(kind)} size={28} color={colors.primary} /></View>
        <View style={s.flex}>
          <Text style={s.heroName} numberOfLines={2}>{doc.docNo || vendor}</Text>
          <Text style={s.meta}>{vendor} · {purchaseKindLabel(kind)}</Text>
          <View style={s.stamps}>
            <Stamp label={doc.status.replace(/_/g, " ")} tone={statusTone(doc.status)} />
            <Stamp label={purchaseKindLabel(kind)} tone="ink" />
          </View>
        </View>
        <PurchaseActions actions={actions} />
      </View>
      <View style={s.heroMoney}>
        <Text style={s.caption}>Amount</Text>
        <Text style={s.heroAmount}>{money(doc.net)}</Text>
      </View>
    </View>
    <View style={s.metrics}>
      <View style={[s.metric, s.metricAmount]}>
        <Text style={s.metricLabel}>Invoice amount</Text>
        <Text style={s.metricValue}>{money(doc.amount)}</Text>
      </View>
      <View style={[s.metric, s.metricNet]}>
        <Text style={s.metricLabel}>Net</Text>
        <Text style={s.metricValue}>{money(doc.net)}</Text>
      </View>
      <View style={[s.metric, s.metricQty]}>
        <Text style={s.metricLabel}>{kind === "fuel" ? "Litres received" : kind === "order" ? "Ordered" : "Quantity"}</Text>
        <Text style={s.metricValue}>{received}</Text>
      </View>
      <View style={[s.metric, s.metricLines]}>
        <Text style={s.metricLabel}>Products</Text>
        <Text style={s.metricValue}>{String(doc.lines.length)}</Text>
      </View>
    </View>
    <DeskCard title="About" hint="Purchase details">
      <AboutGrid rows={about} />
    </DeskCard>
    <DeskCard title="Products" hint={doc.lines.length ? `${doc.lines.length} line${doc.lines.length === 1 ? "" : "s"}` : "None recorded"}>
      {doc.lines.length ? doc.lines.map((line, index) => {
        const qty = kind === "fuel" ? `${quantity(klAsLitres(line.qty))} L` : quantity(line.qty);
        const got = line.qtyReceived == null ? null : kind === "fuel" ? `${quantity(klAsLitres(line.qtyReceived))} L` : quantity(line.qtyReceived);
        return <View key={line.id ?? index} style={[s.line, index > 0 && s.lineSplit]}>
          <View style={s.lineMark}><Icon name={kindIcon(kind)} size={16} color={colors.primary} /></View>
          <View style={s.flex}>
            <Text style={s.name}>{line.productName || line.description || `Product ${index + 1}`}</Text>
            <Text style={s.meta}>{qty} × {money(line.rate)}{got ? ` · Received ${got}` : ""}</Text>
          </View>
          <Text style={s.amount}>{money(line.amount)}</Text>
        </View>;
      }) : <Empty text="No products on this purchase." />}
    </DeskCard>
    {note.fileName ? <DeskCard title="Invoice file"><InfoRows rows={[{ label: "File", value: note.fileName }]} /></DeskCard> : null}
    <AttachmentLink id={doc.attachment || doc.note?.match(/^File id:\s*(.+)$/m)?.[1]?.trim()} />
    {busy ? <Text style={s.meta}>Saving…</Text> : null}
    {dealer ? <DeleteAction busy={busy} hideTrigger open={deleteOpen} onOpenChange={setDeleteOpen} onDelete={onDelete} /> : null}
    {children}
  </Screen>;
}

const s = StyleSheet.create({
  tabs: { flexDirection: "row", backgroundColor: "#ece7e2", borderRadius: 12, padding: 3 },
  tabIndicator: { position: "absolute", top: 3, bottom: 3, left: 3, borderRadius: 10, backgroundColor: colors.secondary },
  tab: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 2, zIndex: 1 },
  tabText: { fontSize: 14, fontWeight: "600", color: colors.muted },
  tabTextActive: { color: colors.secondaryForeground },
  pressed: { opacity: 0.75 },
  actionsButton: { minHeight: 36, borderRadius: 10, backgroundColor: colors.subtle, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 4 },
  actionsLabel: { fontSize: 13, fontWeight: "700", color: colors.ink },
  menuRoot: { flex: 1, width: "100%", height: "100%" },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  menu: { position: "absolute", width: 280, backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 4, shadowColor: "#333333", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.14, shadowRadius: 18, elevation: 8, borderWidth: 1, borderColor: colors.border },
  actionsMenu: { width: 210 },
  menuItem: { minHeight: 46, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  menuSplit: { borderTopWidth: 1, borderTopColor: colors.border },
  menuLabel: { fontSize: 14, fontWeight: "600", color: colors.ink, flexShrink: 1 },
  card: { ...surface, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  cardFuel: { backgroundColor: "#fffafa" },
  cardShop: { backgroundColor: "#faf8ff" },
  cardOrder: { backgroundColor: "#fffbeb" },
  cardPay: { backgroundColor: "#f0fdf4" },
  mark: { width: 52, height: 52, borderRadius: 14, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  markLarge: { width: 64, height: 64, borderRadius: 18, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: "600", color: colors.ink },
  meta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  stamps: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  side: { alignItems: "flex-end", gap: 2 },
  amount: { fontSize: 14, fontWeight: "700", color: colors.ink },
  amountHint: { fontSize: 11, color: colors.muted },
  hero: { ...surface, padding: 16, gap: 12 },
  heroTop: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  heroName: { fontSize: 20, fontWeight: "700", color: colors.ink },
  heroMoney: { gap: 2 },
  caption: { fontSize: 12, fontWeight: "600", color: colors.muted },
  heroAmount: { fontSize: 22, fontWeight: "700", color: colors.ink },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { ...surface, width: "48%", flexGrow: 1, padding: 14, gap: 4 },
  metricAmount: { backgroundColor: "#ecfdf5" },
  metricNet: { backgroundColor: "#eff6ff" },
  metricQty: { backgroundColor: "#fffbeb" },
  metricLines: { backgroundColor: "#f5f3ff" },
  metricLabel: { fontSize: 12, fontWeight: "600", color: colors.muted },
  metricValue: { fontSize: 14, fontWeight: "600", color: colors.ink },
  aboutSheet: { gap: 0 },
  aboutLine: { flexDirection: "row", alignItems: "stretch", paddingVertical: 10 },
  aboutSplit: { borderTopWidth: 1, borderTopColor: colors.border },
  aboutCol: { flex: 1, minWidth: 0, gap: 4, paddingHorizontal: 2 },
  aboutRule: { width: 1, backgroundColor: colors.border, marginHorizontal: 10 },
  aboutLabel: { fontSize: 11, fontWeight: "600", color: colors.muted, letterSpacing: 0.3, textTransform: "uppercase" },
  aboutValue: { fontSize: 14, fontWeight: "600", color: colors.ink },
  line: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  lineSplit: { borderTopWidth: 1, borderTopColor: colors.border },
  lineMark: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
});
