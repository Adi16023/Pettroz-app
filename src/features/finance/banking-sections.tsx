import React, { useEffect, useRef, useState } from "react";
import { Animated, Dimensions, Easing, Modal, Pressable, StyleSheet, View } from "react-native";
import { dateLabel, money } from "../../core/format";
import { DeskCard, Empty, ErrorNotice, Screen, Stamp, type StampTone } from "../../ui";
import { DeleteAction } from "./shared";
import { Icon, type IconName } from "../../ui/icon";
import { Text } from "../../ui/typography";
import { colors, surface } from "../../ui/theme";
import { AttachmentLink } from "./attachments";
import { unpackPurchaseNote } from "./purchase-model";
import type { FinanceDoc } from "./shared";

export type BankingTab = "overview" | "pos" | "wallet";
export type BankingKind = "deposit" | "transfer" | "pos" | "wallet" | "fuel";

const BANKING_TABS: { value: BankingTab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "pos", label: "POS" },
  { value: "wallet", label: "Wallet" },
];

export function bankingKind(doc: FinanceDoc): BankingKind {
  if (doc.kind === "purchase") return "fuel";
  if (doc.category === "cash_deposit") return "deposit";
  if (doc.kind === "transfer") return "transfer";
  if (doc.category === "wallet") return "wallet";
  return "pos";
}

export function bankingKindLabel(kind: BankingKind) {
  if (kind === "deposit") return "Cash deposit";
  if (kind === "transfer") return "B2B transfer";
  if (kind === "pos") return "POS settlement";
  if (kind === "wallet") return "Wallet settlement";
  return "Fuel purchase";
}

export function bankingDay(doc: FinanceDoc) {
  return String(doc.docDate || "").slice(0, 10);
}

export function bankingParty(doc: FinanceDoc) {
  const kind = bankingKind(doc);
  if (kind === "deposit") return doc.reference || doc.note || "Cash deposit";
  if (kind === "fuel") return doc.reference || doc.partyName || "Vendor";
  return doc.docNo || doc.partyName || doc.reference || bankingKindLabel(kind);
}

export function bankingBank(doc: FinanceDoc) {
  const kind = bankingKind(doc);
  if (kind === "deposit") return doc.reference || "—";
  if (kind === "transfer") return doc.mode || doc.reference || "—";
  if (kind === "fuel") return unpackPurchaseNote(doc.note).bank || "Bank";
  return doc.docNo || doc.partyName || "—";
}

export function bankingAmount(doc: FinanceDoc) {
  return bankingKind(doc) === "fuel" ? -doc.net : doc.net;
}

function statusTone(status: string): StampTone {
  const value = status.trim().toLowerCase();
  if (value === "settled" || value === "completed" || value === "paid") return "ok";
  if (value === "cancelled" || value === "rejected" || value === "reversed") return "bad";
  if (value === "pending" || value === "difference" || value === "open") return "warn";
  return "ink";
}

function kindIcon(kind: BankingKind): IconName {
  if (kind === "deposit") return "banknote";
  if (kind === "transfer") return "landmark";
  if (kind === "pos") return "card-outline";
  if (kind === "wallet") return "wallet";
  return "fuel";
}

function kindWash(kind: BankingKind) {
  if (kind === "deposit") return s.cardDeposit;
  if (kind === "transfer") return s.cardTransfer;
  if (kind === "pos") return s.cardPos;
  if (kind === "wallet") return s.cardWallet;
  return s.cardFuel;
}

export function BankingSectionTabs({ value, onChange }: { value: BankingTab; onChange: (value: BankingTab) => void }) {
  const index = Math.max(0, BANKING_TABS.findIndex(option => option.value === value));
  const [width, setWidth] = useState(0);
  const [slide] = useState(() => new Animated.Value(index));
  const tabWidth = width > 0 ? (width - 6) / BANKING_TABS.length : 0;

  useEffect(() => {
    Animated.timing(slide, {
      toValue: index,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [index, slide]);

  const translateX = slide.interpolate({
    inputRange: [0, BANKING_TABS.length - 1],
    outputRange: [0, tabWidth * (BANKING_TABS.length - 1)],
  });

  return <View style={s.tabs} accessibilityRole="tablist" onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {tabWidth > 0 ? <Animated.View pointerEvents="none" style={[s.tabIndicator, { width: tabWidth, transform: [{ translateX }] }]} /> : null}
    {BANKING_TABS.map(option => {
      const active = option.value === value;
      return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(option.value)}
        style={({ pressed }) => [s.tab, pressed && s.pressed]}>
        <Text style={[s.tabText, active && s.tabTextActive]} numberOfLines={1} adjustsFontSizeToFit>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

export function BankingActions({ actions }: { actions: { label: string; icon: IconName; onPress: () => void }[] }) {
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
        <View style={[s.menu, { top: place.top, left: place.left }]}>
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

export function BankingCard({ doc, onPress, neutral = false }: { doc: FinanceDoc; onPress: () => void; neutral?: boolean }) {
  const kind = bankingKind(doc);
  const party = bankingParty(doc);
  const amount = bankingAmount(doc);
  return <Pressable accessibilityRole="button" accessibilityLabel={`${party} banking details`} onPress={onPress}
    style={({ pressed }) => [s.card, !neutral && kindWash(kind), pressed && s.pressed]}>
    <View style={s.mark}><Icon name={kindIcon(kind)} size={24} color={colors.primary} /></View>
    <View style={s.flex}>
      <Text style={s.name} numberOfLines={2}>{party}</Text>
      <Text style={s.meta} numberOfLines={2}>{bankingBank(doc)} · {dateLabel(doc.docDate)} · {doc.reference || doc.note || bankingKindLabel(kind)}</Text>
      <View style={s.stamps}>
        <Stamp label={bankingKindLabel(kind)} tone="ink" />
        <Stamp label={doc.status.replace(/_/g, " ")} tone={statusTone(doc.status)} />
      </View>
    </View>
    <View style={s.side}>
      <Text style={[s.amount, amount < 0 ? s.amountOut : neutral && amount > 0 ? s.amountIn : null]}>{money(amount)}</Text>
      <Text style={s.amountHint}>{kind === "pos" || kind === "wallet" ? `Net ${money(doc.net)}` : doc.mode || bankingKindLabel(kind)}</Text>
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

export function BankingDetail({ doc, dealer, error, busy, onEdit, onSettle, onDelete }: {
  doc: FinanceDoc;
  dealer: boolean;
  error: string | null;
  busy: boolean;
  onEdit: () => void;
  onSettle: () => void;
  onDelete: (reason: string) => Promise<void>;
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const kind = bankingKind(doc);
  const editable = dealer && kind !== "fuel";
  const actions = [
    ...(editable ? [{ label: "Edit", icon: "pencil" as IconName, onPress: onEdit }] : []),
    ...(editable && doc.kind === "settlement" && doc.status !== "settled" ? [{ label: "Mark settled", icon: "checkmark-circle" as IconName, onPress: onSettle }] : []),
    ...(editable ? [{ label: "Delete record", icon: "trash" as IconName, onPress: () => setDeleteOpen(true) }] : []),
  ];
  const note = kind === "fuel" ? unpackPurchaseNote(doc.note) : null;
  const about = [
    { label: "Date", value: dateLabel(doc.docDate) },
    { label: "Type", value: bankingKindLabel(kind) },
    { label: kind === "deposit" ? "Bank" : kind === "fuel" ? "Vendor" : "Provider", value: bankingParty(doc) },
    { label: "Bank / mode", value: bankingBank(doc) },
    { label: "Status", value: doc.status.replace(/_/g, " ") },
    { label: "Reference", value: doc.reference || "—" },
    { label: "Mode", value: doc.mode || "—" },
    ...(note?.bank ? [{ label: "Paid from", value: note.bank }] : []),
    ...(doc.note && kind !== "fuel" ? [{ label: "Note", value: doc.note }] : []),
    ...(note?.remarks ? [{ label: "Remarks", value: note.remarks }] : []),
  ];
  const difference = doc.kind === "settlement" ? doc.amount - doc.net - (doc.charges ?? 0) : 0;

  return <Screen title={bankingParty(doc)} showHeading={false}>
    <ErrorNotice message={error} />
    <View style={[s.hero, kindWash(kind)]}>
      <View style={s.heroTop}>
        <View style={s.markLarge}><Icon name={kindIcon(kind)} size={28} color={colors.primary} /></View>
        <View style={s.flex}>
          <Text style={s.heroName} numberOfLines={2}>{bankingParty(doc)}</Text>
          <Text style={s.meta}>{bankingKindLabel(kind)} · {dateLabel(doc.docDate)}</Text>
          <View style={s.stamps}>
            <Stamp label={doc.status.replace(/_/g, " ")} tone={statusTone(doc.status)} />
            <Stamp label={bankingKindLabel(kind)} tone="ink" />
          </View>
        </View>
        <BankingActions actions={actions} />
      </View>
      <View style={s.heroMoney}>
        <Text style={s.caption}>Amount</Text>
        <Text style={s.heroAmount}>{money(bankingAmount(doc))}</Text>
      </View>
    </View>
    <View style={s.metrics}>
      <View style={[s.metric, s.metricAmount]}>
        <Text style={s.metricLabel}>{kind === "pos" || kind === "wallet" ? "Gross" : "Amount"}</Text>
        <Text style={s.metricValue}>{money(doc.amount)}</Text>
      </View>
      <View style={[s.metric, s.metricNet]}>
        <Text style={s.metricLabel}>Net</Text>
        <Text style={s.metricValue}>{money(doc.net)}</Text>
      </View>
      <View style={[s.metric, s.metricQty]}>
        <Text style={s.metricLabel}>Charges</Text>
        <Text style={s.metricValue}>{money(doc.charges ?? 0)}</Text>
      </View>
      <View style={[s.metric, s.metricLines]}>
        <Text style={s.metricLabel}>{kind === "pos" || kind === "wallet" ? "Difference" : "Mode"}</Text>
        <Text style={s.metricValue}>{kind === "pos" || kind === "wallet" ? money(difference) : doc.mode || "—"}</Text>
      </View>
    </View>
    <DeskCard title="About" hint="Banking details">
      <AboutGrid rows={about} />
    </DeskCard>
    {doc.lines?.length ? <DeskCard title="Products" hint={`${doc.lines.length} line${doc.lines.length === 1 ? "" : "s"}`}>
      {doc.lines.map((line, index) => <View key={line.id ?? index} style={[s.line, index > 0 && s.lineSplit]}>
        <View style={s.lineMark}><Icon name={kindIcon(kind)} size={16} color={colors.primary} /></View>
        <View style={s.flex}>
          <Text style={s.name}>{line.productName || line.description || `Product ${index + 1}`}</Text>
          <Text style={s.meta}>{line.qty} × {money(line.rate)}</Text>
        </View>
        <Text style={s.amount}>{money(line.amount)}</Text>
      </View>)}
    </DeskCard> : null}
    {kind === "fuel" ? <Empty text="Fuel paid from bank is recorded on the purchase. Edit it from Purchases." /> : null}
    <AttachmentLink id={doc.attachment || doc.note?.match(/^File id:\s*(.+)$/m)?.[1]?.trim()} />
    {busy ? <Text style={s.meta}>Saving…</Text> : null}
    {editable ? <DeleteAction busy={busy} hideTrigger open={deleteOpen} onOpenChange={setDeleteOpen} onDelete={onDelete} /> : null}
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
  menu: { position: "absolute", width: 210, backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 4, shadowColor: "#333333", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.14, shadowRadius: 18, elevation: 8, borderWidth: 1, borderColor: colors.border },
  menuItem: { minHeight: 46, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  menuSplit: { borderTopWidth: 1, borderTopColor: colors.border },
  menuLabel: { fontSize: 14, fontWeight: "600", color: colors.ink, flexShrink: 1 },
  card: { ...surface, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  cardDeposit: { backgroundColor: "#f0fdf4" },
  cardTransfer: { backgroundColor: "#eff6ff" },
  cardPos: { backgroundColor: "#eef2ff" },
  cardWallet: { backgroundColor: "#faf8ff" },
  cardFuel: { backgroundColor: "#fffafa" },
  mark: { width: 52, height: 52, borderRadius: 14, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  markLarge: { width: 64, height: 64, borderRadius: 18, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: "600", color: colors.ink },
  meta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  stamps: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  side: { alignItems: "flex-end", gap: 2 },
  amount: { fontSize: 14, fontWeight: "700", color: colors.ink },
  amountIn: { color: "#047857" },
  amountOut: { color: colors.primary },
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
