import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Animated, BackHandler, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useIsFocused, useNavigation, usePreventRemove } from "expo-router/react-navigation";
import { api, messageOf, scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { money, quantity, today, validDate, required, numberInput, dateLabel } from "../../core/format";
import type { Shift, Party, Equipment, ApiRecord } from "../../core/types";
import { DENOMINATION_COINS, DENOMINATIONS, drawerCashFromCounts } from "../../core/denominations";
import { discountForSale, offerAppliesToFuel, offerIsActive, saleAfterDiscount, type OfferDiscountInput } from "../../core/offer-discount";
import { expenseCategoryVisual, useExpenseCategories } from "../../core/expense-categories";
import { lubeLineAmount } from "../../core/lube-amount";
import {
  Screen, Section, Row, Label, Field, Picker, Button, ErrorNotice, Empty, Stat, Tabs, Loading, DateField, TimeField,
  DenominationMark, KpiCard, KpiGrid, Stamp, productColor, SearchableCustomerSelect, VehicleNumberSelect, SaveShiftDialog, SheetModal,
} from "../../ui";
import type { CustomerOption, KpiWash, StampTone } from "../../ui";
import { isIndianMobile, normalizeIndianMobile } from "../../core/validation";
import { Icon, shiftTypeMark, type IconName } from "../../ui/icon";
import { Text, TextInput } from "../../ui/typography";
import { colors, fonts, surface } from "../../ui/theme";
import { FormActions, QueryState, managers, permitted, useClock, useFeedback, useFormBack } from "./common";
import { uuid } from "./audit-model";
import { buildShiftPayload } from "./shift-payload";
import { ScanReadingSheet } from "./scan-reading";
import { entryFreshness } from "./shift-entry-query";
import { businessDayKey, cutoffOf, overlapsDay } from "./daily-model";
import { useCompactTabBar } from "../../core/tab-bar";
import { registerNestedBack, useNestedBackId } from "../../ui/nested-back";
import { uploadFinanceFile } from "../finance/attachments";
import {
  groupNozzlesByPump, shiftTypeAtTime, shiftTypesFromDealer, type ShiftTemplate,
} from "../../core/shift-types";

type Duty = { partyId: string; partyName: string; nozzleId: string | null; windowStart: string; windowEnd: string; checkedOutAt: string | null };
export type ShiftDetail = Shift & { duties: Duty[] };
type Nozzle = { id: string; label: string; fuel: string; opening: number; closing: number; test: number; rate: number; offerId?: string | null; discount?: number };
type ShopRow = {
  productId: string; productName?: string; qty: number; rate: number; discount?: number; gst?: number; mode: string;
  customerId?: string | null; customerName?: string; phone?: string;
  vehicle?: string; note?: string; docNo?: string; time?: string; at?: string;
};
type ShopProduct = { id: string; name: string; rate: number; discount?: number; gst?: number };
type ContactRow = ApiRecord & { name?: string; phone?: string; tab?: string; vehicle?: string; company?: string };
type Payment = { mode: string; customer?: string; reference?: string; amount: number; at?: string };
type Expense = { category: string; amount: number; mode: string; note?: string };
type Adjustment = { type: string; amount: number; note: string };
type Credit = { kind: string; customerId: string | null; name: string; phone: string; vehicle: string; amount: number };
type Entry = ApiRecord & {
  totals?: Record<string, number>;
  remarks?: string;
  lubeNotes?: string;
  paymentNotes?: string;
  amountNotes?: Record<string, string>;
  weather?: string;
  footfall?: string;
  events?: string;
  otherNotes?: string;
  attachments?: string[];
  incident?: Record<string, string>;
  handover?: Record<string, string>;
  creditSales?: Credit[];
  creditReceipts?: Credit[];
};
type Bundle = {
  shift: Shift & { entry: Entry; dsrLocked: boolean; cashierIds: string[]; cashierNames: string[] };
  nozzles: Nozzle[]; lubes: ShopRow[]; payments: Payment[]; expenses: Expense[];
  adjustment: { type: string; amount: number; note: string } | null;
  adjustments?: { type: string; amount: number; note: string }[];
  products: ShopProduct[];
  staff: { id: string; name: string }[];
  creditCustomers: { id: string; name: string; phone: string; vehicle: string }[];
  tempCreditCustomers: { id: string; name: string; phone: string; vehicle: string }[];
  creditSales: Credit[]; creditReceipts: Credit[]; cashReceipts: { id: string; amount: number; at: string; userName: string; counts?: Record<string, number> }[];
  offers?: OfferDiscountInput[];
  vehicles?: string[];
};
type Mode = { id?: string; code: string; name: string; active: boolean };
export function useModes() {
  const outletId = useSession(s => s.outletId);
  return useResource<Mode[]>(outletId ? scoped("/api/payment-methods", outletId) : null);
}
const standardModes = ["cash", "card", "upi", "credit", "fleet", "temp_credit", "other"];
export const modeOptions = standardModes.map(value => ({ value, label: value.replace("_", " ").toUpperCase() }));

/** Matches web `shift-entry` STEPS — one focused task per screen on mobile. */
const ENTRY_STEPS = [
  { title: "Shift Details", short: "Details" },
  { title: "Lubes", short: "Lubes" },
  { title: "Credit Sales", short: "Credit" },
  { title: "Payments Summary", short: "Payments" },
  { title: "Expenses", short: "Expenses" },
  { title: "Additional Details", short: "Notes" },
  { title: "Review & Submit", short: "Review" },
] as const;

const PAY_SUMMARY: { code: string; label: string; wash: KpiWash; icon: IconName }[] = [
  { code: "cash", label: "Cash Received", wash: "cash", icon: "cash" },
  { code: "credit", label: "Credit Sales", wash: "rose", icon: "bill" },
  { code: "upi", label: "UPI Received", wash: "amber", icon: "wallet" },
  { code: "card", label: "Card Received", wash: "sky", icon: "card-outline" },
  { code: "fleet", label: "Fleet Card", wash: "fleet", icon: "card-outline" },
  { code: "temp_credit", label: "Temporary Credit", wash: "violet", icon: "ticket" },
];

function statusTone(status: Shift["status"]): StampTone {
  if (status === "open") return "ok";
  if (status === "upcoming") return "warn";
  return "bad";
}

function statusLabel(status: Shift["status"]) {
  if (status === "open") return "In Progress";
  if (status === "upcoming") return "Upcoming";
  return "Closed";
}

/** Fill GST / discount from the product catalog when the saved line omitted them (web parity). */
function normalizeShopRow(row: ShopRow, products: ShopProduct[]): ShopRow {
  const product = products.find(p => p.id === row.productId);
  return {
    ...row,
    discount: row.discount == null ? (product?.discount ?? 0) : Number(row.discount) || 0,
    gst: row.gst == null ? (Number(product?.gst) || 0) : Number(row.gst) || 0,
    customerId: row.customerId ?? null,
    customerName: row.customerName ?? "",
    phone: row.phone ?? "",
    vehicle: row.vehicle ?? "",
  };
}

function lubeCustomerReady(row: ShopRow) {
  const name = (row.customerName ?? "").trim();
  if (!name) return true;
  return isIndianMobile(row.phone ?? "");
}

function clockRange(startsAt: string, endsAt: string) {
  const opts: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
  return `${new Date(startsAt).toLocaleTimeString([], opts)} – ${new Date(endsAt).toLocaleTimeString([], opts)}`;
}

function cashGap(shift: Shift) {
  if (shift.declaredCash == null) return null;
  return Math.round((shift.declaredCash - shift.expectedCash) * 100) / 100;
}

function staffIdsOn(shift: Shift) {
  return [...new Set((shift.duties ?? []).map(duty => duty.partyId).filter((id): id is string => Boolean(id)))];
}

export function ShiftsScreen({ mine }: { mine: boolean }) {
  const { outletId, user } = useSession();
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ create?: string | string[] }>();
  const shifts = useResource<Shift[]>(outletId ? scoped("/api/shifts", outletId) : null);
  const dealer = useResource<{ desk?: { businessDayEnd?: string } }>(outletId ? scoped("/api/dealer", outletId) : null);
  const [selected, setSelected] = useState<string | null>(null);
  const [create, setCreate] = useState(false);
  const [summary, setSummary] = useState(false);
  const [status, setStatus] = useState("all");
  const summaryBackId = useNestedBackId();
  useEffect(() => {
    if (!summary || selected || create) return;
    const key = {};
    return registerNestedBack(() => { setSummary(false); setStatus("all"); }, summaryBackId, key);
  }, [summary, selected, create, summaryBackId]);
  const createParam = Array.isArray(params.create) ? params.create[0] : params.create;
  const [appliedCreateParam, setAppliedCreateParam] = useState<string | undefined>();
  if ((createParam === "1" || createParam === "true") && appliedCreateParam !== createParam) {
    setAppliedCreateParam(createParam);
    setCreate(true);
  }
  if (createParam !== "1" && createParam !== "true" && appliedCreateParam) setAppliedCreateParam(undefined);
  useEffect(() => {
    if (createParam !== "1" && createParam !== "true") return;
    router.setParams({ create: undefined });
  }, [createParam]);
  // Nested only (entry / create / summary). Gate on focus so other tabs (Overview) keep the raised Billing FAB —
  // inactive tab screens stay mounted in Expo Router.
  const nested = Boolean(selected) || create || summary;
  useCompactTabBar(focused && nested);
  if (create) return <ShiftForm onBack={() => setCreate(false)} />;
  if (selected) return <ShiftEntryScreen id={selected} onBack={() => setSelected(null)} />;
  const cutoff = cutoffOf(dealer.data?.desk?.businessDayEnd);
  const todayDay = businessDayKey(new Date().toISOString(), cutoff);
  const all = shifts.data ?? [];
  // Main Shifts page = today's desk list (web defaults date filter to today).
  // Shift Summary = full history across days.
  const todayShifts = all.filter(shift => overlapsDay(shift, todayDay, cutoff));
  const summaryShifts = [...all].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
  const source = summary ? summaryShifts : todayShifts;
  const rows = status === "all" ? source : source.filter(row => row.status === status);
  const openToday = todayShifts.filter(shift => shift.status === "open");
  const upcomingToday = todayShifts.filter(shift => shift.status === "upcoming");
  const rostered = new Set(todayShifts.flatMap(staffIdsOn));
  const onDuty = new Set(openToday.flatMap(staffIdsOn));
  const shortageCount = todayShifts.filter(shift => {
    const gap = cashGap(shift);
    return gap != null && gap > 0;
  }).length;
  const collectedCash = todayShifts.reduce((sum, shift) => {
    const totals = shift.entry && typeof shift.entry === "object" ? shift.entry.totals : null;
    const fromTotals = totals && typeof totals === "object" ? Number((totals as Record<string, unknown>).cash) : NaN;
    if (Number.isFinite(fromTotals) && fromTotals > 0) return sum + fromTotals;
    if (shift.declaredCash != null) return sum + shift.declaredCash;
    return sum;
  }, 0);
  const summaryOpen = summaryShifts.filter(shift => shift.status === "open").length;
  const summaryClosed = summaryShifts.filter(shift => shift.status === "closed").length;
  const summaryUpcoming = summaryShifts.filter(shift => shift.status === "upcoming").length;
  const canCreate = managers(user);
  const heading = summary ? "Shift Summary" : mine ? "My shift" : "Shifts";
  return <Screen
    title={heading}
    showHeading={false}
    refreshing={shifts.isRefetching || dealer.isRefetching}
    onRefresh={() => { void shifts.refetch(); void dealer.refetch(); }}
  >
    <View style={listStyles.heading}>
      <Text accessibilityRole="header" style={listStyles.headingTitle}>{heading}</Text>
      <View style={listStyles.actions}>
        {summary ? null : <Button title="Shift Summary" variant="secondary" onPress={() => { setSummary(true); setStatus("all"); }} />}
        {canCreate ? <Button title="Create shift" onPress={() => setCreate(true)} /> : null}
      </View>
    </View>
    {summary ? <View style={listStyles.summaryKpis}>
      <View style={listStyles.summaryKpi}><KpiCard label="Total" value={String(summaryShifts.length)} icon="calendar-days" wash="pos" /></View>
      <View style={listStyles.summaryKpi}><KpiCard label="Open" value={String(summaryOpen)} icon="timer" wash="clear" /></View>
      <View style={listStyles.summaryKpi}><KpiCard label="Closed" value={String(summaryClosed)} icon="checkmark-circle" wash="alert" /></View>
      <View style={listStyles.summaryKpi}><KpiCard label="Upcoming" value={String(summaryUpcoming)} icon="time" wash="credit" /></View>
    </View> : <>
      <KpiGrid>
        <KpiCard label="Active Shifts" value={String(openToday.length)} icon="time" wash="fuel" />
        <KpiCard label="Staff On Shift" value={`${onDuty.size}/${rostered.size}`} icon="users" wash="shop" />
        <KpiCard label="Cash collected" value={money(collectedCash)} icon="cash" wash="cash" />
      </KpiGrid>
      <KpiGrid>
        <KpiCard label="Shortage" value={String(shortageCount)} icon="alert-circle" wash="alert" span="half" />
        <KpiCard label="Upcoming Shift" value={String(upcomingToday.length)} icon="timer" wash="pos" span="half" />
      </KpiGrid>
    </>}
    <Tabs value={status} options={[{ value: "all", label: "All" }, { value: "open", label: "Open" }, { value: "upcoming", label: "Upcoming" }, { value: "closed", label: "Closed" }]} onChange={setStatus} />
    <QueryState query={shifts} />
    <QueryState query={dealer} />
    {user?.role === "staff" ? <Label muted>Only your assigned, active duties are shown. Shift entry requires an assigned cashier.</Label> : null}
    {rows.map(shift => <ShiftCard key={shift.id} shift={shift} onPress={() => setSelected(shift.id)} />)}
    {!shifts.isLoading && !rows.length ? <Empty text={summary ? "No shifts on this desk." : "No shifts scheduled today."} /> : null}
  </Screen>;
}

function ShiftCard({ shift, onPress }: { shift: Shift; onPress: () => void }) {
  const user = useSession(s => s.user);
  const detail = useResource<ShiftDetail>(user?.role === "staff" ? `/api/shifts/${shift.id}` : null);
  if (user?.role === "staff") {
    if (detail.isLoading) return <Loading />;
    if (detail.error) return <ErrorNotice message={`Could not check duty for ${shift.label}.`} retry={() => { void detail.refetch(); }} />;
    const assigned = detail.data?.duties.some(duty => duty.partyId === user.id && !duty.checkedOutAt);
    const cashier = Array.isArray(shift.entry.cashierIds) && shift.entry.cashierIds.includes(user.id);
    if ((!assigned && !cashier) || shift.approvedBy) return null;
  }
  const mark = shiftTypeMark(shift.label);
  const MarkIcon = mark.icon;
  const duties = shift.duties ?? detail.data?.duties ?? [];
  const staffCount = new Set(duties.map(duty => duty.partyId).filter(Boolean)).size;
  const nozzleCount = new Set(duties.map(duty => duty.nozzleId).filter(Boolean)).size;
  const cashiers = Array.isArray(shift.entry.cashierNames)
    ? (shift.entry.cashierNames as string[]).filter(Boolean)
    : [];
  const gap = cashGap(shift);
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [listStyles.card, pressed && listStyles.pressed]}>
    <View style={listStyles.cardTop}>
      <View style={[listStyles.mark, { backgroundColor: mark.chip }]}>
        <MarkIcon size={18} color={mark.tint} />
      </View>
      <View style={listStyles.cardCopy}>
        <Text style={listStyles.cardTitle}>{shift.label}</Text>
        <Text style={listStyles.cardMeta}>{dateLabel(shift.startsAt)} · {clockRange(shift.startsAt, shift.endsAt)}</Text>
      </View>
      <Stamp label={statusLabel(shift.status)} tone={statusTone(shift.status)} />
      <Icon name="chevron-forward" size={18} color={colors.muted} />
    </View>
    <View style={listStyles.metrics}>
      <View style={listStyles.metric}>
        <Icon name="cash" size={14} color={colors.muted} />
        <Text style={listStyles.metricText}>Expected {money(shift.expectedCash)}</Text>
      </View>
      <View style={listStyles.metric}>
        <Icon name="wallet" size={14} color={colors.muted} />
        <Text style={listStyles.metricText}>Declared {shift.declaredCash == null ? "—" : money(shift.declaredCash)}</Text>
      </View>
    </View>
    <View style={listStyles.metrics}>
      <View style={listStyles.metric}>
        <Icon name="users" size={14} color={colors.muted} />
        <Text style={listStyles.metricText}>{staffCount ? `${staffCount} staff` : cashiers.length ? cashiers.join(", ") : "No staff"}</Text>
      </View>
      <View style={listStyles.metric}>
        <Icon name="fuel" size={14} color={colors.muted} />
        <Text style={listStyles.metricText}>{nozzleCount ? `${nozzleCount} nozzles` : "No nozzles"}</Text>
      </View>
      {gap == null ? null : <View style={listStyles.metric}>
        <Icon name={gap > 0 ? "alert-circle" : "checkmark-circle"} size={14} color={gap > 0 ? colors.danger : colors.success} />
        <Text style={[listStyles.metricText, { color: gap > 0 ? colors.danger : gap < 0 ? "#047857" : colors.muted }]}>
          {gap === 0 ? "Balanced" : gap > 0 ? `Short ${money(gap)}` : `Excess ${money(Math.abs(gap))}`}
        </Text>
      </View>}
    </View>
  </Pressable>;
}

const listStyles = StyleSheet.create({
  heading: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  headingTitle: { flex: 1, fontSize: 26, fontWeight: "600", color: colors.ink, letterSpacing: -0.5, fontFamily: fonts.semibold },
  actions: { flexDirection: "row", flexWrap: "nowrap", gap: 8, alignItems: "center", flexShrink: 0 },
  summaryKpis: { flexDirection: "row", flexWrap: "nowrap", gap: 8, width: "100%" },
  summaryKpi: { flex: 1, minWidth: 0 },
  card: { ...surface, padding: 16, gap: 12 },
  pressed: { opacity: 0.85 },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  mark: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cardCopy: { flex: 1, gap: 2, minWidth: 0 },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
  cardMeta: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: "40%", flexGrow: 1 },
  metricText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink, flexShrink: 1 },
});

const entryStyles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 4 },
  title: { fontFamily: fonts.semibold, fontSize: 18, color: colors.ink, letterSpacing: -0.2 },
  subtitle: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, marginTop: 1 },
  stepperWrap: {
    flexGrow: 0, flexShrink: 0, backgroundColor: colors.background,
    paddingHorizontal: 8, paddingTop: 8, paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  stepper: { flexDirection: "row", alignItems: "flex-start", width: "100%" },
  step: { flex: 1, alignItems: "center", gap: 6, minWidth: 0 },
  stepTrack: { flexDirection: "row", alignItems: "center", width: "100%", height: 28 },
  stepLine: { flex: 1, height: 2, backgroundColor: colors.border, borderRadius: 1 },
  stepLineOn: { backgroundColor: colors.primary },
  stepLineHidden: { backgroundColor: "transparent" },
  stepDot: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.subtle, borderWidth: 2, borderColor: colors.border, zIndex: 1 },
  stepDotActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepDotDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepNum: { fontFamily: fonts.semibold, fontSize: 12, color: colors.muted, lineHeight: 16 },
  stepNumActive: { color: "#fff" },
  stepCheck: { fontFamily: fonts.semibold, fontSize: 12, color: "#fff", lineHeight: 16 },
  stepLabel: { fontFamily: fonts.medium, fontSize: 10, lineHeight: 12, color: colors.muted, textAlign: "center", paddingHorizontal: 1 },
  stepLabelActive: { color: colors.primary, fontFamily: fonts.semibold },
  stepLabelDone: { color: colors.ink },
  body: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 24, gap: 12 },
  sectionHead: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 4 },
  sectionHeadTitleRow: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 1, minWidth: 0, paddingTop: 2 },
  sectionHeadCopy: { flex: 1, gap: 4, minWidth: 0 },
  sectionHeadTitle: { fontFamily: fonts.semibold, fontWeight: "600", fontSize: 18, color: colors.ink, flexShrink: 1 },
  sectionHeadHint: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted },
  emptyHint: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted },
  lubeHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  lubeAddBtn: {
    flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0,
    backgroundColor: colors.primary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8,
  },
  lubeAddPlus: { fontFamily: fonts.semibold, fontSize: 16, color: "#FFFFFF", lineHeight: 18 },
  lubeAddText: { fontFamily: fonts.semibold, fontSize: 13, color: "#FFFFFF" },
  lubeAddDisabled: { opacity: 0.45 },
  lubeAddPressed: { opacity: 0.8 },
  addBelowBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    minHeight: 44, borderRadius: 10, borderWidth: 1.5, borderColor: colors.primary,
    backgroundColor: colors.primaryLight, paddingHorizontal: 14, paddingVertical: 10,
  },
  addBelowPlus: { fontFamily: fonts.semibold, fontSize: 18, color: colors.primary, lineHeight: 20 },
  addBelowText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  lubeSection: { gap: 12 },
  lubeSearch: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.surface,
    minHeight: 44, paddingHorizontal: 12, paddingVertical: 10,
    fontFamily: fonts.regular, fontSize: 15, color: colors.ink,
  },
  lubeCard: { ...surface, padding: 12, gap: 10 },
  lubeTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  lubeIdentity: { flex: 1, minWidth: 0 },
  qtyStepper: {
    flexDirection: "row", alignItems: "center", gap: 2,
    borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface, overflow: "hidden",
  },
  qtyBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  qtyBtnText: { fontFamily: fonts.semibold, fontSize: 18, color: colors.ink, lineHeight: 20 },
  qtyValue: { minWidth: 28, textAlign: "center", fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  lubeRemove: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  lubeMetrics: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 6 },
  lubeMetric: { flexGrow: 1, flexBasis: 72, minWidth: 68, gap: 4 },
  lubeMetricWide: { flexGrow: 1.4, flexBasis: 96, minWidth: 88, gap: 4 },
  lubeMetricLabel: { fontFamily: fonts.medium, fontSize: 10, color: colors.muted },
  lubeMetricInput: {
    fontFamily: fonts.medium, fontSize: 14, color: colors.ink,
    borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface,
    height: 36, minHeight: 36, paddingHorizontal: 8, paddingVertical: 0,
  },
  lubeMetricInputDisabled: { backgroundColor: colors.background, color: colors.muted },
  lubeMetricInputWarn: { borderColor: colors.danger },
  lubeCustomerBlock: { gap: 8, paddingTop: 2 },
  lubeCustomerHint: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
  lubeAmount: {
    flexGrow: 1.1, flexBasis: 80, minWidth: 76, gap: 4, borderRadius: 8, backgroundColor: colors.primaryLight,
    paddingHorizontal: 8, paddingVertical: 6, justifyContent: "center", minHeight: 56,
  },
  lubeAmountValue: { fontFamily: fonts.semibold, fontWeight: "600", fontSize: 14, color: colors.primary },
  doneRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  deleteBtn: {
    flex: 1, minHeight: 40, borderRadius: 8, borderWidth: 1, borderColor: colors.danger,
    backgroundColor: colors.dangerLight, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
  },
  deleteBtnText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.danger },
  doneBtn: {
    flex: 1, minHeight: 40, borderRadius: 8, backgroundColor: colors.primary,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
  },
  doneBtnText: { fontFamily: fonts.semibold, fontSize: 14, color: "#FFFFFF" },
  summaryCard: { ...surface, padding: 14, gap: 6 },
  summaryTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  summaryTitle: { fontFamily: fonts.semibold, fontWeight: "600", fontSize: 15, color: colors.ink },
  summaryMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  summaryAmount: { fontFamily: fonts.semibold, fontWeight: "600", fontSize: 15, color: colors.primary },
  summaryHint: { fontFamily: fonts.regular, fontSize: 11, color: colors.muted },
  notesInput: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 6, minHeight: 90,
    paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.regular, fontSize: 15,
    color: colors.ink, backgroundColor: colors.surface, textAlignVertical: "top",
  },
  notesInputDisabled: { backgroundColor: colors.background, color: colors.muted },
  infoBtn: { padding: 2, alignItems: "center", justifyContent: "center" },
  helpModal: { flex: 1, justifyContent: "center", paddingHorizontal: 24 },
  helpScrim: { ...StyleSheet.absoluteFill, backgroundColor: "#00000066" },
  helpPopup: { ...surface, padding: 16, gap: 14, zIndex: 1 },
  helpHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  helpTitle: { fontFamily: fonts.semibold, fontSize: 17, color: colors.ink },
  helpBody: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.ink },
  /** No outer card — only each pump keeps a surface. */
  pumpSection: { gap: 12 },
  pumpCard: { ...surface, padding: 12, gap: 10 },
  pumpTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  pumpTitle: { flex: 1, fontFamily: fonts.semibold, fontWeight: "600", fontSize: 16, color: colors.ink, minWidth: 0 },
  fuelPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  fuelPillText: { fontFamily: fonts.semibold, fontSize: 11 },
  meterRow: { flexDirection: "row", gap: 6 },
  scanLink: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 6 },
  scanLinkText: { color: colors.primary, fontSize: 14, fontFamily: fonts.semibold },
  meterCell: { flex: 1, minWidth: 0, borderRadius: 10, backgroundColor: colors.subtle, paddingHorizontal: 8, paddingVertical: 6, gap: 2 },
  meterEditable: { backgroundColor: colors.surface },
  meterSold: { backgroundColor: "#ecfdf5" },
  meterDisabled: { backgroundColor: colors.subtle },
  meterLabel: { fontFamily: fonts.medium, fontSize: 10, color: colors.ink },
  meterLabelDisabled: { color: colors.muted },
  meterValue: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  meterValueDisabled: { color: "#4b4b4b" },
  meterInput: {
    fontFamily: fonts.medium, fontSize: 14, color: colors.ink,
    margin: 0, minHeight: 28, paddingHorizontal: 6, paddingVertical: 4,
    borderRadius: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  meterInputDisabled: { color: "#4b4b4b", borderWidth: 0, backgroundColor: "transparent", paddingHorizontal: 0 },
  pumpFooter: { flexDirection: "row", alignItems: "center", gap: 8 },
  pumpMeta: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink },
  pumpSales: { marginLeft: "auto", textAlign: "right" },
  footer: {
    flexGrow: 0, flexShrink: 0,
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8,
    paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  footerActions: { flex: 1, flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8, minWidth: 160 },
  footerNav: {
    minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 6,
    flexDirection: "row", alignItems: "center", gap: 4,
  },
  footerNavSecondary: { backgroundColor: colors.secondary },
  footerNavPrimary: { backgroundColor: colors.primary },
  footerNavDisabled: { opacity: 0.5 },
  footerNavPressed: { opacity: 0.75 },
  footerNavSecondaryText: { fontFamily: fonts.medium, fontSize: 16, color: colors.secondaryForeground },
  footerNavPrimaryText: { fontFamily: fonts.medium, fontSize: 16, color: "#FFFFFF" },
  footerDraftBtn: {
    minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 6,
    backgroundColor: colors.secondary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  footerDraftBtnText: { fontFamily: fonts.medium, fontSize: 16, color: colors.secondaryForeground },
  footerSubmitBtn: {
    minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 6,
    backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  footerSubmitBtnText: { fontFamily: fonts.medium, fontSize: 16, color: "#FFFFFF" },
  payBlock: { ...surface, padding: 14, gap: 12 },
  detailsOptional: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  attachGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  attachChip: {
    flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%",
    backgroundColor: colors.subtle, borderRadius: 8, paddingLeft: 10, paddingRight: 6, paddingVertical: 8,
  },
  attachChipText: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  attachAdd: {
    alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6,
    minHeight: 36, borderRadius: 8, backgroundColor: colors.secondary, paddingHorizontal: 12, paddingVertical: 8,
  },
  attachAddText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.secondaryForeground },
  reviewCard: { ...surface, padding: 14, gap: 10 },
  reviewCardTitle: { fontFamily: fonts.semibold, fontWeight: "600", fontSize: 15, color: colors.ink },
  reviewRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  reviewRowLabel: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.ink, minWidth: 0 },
  reviewRowMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  reviewRowValue: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink, textAlign: "right" },
  reviewHeadRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingBottom: 2 },
  reviewHeadLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 11, color: colors.muted },
  reviewHeadValue: { fontFamily: fonts.medium, fontSize: 11, color: colors.muted, textAlign: "right", width: 88 },
  reviewHeadQty: { fontFamily: fonts.medium, fontSize: 11, color: colors.muted, textAlign: "right", width: 72 },
  reviewDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 2 },
  reviewTotalRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingTop: 2 },
  reviewTotalLabel: { fontFamily: fonts.semibold, fontWeight: "600", fontSize: 13, color: colors.ink },
  reviewTotalValue: { fontFamily: fonts.bold, fontWeight: "700", fontSize: 15, color: colors.ink },
  reviewCashMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
  reviewCashDenom: { fontFamily: fonts.regular, fontSize: 11, color: colors.muted, marginTop: 2 },
  finalStack: { gap: 10 },
  finalCard: { borderRadius: 12, padding: 14, gap: 8, borderWidth: 1 },
  finalSales: { backgroundColor: "#ecfdf5", borderColor: "#a7f3d0" },
  finalPay: { backgroundColor: "#eff6ff", borderColor: "#bfdbfe" },
  finalShort: { backgroundColor: "#fef2f2", borderColor: "#fecaca" },
  finalExcess: { backgroundColor: "#ecfdf5", borderColor: "#a7f3d0" },
  finalBalanced: { backgroundColor: colors.subtle, borderColor: colors.border },
  finalTitle: { fontFamily: fonts.semibold, fontWeight: "600", fontSize: 13, color: colors.ink },
  finalTitleShort: { color: "#991b1b" },
  finalTitleExcess: { color: "#065f46" },
  finalLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  finalLineLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.ink },
  finalLineValue: { fontFamily: fonts.medium, fontWeight: "500", fontSize: 13, color: colors.ink },
  finalFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 2, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#00000022" },
  finalFootLabel: { fontFamily: fonts.bold, fontWeight: "700", fontSize: 14, color: colors.ink },
  finalFootValue: { fontFamily: fonts.bold, fontWeight: "700", fontSize: 16, color: colors.ink },
  finalHero: { fontFamily: fonts.black, fontWeight: "900", fontSize: 32, letterSpacing: -0.6, color: "#991b1b", marginVertical: 4 },
  finalHeroExcess: { color: "#065f46" },
  finalHeroBalanced: { color: colors.ink, fontSize: 26 },
  totalBar: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12,
    backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
  },
  totalBarLabel: { fontFamily: fonts.semibold, fontSize: 15, color: "#FFFFFF" },
  totalBarValue: { fontFamily: fonts.semibold, fontSize: 17, color: "#FFFFFF" },
  payChips: { flexDirection: "row", gap: 8, paddingVertical: 2 },
  payChip: {
    borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: colors.subtle, borderWidth: 1, borderColor: colors.border,
  },
  payChipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  payChipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  payChipTextOn: { color: "#FFFFFF" },
  breakdownDraft: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  breakdownBatch: { flex: 1.4, minWidth: 0, gap: 4 },
  breakdownAmount: { flex: 1, minWidth: 72, gap: 4 },
  breakdownAdd: {
    backgroundColor: colors.primary, borderRadius: 8, paddingHorizontal: 14, height: 36,
    alignItems: "center", justifyContent: "center",
  },
  breakdownAddText: { fontFamily: fonts.semibold, fontSize: 14, color: "#FFFFFF" },
  receiptCard: { ...surface, padding: 14, gap: 10 },
  receiptHead: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  receiptTotal: { fontFamily: fonts.semibold, fontWeight: "600", fontSize: 18, color: "#065f46" },
  receiptMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  receiptTrash: { padding: 2, alignItems: "center", justifyContent: "center" },
  receiptTimeChip: {
    alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: colors.subtle, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, marginTop: 4,
  },
  receiptTimeText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.secondary },
  receiptGroup: { gap: 6 },
  receiptGroupLabel: { fontFamily: fonts.medium, fontSize: 11, color: colors.muted, textTransform: "uppercase", letterSpacing: 0.4 },
  receiptDenoms: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  receiptDenom: {
    flexDirection: "row", alignItems: "center", gap: 8,
    borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.background,
    paddingHorizontal: 8, paddingVertical: 6, minWidth: "46%", flexGrow: 1, flexBasis: "46%",
  },
  receiptDenomCopy: { flex: 1, minWidth: 0, gap: 1 },
  receiptDenomQty: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  receiptDenomLine: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  doneCard: { ...surface, padding: 14, gap: 10, borderWidth: 1, borderColor: colors.border, borderCurve: "continuous" },
  doneCardIn: { backgroundColor: "#ecfdf5", borderColor: "#a7f3d0" },
  doneCardOut: { backgroundColor: "#fffbeb", borderColor: "#fde68a" },
  doneCardTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  doneCardMark: {
    width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center",
    backgroundColor: "#fecdd3",
  },
  doneCardMarkIn: { backgroundColor: "#a7f3d0" },
  doneCardMarkOut: { backgroundColor: "#fde68a" },
  doneCardTitle: { fontFamily: fonts.semibold, fontWeight: "600", fontSize: 15, color: colors.ink },
  doneCardChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  doneChip: {
    borderRadius: 999, backgroundColor: colors.subtle, paddingHorizontal: 8, paddingVertical: 3,
  },
  doneChipIn: { backgroundColor: "#d1fae5" },
  doneChipOut: { backgroundColor: "#fef3c7" },
  doneChipText: { fontFamily: fonts.medium, fontSize: 11, color: colors.ink },
  doneChipTextIn: { color: "#065f46" },
  doneChipTextOut: { color: "#92400e" },
  doneCardAmount: { fontFamily: fonts.semibold, fontWeight: "600", fontSize: 16, color: "#9f1239" },
  doneCardAmountIn: { color: "#065f46" },
  doneCardAmountOut: { color: "#92400e" },
  doneCardNote: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.muted },
  cashModal: { flex: 1, justifyContent: "flex-end" },
  cashSheet: {
    backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16,
    maxHeight: "88%", paddingTop: 14, paddingHorizontal: 16, gap: 8,
    borderCurve: "continuous",
  },
  cashSheetBody: { gap: 10, paddingBottom: 12 },
  cashSheetFoot: { gap: 10, paddingBottom: 16, paddingTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  cashDenomRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  cashDenomMark: { flexDirection: "row", alignItems: "center", gap: 8, width: 110 },
  cashQtyInput: {
    flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.ink,
    borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.background,
    minHeight: 40, paddingHorizontal: 10, paddingVertical: 8, textAlign: "center",
  },
  cashLineAmount: { width: 88, textAlign: "right", fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
});

function istClock(at: string) {
  return new Date(at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
}

function istDate(at: string) {
  return new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function timingPreview(date: string, start: string, endDate: string, end: string) {
  try {
    const startsAt = new Date(`${validDate(date)}T${start}:00+05:30`);
    const endsAt = new Date(`${validDate(endDate)}T${end}:00+05:30`);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime())) return "—";
    const fmt = (value: Date) => value.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
    });
    return `${fmt(startsAt)} – ${fmt(endsAt)}`;
  } catch {
    return "—";
  }
}

function ShiftForm({ onBack, initial }: { onBack: () => void; initial?: ShiftDetail }) {
  const { outletId, outlets, user } = useSession();
  const people = useResource<Party[]>(outletId ? scoped("/api/parties", outletId) : null);
  const equipment = useResource<Equipment[]>(outletId ? scoped("/api/equipment?kind=nozzle", outletId) : null);
  const dealer = useResource<{ desk?: { shifts?: unknown } }>(outletId ? scoped("/api/dealer", outletId) : null);
  const write = useWrite();
  const feedback = useFeedback();
  const types = shiftTypesFromDealer(dealer.data?.desk?.shifts);
  const [seeded, setSeeded] = useState(false);
  const [typeId, setTypeId] = useState("");
  const [label, setLabel] = useState("");
  const [date, setDate] = useState(today());
  const [endDate, setEndDate] = useState(today());
  const [start, setStart] = useState("06:00");
  const [end, setEnd] = useState("14:00");
  const [cashierIds, setCashiers] = useState<string[]>([]);
  const [nozzleIds, setNozzles] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const close = useFormBack(onBack, dirty, write.busy);
  const outletName = outlets.find(item => item.id === outletId)?.name ?? "—";
  const cashiers = (people.data ?? [])
    .filter(p => p.active !== false && ["staff", "manager"].includes(p.role) && p.staffType === "cashier")
    .sort((a, b) => a.name.localeCompare(b.name));
  const nozzles = (equipment.data ?? [])
    .filter(n => n.active !== false)
    .map(n => ({
      id: n.id,
      label: n.label,
      product: n.productName ?? "",
      pumpName: (n as Equipment & { pumpName?: string | null }).pumpName ?? null,
    }));
  const pumpGroups = groupNozzlesByPump(nozzles);
  const pickedCashiers = cashiers.filter(person => cashierIds.includes(person.id));
  const pickedNozzles = nozzles.filter(nozzle => nozzleIds.includes(nozzle.id));
  const pickedPumps = groupNozzlesByPump(pickedNozzles);
  const typeOptions = types.map(item => {
    const mark = shiftTypeMark(item.name);
    const name = item.name.toLowerCase();
    const icon: IconName = name.includes("early morning") ? "sunrise"
      : name.includes("late evening") ? "moon-star"
        : name.includes("night") ? "moon"
          : name.includes("evening") ? "sunset"
            : name.includes("afternoon") ? "cloudy"
              : name.includes("morning") ? "sun"
                : "timer";
    return { value: item.id, label: item.name, icon, iconColor: mark.tint };
  });

  function applyType(next: ShiftTemplate, day = today()) {
    const startDate = new Date(`${day}T${next.start || "06:00"}:00+05:30`);
    const endMoment = new Date(`${day}T${next.end || "14:00"}:00+05:30`);
    if (endMoment.getTime() <= startDate.getTime()) endMoment.setDate(endMoment.getDate() + 1);
    setTypeId(next.id);
    setLabel(next.name);
    setDate(istDate(startDate.toISOString()));
    setStart(istClock(startDate.toISOString()));
    setEndDate(istDate(endMoment.toISOString()));
    setEnd(istClock(endMoment.toISOString()));
    setDirty(true);
  }

  if (!seeded && types.length) {
    setSeeded(true);
    if (initial) {
      const match = types.find(item => item.id === initial.type)
        || types.find(item => item.name.trim().toLowerCase() === initial.label.trim().toLowerCase())
        || types[0];
      setTypeId(match?.id ?? "");
      setLabel(initial.label);
      setDate(istDate(initial.startsAt));
      setStart(istClock(initial.startsAt));
      setEndDate(istDate(initial.endsAt));
      setEnd(istClock(initial.endsAt));
      setCashiers(Array.isArray(initial.entry.cashierIds) ? initial.entry.cashierIds as string[] : []);
      setNozzles([...new Set(initial.duties.flatMap(d => d.nozzleId ? [d.nozzleId] : []))]);
    } else {
      const first = shiftTypeAtTime(types);
      if (first) applyType(first, today());
    }
  }

  async function save() {
    try {
      if (!managers(user) || !outletId) throw new Error("You cannot assign shifts.");
      if (!typeId || !label.trim()) throw new Error("Choose a shift type.");
      if (!cashierIds.length) throw new Error("Pick at least one cashier.");
      if (!nozzleIds.length) throw new Error("Pick at least one nozzle.");
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(start) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(end)) throw new Error("Use HH:mm for shift times.");
      const startsAt = new Date(`${validDate(date)}T${start}:00+05:30`).toISOString();
      const endsAt = new Date(`${validDate(endDate)}T${end}:00+05:30`).toISOString();
      if (endsAt <= startsAt) throw new Error("End must be after start. Change the end date for overnight shifts.");
      await write.save(initial ? `/api/shifts/${initial.id}` : "/api/shifts", {
        outletId,
        label: required(label, "Label"),
        type: typeId,
        startsAt,
        endsAt,
        staffIds: cashierIds,
        cashierIds,
        nozzleIds,
      }, initial ? "PATCH" : "POST");
      onBack();
    } catch (error) { feedback.fail(error); }
  }

  return <Screen
    title={initial ? "Edit shift" : "Create shift"}
    subtitle={initial ? "Change the times, cashiers, and nozzles on this shift." : "Pick a type, then assign cashiers and nozzles."}
  >
    <QueryState query={people} /><QueryState query={equipment} /><QueryState query={dealer} />
    <ErrorNotice message={feedback.error ?? write.error} />

    <Section>
      <Picker
        label="Type"
        value={typeId}
        options={typeOptions}
        onChange={id => {
          const next = types.find(item => item.id === id);
          if (next) applyType(next, date);
        }}
      />
      <View style={formStyles.timeGrid}>
        <View style={formStyles.timeCol}>
          <DateField label="Start date" value={date} onChange={v => { setDate(v); setDirty(true); }} />
          <TimeField label="Start time" value={start} onChange={v => { setStart(v); setDirty(true); }} />
        </View>
        <View style={formStyles.timeCol}>
          <DateField label="End date" value={endDate} onChange={v => { setEndDate(v); setDirty(true); }} />
          <TimeField label="End time" value={end} onChange={v => { setEnd(v); setDirty(true); }} />
        </View>
      </View>
      <CashierPicker
        people={cashiers}
        selected={cashierIds}
        onChange={ids => { setCashiers(ids); setDirty(true); }}
      />
    </Section>

    <NozzlePumpPicker
      groups={pumpGroups}
      selected={nozzleIds}
      onChange={ids => { setNozzles(ids); setDirty(true); }}
    />

    <View style={formStyles.preview}>
      <Text style={formStyles.previewTitle}>Shift preview</Text>
      <Text style={formStyles.previewHint}>Cashiers and nozzles selected for this shift.</Text>
      <PreviewRow label="Type" value={label || "—"} />
      <PreviewRow label="Outlet" value={outletName} />
      <PreviewRow label="Timing" value={timingPreview(date, start, endDate, end)} />
      <View style={formStyles.previewBlock}>
        <View style={formStyles.previewHead}>
          <Text style={formStyles.previewLabel}>Cashiers</Text>
          <Text style={formStyles.previewCount}>{pickedCashiers.length}</Text>
        </View>
        {pickedCashiers.length ? <View style={formStyles.chipWrap}>
          {pickedCashiers.map(person => <View key={person.id} style={formStyles.chip}><Text style={formStyles.chipText}>{person.name}</Text></View>)}
        </View> : <Text style={formStyles.previewEmpty}>None selected.</Text>}
      </View>
      <View style={formStyles.previewBlock}>
        <View style={formStyles.previewHead}>
          <Text style={formStyles.previewLabel}>Nozzles</Text>
          <Text style={formStyles.previewCount}>{pickedNozzles.length}</Text>
        </View>
        {pickedNozzles.length ? pickedPumps.map(group => <View key={group.pump} style={formStyles.previewPump}>
          <Text style={formStyles.previewPumpTitle}>{group.pump} · {group.items.length}</Text>
          <View style={formStyles.chipWrap}>
            {group.items.map(nozzle => <View key={nozzle.id} style={formStyles.chip}>
              <Text style={formStyles.chipText}>{nozzle.label}{nozzle.product ? ` · ${nozzle.product}` : ""}</Text>
            </View>)}
          </View>
        </View>) : <Text style={formStyles.previewEmpty}>None selected.</Text>}
      </View>
    </View>

    <FormActions busy={write.busy} close={close} save={() => { void save(); }} title={initial ? "Save changes" : "Save shift"} />
  </Screen>;
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return <View style={formStyles.previewBlock}>
    <Text style={formStyles.previewLabel}>{label}</Text>
    <Text style={formStyles.previewValue}>{value}</Text>
  </View>;
}

function CashierPicker({
  people,
  selected,
  onChange,
}: {
  people: { id: string; name: string; designation?: string | null }[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = people.filter(person => !q || `${person.name} ${person.designation ?? ""}`.toLowerCase().includes(q));
  const picked = people.filter(person => selected.includes(person.id));
  return <>
    <View style={formStyles.fieldGap}>
      <Text style={formStyles.fieldLabel}>Cashier (required)</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Select cashiers"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [formStyles.selectBtn, pressed && { opacity: 0.75 }]}
      >
        <Text style={picked.length ? formStyles.selectValue : formStyles.selectPlaceholder} numberOfLines={1}>
          {picked.length ? picked.map(person => person.name).join(", ") : "Select cashiers"}
        </Text>
        <Icon name="chevron-down" size={16} color={colors.muted} />
      </Pressable>
      {picked.length ? <View style={formStyles.chipWrap}>
        {picked.map(person => <Pressable
          key={person.id}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${person.name}`}
          onPress={() => onChange(selected.filter(id => id !== person.id))}
          style={formStyles.chip}
        >
          <Text style={formStyles.chipText}>{person.name}</Text>
          <Icon name="close" size={12} color={colors.muted} />
        </Pressable>)}
      </View> : null}
    </View>
    <SheetModal visible={open} onClose={() => setOpen(false)} closeLabel="Close">
        <View style={formStyles.sheet}>
          <Row>
            <Text style={[formStyles.previewTitle, formStyles.flex]}>Cashiers</Text>
            <Button title="Done" variant="secondary" onPress={() => setOpen(false)} />
          </Row>
          <Field label="Search cashiers" value={query} onChangeText={setQuery} />
          {!people.length ? <Label muted>No cashiers on this outlet.</Label> : null}
          {people.length && !shown.length ? <Label muted>No match.</Label> : null}
          <ScrollView style={formStyles.sheetList} keyboardShouldPersistTaps="handled">
            {shown.map(person => {
              const on = selected.includes(person.id);
              return <Pressable
                key={person.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => onChange(on ? selected.filter(id => id !== person.id) : [...selected, person.id])}
                style={({ pressed }) => [formStyles.sheetRow, on && formStyles.sheetRowOn, pressed && { opacity: 0.75 }]}
              >
                <View style={formStyles.flex}>
                  <Text style={formStyles.sheetRowTitle}>{person.name}</Text>
                  {person.designation ? <Text style={formStyles.sheetRowMeta}>{person.designation}</Text> : null}
                </View>
                {on ? <Icon name="checkmark-circle" size={20} color={colors.primary} /> : null}
              </Pressable>;
            })}
          </ScrollView>
        </View>
    </SheetModal>
  </>;
}

function NozzlePumpPicker({
  groups,
  selected,
  onChange,
}: {
  groups: { pump: string; items: { id: string; label: string; product: string }[] }[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const allIds = groups.flatMap(group => group.items.map(item => item.id));
  const filtered = groups
    .map(group => ({
      ...group,
      items: needle
        ? group.items.filter(item => `${group.pump} ${item.label} ${item.product}`.toLowerCase().includes(needle))
        : group.items,
    }))
    .filter(group => group.items.length > 0);
  const allSelected = allIds.length > 0 && allIds.every(id => selected.includes(id));

  function toggle(id: string, on: boolean) {
    onChange(on ? [...selected, id] : selected.filter(item => item !== id));
  }

  function togglePump(ids: string[], on: boolean) {
    if (on) {
      const next = new Set(selected);
      for (const id of ids) next.add(id);
      onChange([...next]);
      return;
    }
    const drop = new Set(ids);
    onChange(selected.filter(id => !drop.has(id)));
  }

  return <View style={formStyles.nozzleCard}>
    <View style={formStyles.nozzleHead}>
      <View style={formStyles.flex}>
        <Field label="Nozzles" value={query} onChangeText={setQuery} placeholder="Search pump or nozzle" />
      </View>
      <Button
        title={allSelected ? "Clear all" : "Select all"}
        variant="secondary"
        disabled={!allIds.length}
        onPress={() => onChange(allSelected ? [] : allIds)}
      />
    </View>
    {!groups.length ? <Text style={formStyles.previewEmpty}>No nozzles on this outlet.</Text>
      : !filtered.length ? <Text style={formStyles.previewEmpty}>No match.</Text>
        : filtered.map(group => {
          const ids = group.items.map(item => item.id);
          const pickedCount = ids.filter(id => selected.includes(id)).length;
          const pumpOn = pickedCount === ids.length && ids.length > 0;
          return <View key={group.pump} style={formStyles.pumpBlock}>
            <View style={formStyles.pumpHead}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: pumpOn }}
                onPress={() => togglePump(ids, !pumpOn)}
                style={formStyles.pumpTitleRow}
              >
                <View style={[formStyles.check, pumpOn && formStyles.checkOn]}>
                  {pumpOn ? <Icon name="checkmark-circle" size={12} color="#FFFFFF" /> : null}
                </View>
                <Text style={formStyles.pumpTitle}>{group.pump}</Text>
                <Text style={formStyles.pumpCount}>{pickedCount}/{ids.length}</Text>
              </Pressable>
              <Button
                title={pumpOn ? "Clear pump" : "All on pump"}
                variant="secondary"
                onPress={() => togglePump(ids, !pumpOn)}
              />
            </View>
            <View style={formStyles.nozzleGrid}>
              {group.items.map(item => {
                const on = selected.includes(item.id);
                return <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => toggle(item.id, !on)}
                  style={({ pressed }) => [formStyles.nozzleTile, on && formStyles.nozzleTileOn, pressed && { opacity: 0.8 }]}
                >
                  <Text style={formStyles.nozzleTileTitle} numberOfLines={1}>{item.label}</Text>
                  <Text style={formStyles.nozzleTileMeta} numberOfLines={1}>{item.product || "—"}</Text>
                </Pressable>;
              })}
            </View>
          </View>;
        })}
    <Text style={formStyles.nozzleFoot}>
      {selected.length} nozzle{selected.length === 1 ? "" : "s"} selected
      {groups.length ? ` · ${groups.length} pump${groups.length === 1 ? "" : "s"}` : ""}
    </Text>
  </View>;
}

const formStyles = StyleSheet.create({
  flex: { flex: 1 },
  fieldGap: { gap: 7 },
  fieldLabel: { fontSize: 14, fontWeight: "500", color: colors.ink },
  timeGrid: { flexDirection: "row", gap: 10 },
  timeCol: { flex: 1, gap: 10 },
  selectBtn: {
    minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: 6, paddingHorizontal: 12,
    flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.surface,
  },
  selectValue: { flex: 1, fontSize: 16, color: colors.ink },
  selectPlaceholder: { flex: 1, fontSize: 16, color: colors.muted },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  chipText: { fontSize: 12, color: colors.ink },
  sheetModal: { flex: 1, justifyContent: "flex-end", backgroundColor: "#1a1c2966" },
  sheetScrim: { flex: 1 },
  sheet: {
    ...surface, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, maxHeight: "75%",
    padding: 20, paddingBottom: 28, gap: 12,
  },
  sheetList: { maxHeight: 360 },
  sheetRow: {
    minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingVertical: 10,
  },
  sheetRowOn: { backgroundColor: colors.primaryLight },
  sheetRowTitle: { fontSize: 15, fontWeight: "500", color: colors.ink },
  sheetRowMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  nozzleCard: { ...surface, overflow: "hidden" },
  nozzleHead: { flexDirection: "row", alignItems: "flex-end", gap: 10, padding: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  pumpBlock: { margin: 12, marginTop: 0, borderRadius: 10, backgroundColor: colors.subtle, padding: 12, gap: 10 },
  pumpHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  pumpTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  check: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  pumpTitle: { fontSize: 14, fontWeight: "600", color: colors.ink },
  pumpCount: { fontSize: 12, color: colors.muted },
  nozzleGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  nozzleTile: {
    width: "47%", flexGrow: 1, minWidth: 120, borderRadius: 8, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, paddingHorizontal: 10, paddingVertical: 10, gap: 2,
  },
  nozzleTileOn: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  nozzleTileTitle: { fontSize: 13, fontWeight: "600", color: colors.ink },
  nozzleTileMeta: { fontSize: 11, color: colors.muted },
  nozzleFoot: { paddingHorizontal: 14, paddingVertical: 10, fontSize: 12, color: colors.muted, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  preview: { ...surface, padding: 16, gap: 12 },
  previewTitle: { fontSize: 15, fontWeight: "600", color: colors.ink },
  previewHint: { fontSize: 12, color: colors.muted, marginTop: -6 },
  previewBlock: { gap: 4 },
  previewHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  previewLabel: { fontSize: 12, color: colors.muted },
  previewCount: { fontSize: 12, color: colors.muted },
  previewValue: { fontSize: 14, fontWeight: "500", color: colors.ink },
  previewEmpty: { fontSize: 14, color: colors.muted, padding: 14 },
  previewPump: { gap: 6, marginTop: 4 },
  previewPumpTitle: { fontSize: 12, fontWeight: "600", color: colors.ink },
});

function ShiftEntryScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const user = useSession(s => s.user);
  const focused = useIsFocused();
  const path = `/api/shifts/${id}/entry`;
  const query = useQuery({
    queryKey: [user?.id, path],
    queryFn: ({ signal }) => api<Bundle>(path, { signal }),
    enabled: !!user && focused,
    ...entryFreshness,
  });
  const detail = useResource<ShiftDetail>(`/api/shifts/${id}`);
  const loading = !query.isFetchedAfterMount || query.isError || !query.data || !detail.data;
  const loadingBackId = useNestedBackId();
  useEffect(() => {
    if (!loading) return;
    const key = {};
    return registerNestedBack(onBack, loadingBackId, key);
  }, [loading, onBack, loadingBackId]);
  if (loading) return <Screen title="Shift entry">
    {!query.isFetchedAfterMount && <Loading />}<QueryState query={query} /><QueryState query={detail} />
  </Screen>;
  return <EntryForm key={id} bundle={query.data} detail={detail.data} onBack={onBack} refresh={() => { void query.refetch(); void detail.refetch(); }} />;
}

function EntryForm({ bundle, detail, onBack, refresh }: { bundle: Bundle; detail: ShiftDetail; onBack: () => void; refresh: () => void }) {
  const { user, outletId } = useSession();
  const now = useClock();
  const write = useWrite();
  const feedback = useFeedback();
  const methods = useModes();
  const expenseCategories = useExpenseCategories();
  const offersQuery = useResource<OfferDiscountInput[]>(outletId ? scoped("/api/offers", outletId) : null);
  const productsQuery = useResource<{ id: string; name: string; sellingPrice?: number | null; kind?: string; active?: boolean }[]>(
    outletId && (bundle.shift.status === "open" || bundle.shift.status === "upcoming") ? scoped("/api/products", outletId) : null,
  );
  const attendance = useResource<{ partyId: string; checkOut: string | null }[]>(user?.role === "staff" && outletId ? scoped(`/api/attendance?partyId=${user.id}`, outletId) : null);
  const contacts = useResource<ContactRow[]>(outletId ? scoped("/api/contacts", outletId) : null);
  const [lubeContacts, setLubeContacts] = useState<CustomerOption[]>([]);
  const [contactSource, setContactSource] = useState<typeof contacts.data>(undefined);
  const [source, setSource] = useState(bundle);
  const [pumps, setPumps] = useState(bundle.nozzles);
  const [lubes, setLubes] = useState(() => bundle.lubes.map(row => normalizeShopRow(row, bundle.products)));
  const [lubeEditing, setLubeEditing] = useState<boolean[]>(() => bundle.lubes.map(() => false));
  const [lubeSearch, setLubeSearch] = useState("");
  const [creditSeal, setCreditSeal] = useState(0);
  const [paymentsSeal, setPaymentsSeal] = useState(0);
  const [expensesSeal, setExpensesSeal] = useState(0);
  const [selectedOfferIds, setSelectedOfferIds] = useState<string[]>(
    [...new Set(bundle.nozzles.map(row => row.offerId).filter((id): id is string => Boolean(id)))],
  );
  const [vehicleOptions, setVehicleOptions] = useState<string[]>(bundle.vehicles ?? []);

  if (contacts.data !== contactSource) {
    setContactSource(contacts.data);
    const fromApi = (contacts.data ?? [])
      .filter(row => !row.tab || row.tab === "customers")
      .map(row => ({
        id: String(row.id),
        name: String(row.name ?? "").trim(),
        phone: String(row.phone ?? "").trim(),
        vehicle: String(row.vehicle ?? "").trim() || undefined,
      }))
      .filter(row => row.id && row.name);
    setLubeContacts(current => {
      const extras = current.filter(row => !fromApi.some(item => item.id === row.id));
      return [...fromApi, ...extras];
    });
  }
  const [payments, setPayments] = useState(bundle.payments);
  const [expenses, setExpenses] = useState(bundle.expenses);
  const [entry, setEntry] = useState<Entry>({ ...bundle.shift.entry, creditSales: bundle.creditSales, creditReceipts: bundle.creditReceipts });
  const [adjustments, setAdjustments] = useState<Adjustment[]>(() => (
    bundle.adjustments?.length ? bundle.adjustments : bundle.adjustment ? [bundle.adjustment] : []
  ));
  const [dirty, setDirty] = useState(false);
  const [step, setStep] = useState(0);
  const [pumpHelpOpen, setPumpHelpOpen] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [draftSaving, setDraftSaving] = useState(false);
  const [submitSaving, setSubmitSaving] = useState(false);
  const [leaveAction, setLeaveAction] = useState<(() => void) | null>(null);
  const navigation = useNavigation();
  const footerBusy = draftSaving || submitSaving || write.busy;
  // Prefer write.busy so the draft label flips even if draftSaving was batched away.
  const draftBusy = draftSaving || (write.busy && !submitSaving);
  const submitBusy = submitSaving;
  const leaveGuard = dirty || !!receiptId;
  const close = useCallback(() => {
    if (footerBusy) return;
    if (!leaveGuard) {
      onBack();
      return;
    }
    setLeaveAction(() => onBack);
  }, [footerBusy, leaveGuard, onBack]);
  const entryBackId = useNestedBackId();
  useEffect(() => {
    const key = {};
    return registerNestedBack(close, entryBackId, key);
  }, [close, entryBackId]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => subscription.remove();
  }, [close]);
  usePreventRemove(leaveGuard || footerBusy, ({ data }) => {
    if (footerBusy) return;
    setLeaveAction(() => () => navigation.dispatch(data.action));
  });
  const shift = source.shift;
  const duty = detail.duties.find(d => d.partyId === user?.id && !d.checkedOutAt);
  const cashier = shift.cashierIds?.includes(user?.id ?? "");
  const windowOpen = !!duty && Date.parse(duty.windowStart) <= now && now < Date.parse(duty.windowEnd);
  const punched = !!attendance.data?.some(row => row.partyId === user?.id && !row.checkOut);
  const staffCanWork = user?.role === "staff" && shift.status === "open" && !detail.approvedBy && windowOpen && punched;
  const locked = shift.dsrLocked || shift.status === "upcoming" || !(managers(user) || staffCanWork);
  const noCashier = !shift.cashierIds?.length;
  const disabled = locked || noCashier || write.busy;
  const pumpPermission = permitted(user, "nozzle_readings");
  const collectionPermission = permitted(user, "cash_reconciliation") || permitted(user, "payment_entry");
  const canEntry = managers(user) || (cashier && collectionPermission);
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); setDirty(true); feedback.setNotice(null); };
  const patchEntry = (patch: Partial<Entry>) => change(setEntry)({ ...entry, ...patch });
  const patchPump = (index: number, patch: Partial<Nozzle>) => change(setPumps)(pumps.map((p, i) => i === index ? { ...p, ...patch } : p));
  const [scanIndex, setScanIndex] = useState<number | null>(null);
  const applyClosing = (index: number, value: string) => {
    const p = ratedPumps[index];
    if (!p) return;
    const closing = value.trim() ? Number(value) : NaN;
    const nextLitres = Math.max(0, closing - p.opening - p.test);
    const nextGross = nextLitres * p.rate;
    const offer = offers.find(item => item.id === (p.offerId ?? selectedOfferIds[0]));
    patchPump(index, {
      closing,
      rate: p.rate,
      offerId: offer && offerAppliesToFuel(offer, p.fuel) ? offer.id : p.offerId ?? null,
      discount: offer && offerAppliesToFuel(offer, p.fuel) ? discountForSale(offer, nextLitres, nextGross) : 0,
    });
  };
  const shiftDay = new Date(shift.startsAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const offers = (offersQuery.data ?? source.offers ?? []).filter(offer => offerIsActive(offer, shiftDay));
  const liveRates = productsQuery.data?.filter(product => product.kind === "fuel" && product.active !== false) ?? [];
  const ratedPumps = (!locked && liveRates.length
    ? pumps.map(pump => {
      const match = liveRates.find(product => product.name.trim().toLowerCase() === pump.fuel.trim().toLowerCase());
      if (!match?.sellingPrice || match.sellingPrice <= 0) return pump;
      return { ...pump, rate: match.sellingPrice };
    })
    : pumps);
  function discountOf(pump: Nozzle) {
    const litres = Math.max(0, pump.closing - pump.opening - pump.test);
    const gross = litres * pump.rate;
    if (pump.offerId) {
      const offer = offers.find(item => item.id === pump.offerId);
      if (offer && offerAppliesToFuel(offer, pump.fuel)) return discountForSale(offer, litres, gross);
    }
    return Number(pump.discount) || 0;
  }
  const fuelAmount = ratedPumps.reduce((sum, p) => sum + saleAfterDiscount(Math.max(0, p.closing - p.opening - p.test) * p.rate, discountOf(p)), 0);
  const shopAmount = lubes.reduce((sum, row) => sum + lubeLineAmount(row.qty, row.rate, row.gst, row.discount), 0);
  const totalCollected = Object.values(entry.totals ?? {}).reduce((a, b) => a + b, 0);
  const activeOptions = [...(methods.data ?? []).filter(m => m.active).map(m => ({ value: m.code, label: m.name })), ...modeOptions.filter(m => !methods.data?.some(n => n.code === m.value))];
  function applySaved(data: Bundle) {
    setSource(data);
    setPumps(data.nozzles);
    setLubes(data.lubes.map(row => normalizeShopRow(row, data.products)));
    setLubeEditing(data.lubes.map(() => false));
    setCreditSeal(tick => tick + 1);
    setPayments(data.payments);
    setExpenses(data.expenses);
    setSelectedOfferIds([...new Set(data.nozzles.map(row => row.offerId).filter((id): id is string => Boolean(id)))]);
    if (data.vehicles?.length) setVehicleOptions(data.vehicles);
    setEntry({ ...data.shift.entry, creditSales: data.creditSales, creditReceipts: data.creditReceipts });
    setAdjustments(data.adjustments?.length ? data.adjustments : data.adjustment ? [data.adjustment] : []);
    setDirty(false);
  }
  async function save(submit: boolean) {
    if (locked || noCashier || !canEntry) throw new Error("Only assigned cashiers or management can save the complete shift entry.");
    if (write.busy) throw new Error("A save is already in progress.");
    if (lubes.some(row => !lubeCustomerReady(row))) {
      throw new Error("Enter a valid 10-digit mobile for each lube sale that has a customer name.");
    }
    const payload = buildShiftPayload({
      pumps: ratedPumps.map(p => ({ ...p, discount: discountOf(p) })),
      lubes: lubes.map(row => ({
        ...row,
        customerName: (row.customerName ?? "").trim() || undefined,
        phone: (row.customerName ?? "").trim() ? normalizeIndianMobile(row.phone ?? "") : undefined,
        vehicle: (row.vehicle ?? "").trim() || undefined,
        customerId: row.customerId || null,
      })),
      payments, expenses, adjustments, adjustment: null, entry,
    }, submit, source.cashReceipts.map(r => r.id));
    const result = await write.save<Bundle>(`/api/shifts/${shift.id}/entry`, payload, "PUT", ["shifts"]);
    applySaved(result);
    // Draft saves only show "Saving…" while busy — no lingering success banner.
    feedback.setNotice(submit ? "Shift submitted. It remains open until explicitly closed." : null);
  }

  async function saveDraft(): Promise<boolean> {
    if (footerBusy || locked || noCashier || !canEntry) return false;
    setDraftSaving(true);
    try {
      await save(false);
      return true;
    } catch (error) {
      feedback.fail(error);
      return false;
    } finally { setDraftSaving(false); }
  }

  async function saveSubmit() {
    if (footerBusy || locked || noCashier || !canEntry) return;
    setSubmitSaving(true);
    try {
      await save(true);
    } catch (error) { feedback.fail(error); }
    finally { setSubmitSaving(false); }
  }

  function commitRow(collapse: () => void) {
    collapse();
    if (canEntry && !locked && !noCashier && !footerBusy) void saveDraft();
  }

  function dismissLeave() {
    if (draftBusy) return;
    setLeaveAction(null);
  }

  function discardLeave() {
    if (draftBusy) return;
    const action = leaveAction;
    setLeaveAction(null);
    setDirty(false);
    setReceiptId(null);
    action?.();
  }

  async function saveAndLeave() {
    if (draftBusy || !leaveAction) return;
    const action = leaveAction;
    const saved = await saveDraft();
    if (!saved) return;
    setLeaveAction(null);
    action();
  }
  async function saveReading(index: number) {
    try {
      const p = pumps[index];
      if (!pumpPermission || disabled || !duty || !windowOpen || !detail.duties.some(d => d.partyId === user?.id && d.nozzleId === p.id && !d.checkedOutAt)) throw new Error("This nozzle is not on your current duty.");
      if (!Number.isFinite(p.closing) || p.closing < p.opening) throw new Error("Closing cannot be below opening.");
      await write.save("/api/readings", { outletId, shiftId: shift.id, equipmentId: p.id, partyId: user?.id, kind: "closing", qty: p.closing });
      setSource({ ...source, nozzles: source.nozzles.map((n, i) => i === index ? { ...n, closing: p.closing } : n) });
      setDirty(pumps.some((n, i) => i !== index && n.closing !== source.nozzles[i].closing));
      feedback.setNotice("Closing reading saved."); refresh();
    } catch (error) { feedback.fail(error); }
  }
  async function receiveCash() {
    try {
      if (!receiptId || disabled || !canEntry || !permitted(user, "cash_handling")) throw new Error("Cash receiving is not available.");
      if (dirty) throw new Error("Save or submit your entry before recording a cash receipt.");
      const values: Record<string, number> = {};
      for (const item of DENOMINATIONS) {
        const n = numberInput(counts[item.id] || "0", item.label);
        if (!Number.isSafeInteger(n) || n > 100000) throw new Error("Denomination counts must be whole numbers up to 100000.");
        values[item.id] = n;
      }
      // Match web: cashTotal is counted cash + receipts already on the shift (before this add).
      const receiptSum = source.cashReceipts.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
      const countedCash = Math.max(0, Math.round(((entry.totals?.cash ?? 0) - receiptSum) * 100) / 100);
      const cashTotal = Math.round((countedCash + receiptSum) * 100) / 100;
      const result = await write.save<{ cashReceipts: Bundle["cashReceipts"]; cashTotal: number; expectedCash: number; declaredCash: number | null }>(`/api/shifts/${shift.id}/cash-receipts`, {
        id: receiptId, counts: values, cashTotal, knownReceiptIds: source.cashReceipts.map(r => r.id),
      });
      setSource({ ...source, cashReceipts: result.cashReceipts, shift: { ...shift, expectedCash: result.expectedCash, declaredCash: result.declaredCash } });
      setEntry({ ...entry, totals: { ...entry.totals, cash: result.cashTotal } });
      setReceiptId(null); setCounts({});
      feedback.setNotice("Cash receipt recorded once and added to the cash total.");
    } catch (error) { feedback.fail(error); }
  }
  async function deleteCashReceipt(id: string) {
    try {
      if (disabled || !canEntry || !permitted(user, "cash_handling")) throw new Error("Cash receiving is not available.");
      if (dirty) throw new Error("Save the entry before deleting a cash receipt.");
      const receipt = source.cashReceipts.find(row => row.id === id);
      if (!receipt) return;
      const nextReceipts = source.cashReceipts.filter(row => row.id !== id);
      const nextCash = Math.max(0, Math.round(((entry.totals?.cash ?? 0) - (Number(receipt.amount) || 0)) * 100) / 100);
      const nextEntry = { ...entry, totals: { ...entry.totals, cash: nextCash } };
      const payload = buildShiftPayload({
        pumps: ratedPumps.map(p => ({ ...p, discount: discountOf(p) })),
        lubes, payments, expenses, adjustments, adjustment: null, entry: nextEntry,
      }, false, nextReceipts.map(row => row.id));
      const result = await write.save<Bundle>(`/api/shifts/${shift.id}/entry`, payload, "PUT", ["shifts"]);
      applySaved(result);
      feedback.setNotice(null);
    } catch (error) { feedback.fail(error); }
  }
  function applyOfferSelection(ids: string[]) {
    setSelectedOfferIds(ids);
    change(setPumps)(pumps.map(pump => {
      const litres = Math.max(0, pump.closing - pump.opening - pump.test);
      const gross = litres * pump.rate;
      const candidates = offers.filter(offer => ids.includes(offer.id) && offerAppliesToFuel(offer, pump.fuel));
      let match = candidates[0] ?? null;
      for (const offer of candidates.slice(1)) {
        if (discountForSale(offer, litres, gross) > discountForSale(match!, litres, gross)) match = offer;
      }
      return {
        ...pump,
        offerId: match?.id ?? null,
        discount: match ? discountForSale(match, litres, gross) : 0,
      };
    }));
  }
  const numberText = (n: number) => Number.isFinite(n) ? String(n) : "";
  const totals = entry.totals ?? {};
  const last = step === ENTRY_STEPS.length - 1;
  const expenseTotal = expenses.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const nozzleLabels = ratedPumps.map(p => p.label).filter(Boolean);
  const cashierLabel = shift.cashierNames?.join(", ") || "Unassigned";
  const goStep = (next: number) => {
    if (next === step) return;
    setLubeEditing(current => current.map(() => false));
    setCreditSeal(tick => tick + 1);
    setPaymentsSeal(tick => tick + 1);
    setExpensesSeal(tick => tick + 1);
    setStep(next);
    if (dirty && canEntry && !disabled && !write.busy) {
      void save(false).catch(error => feedback.fail(error));
    }
  };
  const [scrollTick, setScrollTick] = useState(0);
  const onBodyScroll = useCallback(() => {
    setScrollTick(tick => tick + 1);
  }, []);
  const [setLubeHeader, showLubeAdd] = useHeaderScrolledAway(lubes.length > 0, scrollTick);
  const addLube = () => {
    if (disabled || !canEntry || !source.products.length) return;
    const product = source.products[0];
    change(setLubes)([...lubes, {
      productId: product.id,
      qty: 1,
      rate: product.rate,
      discount: product.discount ?? 0,
      gst: product.gst == null ? 18 : Number(product.gst) || 0,
      mode: "cash",
      customerId: null,
      customerName: "",
      phone: "",
      vehicle: "",
    }]);
    setLubeEditing(current => [...current, true]);
  };

  async function createLubeCustomer(input: { name: string; phone: string; vehicle?: string }): Promise<CustomerOption> {
    if (!outletId) throw new Error("Select an outlet before adding a customer.");
    const phone = normalizeIndianMobile(input.phone);
    if (!isIndianMobile(phone)) throw new Error("Enter a 10-digit mobile starting with 6–9.");
    const saved = await api<ContactRow>("/api/contacts", {
      method: "POST",
      body: {
        outletId,
        tab: "customers",
        name: input.name.trim(),
        phone,
        notes: input.vehicle?.trim() ? `Vehicle: ${input.vehicle.trim()}` : "",
      },
    });
    const created: CustomerOption = {
      id: String(saved.id),
      name: String(saved.name ?? input.name).trim(),
      phone: String(saved.phone ?? phone).trim(),
      vehicle: input.vehicle?.trim() || undefined,
    };
    setLubeContacts(current => current.some(row => row.id === created.id) ? current : [created, ...current]);
    if (created.vehicle) {
      setVehicleOptions(current => current.includes(created.vehicle!) ? current : [...current, created.vehicle!]);
    }
    void contacts.refetch();
    return created;
  }

  return <KeyboardAvoidingView style={entryStyles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <View style={entryStyles.header}>
      <View style={entryStyles.flex}>
        <Text accessibilityRole="header" style={entryStyles.title}>Shift Entry</Text>
        <Text style={entryStyles.subtitle} numberOfLines={1}>
          {shift.label} · {clockRange(shift.startsAt, shift.endsAt)} · {cashierLabel}
          {nozzleLabels.length ? ` · ${nozzleLabels.slice(0, 2).join(", ")}` : ""}
        </Text>
      </View>
      <Stamp label={statusLabel(shift.status)} tone={statusTone(shift.status)} />
    </View>

    <View style={entryStyles.stepperWrap}>
      <View style={entryStyles.stepper}>
        {ENTRY_STEPS.map((item, index) => {
          const current = index === step;
          const done = index < step;
          const first = index === 0;
          const last = index === ENTRY_STEPS.length - 1;
          const lineBefore = index > 0 && index <= step;
          const lineAfter = index < step;
          return <Pressable
            key={item.title}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            accessibilityState={{ selected: current, disabled: write.busy }}
            disabled={write.busy}
            onPress={() => goStep(index)}
            style={entryStyles.step}
          >
            <View style={entryStyles.stepTrack}>
              <View style={[entryStyles.stepLine, first ? entryStyles.stepLineHidden : null, lineBefore ? entryStyles.stepLineOn : null]} />
              <View style={[entryStyles.stepDot, current ? entryStyles.stepDotActive : null, done ? entryStyles.stepDotDone : null]}>
                {done
                  ? <Text style={entryStyles.stepCheck}>✓</Text>
                  : <Text style={[entryStyles.stepNum, current ? entryStyles.stepNumActive : null]}>{index + 1}</Text>}
              </View>
              <View style={[entryStyles.stepLine, last ? entryStyles.stepLineHidden : null, lineAfter ? entryStyles.stepLineOn : null]} />
            </View>
            <Text style={[entryStyles.stepLabel, current ? entryStyles.stepLabelActive : null, done ? entryStyles.stepLabelDone : null]} numberOfLines={1}>{item.short}</Text>
          </Pressable>;
        })}
      </View>
    </View>

    <ScrollView
      key={step}
      style={entryStyles.flex}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={entryStyles.body}
      onScroll={onBodyScroll}
      scrollEventThrottle={64}
    >
      {shift.dsrLocked ? <ErrorNotice message="DSR is locked. Shift figures are read-only." /> : null}
      {noCashier ? <ErrorNotice message="Assign at least one cashier before entering transactions." /> : null}
      {locked && !shift.dsrLocked ? <Label muted>This shift is read-only for your role or duty window.</Label> : null}
      {user?.role === "staff" && !punched ? <Label muted>Check in through Attendance before entering shift readings or transactions.</Label> : null}
      <ErrorNotice message={feedback.error ?? write.error} />
      {write.busy ? <Label muted>Saving…</Label> : null}
      {!write.busy && feedback.notice ? <Label>{feedback.notice}</Label> : null}

      {step === 0 ? <>
        <View style={entryStyles.pumpSection}>
          <View style={entryStyles.sectionHead}>
            <View style={entryStyles.sectionHeadTitleRow}>
              <Text style={entryStyles.sectionHeadTitle}>Pump readings</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="How pump readings are calculated"
                hitSlop={8}
                onPress={() => setPumpHelpOpen(true)}
                style={entryStyles.infoBtn}
              >
                <Icon name="information-circle-outline" size={18} color={colors.muted} />
              </Pressable>
            </View>
            <OfferChooser
              offers={offers}
              selected={selectedOfferIds}
              locked={disabled || !canEntry}
              onChange={applyOfferSelection}
            />
          </View>
          <Modal visible={pumpHelpOpen} transparent animationType="fade" onRequestClose={() => setPumpHelpOpen(false)}>
            <View style={entryStyles.helpModal}>
              <Pressable style={entryStyles.helpScrim} accessibilityLabel="Close" onPress={() => setPumpHelpOpen(false)} />
              <View style={entryStyles.helpPopup}>
                <View style={entryStyles.helpHead}>
                  <Text style={entryStyles.helpTitle}>Pump readings</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => setPumpHelpOpen(false)}>
                    <Icon name="close" size={20} color={colors.muted} />
                  </Pressable>
                </View>
                <Text style={entryStyles.helpBody}>Quantity sold is closing reading minus opening reading. Sales amount is (quantity sold − test) × rate.</Text>
                <Button title="Got it" onPress={() => setPumpHelpOpen(false)} />
              </View>
            </View>
          </Modal>
          {ratedPumps.map((p, i) => {
            const own = managers(user) || cashier || detail.duties.some(d => d.partyId === user?.id && d.nozzleId === p.id && !d.checkedOutAt);
            const litres = Math.max(0, p.closing - p.opening - p.test);
            const gross = litres * p.rate;
            const discount = discountOf(p);
            const fuelTint = productColor(p.fuel);
            const closingDisabled = disabled || !pumpPermission || !own;
            const testDisabled = disabled || !canEntry;
            return <View key={p.id} style={entryStyles.pumpCard}>
              <View style={entryStyles.pumpTop}>
                <Text style={entryStyles.pumpTitle}>{p.label}</Text>
                <View style={[entryStyles.fuelPill, { backgroundColor: `${fuelTint}22` }]}>
                  <Text style={[entryStyles.fuelPillText, { color: fuelTint }]}>{p.fuel}</Text>
                </View>
              </View>
              <View style={entryStyles.meterRow}>
                <MeterCell label="Opening" value={numberText(p.opening)} disabled />
                <MeterCell label="Closing" value={numberText(p.closing)} editable disabled={closingDisabled} onChange={value => applyClosing(i, value)} />
                <MeterCell label="Test (L)" value={numberText(p.test)} editable disabled={testDisabled} onChange={value => patchPump(i, { test: value.trim() ? Number(value) : NaN, rate: p.rate })} />
                <MeterCell label="Sold (L)" value={Number.isFinite(litres) ? quantity(litres) : "—"} tone="sold" />
              </View>
              <View style={entryStyles.pumpFooter}>
                <Text style={entryStyles.pumpMeta}>Rate {money(p.rate)}</Text>
                {discount > 0 ? <Text style={entryStyles.pumpMeta}>Disc. {money(discount)}</Text> : null}
                <Text style={[entryStyles.pumpMeta, entryStyles.pumpSales]}>Sales amount {money(saleAfterDiscount(gross, discount))}</Text>
              </View>
              {!closingDisabled ? <Pressable accessibilityRole="button" accessibilityLabel={`Scan closing reading for ${p.label}`} onPress={() => setScanIndex(i)} style={entryStyles.scanLink}>
                <Icon name="receipt-outline" size={16} color={colors.primary} /><Text style={entryStyles.scanLinkText}>Scan reading from bill</Text>
              </Pressable> : null}
              {!canEntry && own ? <Button title="Save closing reading" busy={write.busy} disabled={disabled || !pumpPermission} onPress={() => { void saveReading(i); }} /> : null}
            </View>;
          })}
          {!ratedPumps.length ? <Empty text="No nozzles assigned to this shift." /> : null}
          <ScanReadingSheet visible={scanIndex !== null} label={scanIndex !== null ? ratedPumps[scanIndex]?.label ?? "" : ""} opening={scanIndex !== null ? ratedPumps[scanIndex]?.opening ?? NaN : NaN}
            onClose={() => setScanIndex(null)} onPick={value => { if (scanIndex !== null) applyClosing(scanIndex, String(value)); }} />
        </View>
        <Section title="Payment summary">
          <KpiGrid>
            {PAY_SUMMARY.map(item => (
              <KpiCard key={item.code} label={item.label} value={money(totals[item.code] ?? 0)} icon={item.icon} wash={item.wash} span="half" />
            ))}
          </KpiGrid>
          <Stat label="Total received" value={money(totalCollected)} />
          <Button title="View detailed payments" variant="secondary" onPress={() => goStep(3)} />
        </Section>
      </> : null}

      {step === 1 ? <>
        <View style={entryStyles.lubeSection}>
          <View ref={setLubeHeader} collapsable={false} style={entryStyles.lubeHead}>
            <Text style={entryStyles.sectionHeadTitle}>Lube / Product Sales</Text>
            <AddChip
              label="Add"
              disabled={disabled || !canEntry || !source.products.length}
              onPress={addLube}
            />
          </View>
          {lubes.length ? <TextInput
            accessibilityLabel="Search products"
            value={lubeSearch}
            onChangeText={setLubeSearch}
            placeholder="Search product…"
            placeholderTextColor={colors.muted}
            style={entryStyles.lubeSearch}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
          /> : null}
          {!lubes.length ? <Text style={entryStyles.emptyHint}>No product sales on this shift.</Text> : null}
          {lubes.flatMap((l, i) => {
            const productName = source.products.find(p => p.id === l.productId)?.name ?? "Product";
            const q = lubeSearch.trim().toLowerCase();
            if (q && !productName.toLowerCase().includes(q)) return [];
            const locked = disabled || !canEntry;
            const qty = Number.isFinite(l.qty) ? l.qty : 0;
            const lineAmount = lubeLineAmount(qty, l.rate, l.gst, l.discount);
            const modeLabel = activeOptions.find(m => m.value === l.mode)?.label ?? l.mode;
            const isEditing = lubeEditing[i] === true;
            const bumpQty = (delta: number) => {
              if (locked) return;
              change(setLubes)(lubes.map((r, n) => n === i ? { ...r, qty: Math.max(0, (Number.isFinite(r.qty) ? r.qty : 0) + delta) } : r));
            };
            const removeLube = () => {
              change(setLubes)(lubes.filter((_, n) => n !== i));
              setLubeEditing(current => current.filter((_, n) => n !== i));
            };
            if (!isEditing) {
              return [<Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${productName}`}
                disabled={locked}
                onPress={() => setLubeEditing(current => lubes.map((_, n) => n === i ? true : current[n] === true))}
                style={({ pressed }) => [entryStyles.summaryCard, pressed ? entryStyles.lubeAddPressed : null]}
              >
                <View style={entryStyles.summaryTop}>
                  <View style={entryStyles.flex}>
                    <Text style={entryStyles.summaryTitle} numberOfLines={1}>{productName}</Text>
                    <Text style={entryStyles.summaryMeta} numberOfLines={2}>
                      Qty {qty} · {modeLabel} · Rate {money(l.rate)}
                      {(l.discount ?? 0) > 0 ? ` · Disc. ${money(l.discount ?? 0)}` : ""}
                      {(Number(l.gst) || 0) > 0 ? ` · GST ${Number(l.gst)}%` : ""}
                      {l.customerName?.trim() ? `\n${l.customerName.trim()}${l.phone ? ` · ${l.phone}` : ""}${l.vehicle ? ` · ${l.vehicle}` : ""}` : (l.vehicle ? `\n${l.vehicle}` : "")}
                    </Text>
                  </View>
                  <Text style={entryStyles.summaryAmount}>{money(lineAmount)}</Text>
                </View>
                {!locked ? <Text style={entryStyles.summaryHint}>Tap to edit</Text> : null}
              </Pressable>];
            }
            return [<View key={i} style={entryStyles.lubeCard}>
              <View style={entryStyles.lubeTop}>
                <View style={entryStyles.lubeIdentity}>
                  <Picker
                    compact
                    label="Product"
                    value={l.productId}
                    options={source.products.map(p => ({ value: p.id, label: p.name }))}
                    disabled={locked}
                    onChange={id => {
                      const next = source.products.find(p => p.id === id);
                      change(setLubes)(lubes.map((r, n) => n === i ? {
                        ...r,
                        productId: id,
                        rate: next?.rate ?? 0,
                        discount: next?.discount ?? 0,
                        gst: next?.gst == null ? 18 : Number(next.gst) || 0,
                      } : r));
                    }}
                  />
                </View>
                <View style={entryStyles.qtyStepper}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Decrease quantity" disabled={locked || qty <= 0} onPress={() => bumpQty(-1)} style={entryStyles.qtyBtn}>
                    <Text style={entryStyles.qtyBtnText}>−</Text>
                  </Pressable>
                  <Text style={entryStyles.qtyValue}>{qty}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Increase quantity" disabled={locked} onPress={() => bumpQty(1)} style={entryStyles.qtyBtn}>
                    <Text style={entryStyles.qtyBtnText}>+</Text>
                  </Pressable>
                </View>
              </View>
              <View style={entryStyles.lubeMetrics}>
                <View style={entryStyles.lubeMetricWide}>
                  <Text style={entryStyles.lubeMetricLabel}>Payment</Text>
                  <Picker
                    compact
                    label="Payment Mode"
                    value={l.mode}
                    options={activeOptions}
                    disabled={locked}
                    onChange={mode => change(setLubes)(lubes.map((r, n) => n === i ? { ...r, mode } : r))}
                  />
                </View>
                <View style={entryStyles.lubeMetric}>
                  <Text style={entryStyles.lubeMetricLabel}>Rate (₹)</Text>
                  <TextInput
                    accessibilityLabel="Rate"
                    value={numberText(l.rate)}
                    editable={!locked}
                    keyboardType="decimal-pad"
                    onChangeText={v => change(setLubes)(lubes.map((r, n) => n === i ? { ...r, rate: v.trim() ? Number(v) : NaN } : r))}
                    style={[entryStyles.lubeMetricInput, locked ? entryStyles.lubeMetricInputDisabled : null]}
                  />
                </View>
                <View style={entryStyles.lubeMetric}>
                  <Text style={entryStyles.lubeMetricLabel}>Discount (₹)</Text>
                  <TextInput
                    accessibilityLabel="Discount"
                    value={numberText(l.discount ?? 0)}
                    editable={!locked}
                    keyboardType="decimal-pad"
                    onChangeText={v => change(setLubes)(lubes.map((r, n) => n === i ? { ...r, discount: v.trim() ? Number(v) : 0 } : r))}
                    style={[entryStyles.lubeMetricInput, locked ? entryStyles.lubeMetricInputDisabled : null]}
                  />
                </View>
                <View style={entryStyles.lubeMetric}>
                  <Text style={entryStyles.lubeMetricLabel}>GST %</Text>
                  <TextInput
                    accessibilityLabel="GST percent"
                    value={numberText(l.gst ?? 0)}
                    editable={!locked}
                    keyboardType="decimal-pad"
                    onChangeText={v => change(setLubes)(lubes.map((r, n) => n === i ? { ...r, gst: v.trim() ? Number(v) : 0 } : r))}
                    style={[entryStyles.lubeMetricInput, locked ? entryStyles.lubeMetricInputDisabled : null]}
                  />
                </View>
                <View style={entryStyles.lubeAmount}>
                  <Text style={entryStyles.lubeMetricLabel}>Amount</Text>
                  <Text style={entryStyles.lubeAmountValue} numberOfLines={1}>{money(lineAmount)}</Text>
                </View>
              </View>
              <View style={entryStyles.lubeCustomerBlock}>
                <Text style={entryStyles.lubeMetricLabel}>Customer (optional)</Text>
                <SearchableCustomerSelect
                  compact
                  label="Customer (optional)"
                  value={l.customerId ?? ""}
                  options={lubeContacts}
                  disabled={locked}
                  onChange={customer => {
                    change(setLubes)(lubes.map((r, n) => n === i ? {
                      ...r,
                      customerId: customer?.id ?? null,
                      customerName: customer?.name ?? "",
                      phone: customer?.phone ?? "",
                      vehicle: customer?.vehicle || r.vehicle || "",
                    } : r));
                    if (customer?.vehicle) {
                      setVehicleOptions(current => current.includes(customer.vehicle!) ? current : [...current, customer.vehicle!]);
                    }
                  }}
                  onCreate={createLubeCustomer}
                />
                {(l.customerName ?? "").trim() ? <>
                  <View style={entryStyles.lubeMetrics}>
                    <View style={entryStyles.lubeMetricWide}>
                      <Text style={entryStyles.lubeMetricLabel}>Mobile *</Text>
                      <TextInput
                        accessibilityLabel="Customer mobile"
                        value={l.phone ?? ""}
                        editable={!locked}
                        keyboardType="phone-pad"
                        onChangeText={v => change(setLubes)(lubes.map((r, n) => n === i ? { ...r, phone: v } : r))}
                        placeholder="10-digit mobile"
                        placeholderTextColor={colors.muted}
                        style={[
                          entryStyles.lubeMetricInput,
                          locked ? entryStyles.lubeMetricInputDisabled : null,
                          !lubeCustomerReady(l) ? entryStyles.lubeMetricInputWarn : null,
                        ]}
                      />
                    </View>
                    <View style={entryStyles.lubeMetricWide}>
                      <VehicleNumberSelect
                        label="Vehicle"
                        value={l.vehicle ?? ""}
                        options={vehicleOptions}
                        disabled={locked}
                        onChange={vehicle => {
                          change(setLubes)(lubes.map((r, n) => n === i ? { ...r, vehicle } : r));
                          if (vehicle) setVehicleOptions(current => current.includes(vehicle) ? current : [...current, vehicle]);
                        }}
                        onCreate={async vehicle => {
                          setVehicleOptions(current => current.includes(vehicle) ? current : [...current, vehicle]);
                        }}
                      />
                    </View>
                  </View>
                  {!lubeCustomerReady(l) ? (
                    <Text style={entryStyles.lubeCustomerHint}>Mobile is required when a customer is added.</Text>
                  ) : null}
                </> : null}
              </View>
              {!locked ? <View style={entryStyles.doneRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Delete"
                  onPress={removeLube}
                  style={({ pressed }) => [entryStyles.deleteBtn, pressed ? entryStyles.lubeAddPressed : null]}
                >
                  <Icon name="trash" size={18} color={colors.danger} />
                  <Text style={entryStyles.deleteBtnText}>Delete</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Done"
                  onPress={() => {
                    if (!lubeCustomerReady(l)) {
                      Alert.alert("Mobile required", "Enter a valid 10-digit mobile when a customer is selected.");
                      return;
                    }
                    commitRow(() => setLubeEditing(current => current.map((open, n) => n === i ? false : open)));
                  }}
                  style={({ pressed }) => [entryStyles.doneBtn, pressed ? entryStyles.lubeAddPressed : null]}
                >
                  <Icon name="checkmark-circle" size={18} color="#FFFFFF" />
                  <Text style={entryStyles.doneBtnText}>Done</Text>
                </Pressable>
              </View> : null}
            </View>];
          })}
          {lubes.length && lubeSearch.trim() && !lubes.some(l => {
            const name = source.products.find(p => p.id === l.productId)?.name ?? "";
            return name.toLowerCase().includes(lubeSearch.trim().toLowerCase());
          }) ? <Text style={entryStyles.emptyHint}>No products match “{lubeSearch.trim()}”.</Text> : null}
          <AddBelow
            visible={showLubeAdd}
            label="Add lube / product"
            disabled={disabled || !canEntry || !source.products.length}
            onPress={addLube}
          />
          {lubes.length ? <Stat label="Total" value={money(shopAmount)} /> : null}
        </View>
        <Section title="Notes (Optional)">
          <TextInput
            accessibilityLabel="Lube notes"
            value={entry.lubeNotes ?? ""}
            editable={!disabled && canEntry}
            multiline
            placeholder="Enter any notes related to lube / product sales for this shift…"
            placeholderTextColor={colors.muted}
            onChangeText={v => patchEntry({ lubeNotes: v })}
            style={[entryStyles.notesInput, (disabled || !canEntry) ? entryStyles.notesInputDisabled : null]}
          />
        </Section>
      </> : null}

      {step === 2 ? <>
        <CreditRows
          title="Credit Sales"
          addLabel="Add"
          emptyText="No credit sales yet. Add a customer and amount."
          rows={entry.creditSales ?? []}
          customers={source.creditCustomers}
          temporary={source.tempCreditCustomers}
          disabled={disabled || !canEntry || !permitted(user, "credit_sale")}
          seal={creditSeal}
          scrollTick={scrollTick}
          onChange={rows => {
            patchEntry({
              creditSales: rows,
              totals: {
                ...totals,
                credit: rows.filter(r => r.kind === "credit").reduce((n, r) => n + r.amount, 0),
                temp_credit: rows.filter(r => r.kind === "temp_credit").reduce((n, r) => n + r.amount, 0),
              },
            });
          }}
          onCommit={commitRow}
        />
        <CreditRows
          title="Credit received"
          addLabel="Add"
          emptyText="No credit collected yet. Choose a customer and the amount they paid."
          rows={entry.creditReceipts ?? []}
          customers={source.creditCustomers}
          temporary={source.tempCreditCustomers}
          disabled={disabled || !canEntry || !permitted(user, "credit_sale")}
          seal={creditSeal}
          scrollTick={scrollTick}
          onChange={rows => patchEntry({ creditReceipts: rows })}
          onCommit={commitRow}
        />
      </> : null}

      {step === 3 ? <PaymentsMobile
        totals={totals}
        payments={payments}
        activeOptions={activeOptions}
        creditSales={entry.creditSales ?? []}
        disabled={disabled || !canEntry}
        paymentNotes={entry.paymentNotes ?? ""}
        onPaymentNotes={v => patchEntry({ paymentNotes: v })}
        onTotals={next => patchEntry({ totals: next })}
        onPayments={next => change(setPayments)(next)}
        cashReceipts={source.cashReceipts}
        receiptId={receiptId}
        counts={counts}
        setReceiptId={setReceiptId}
        setCounts={setCounts}
        onReceiveCash={() => { void receiveCash(); }}
        onDeleteCashReceipt={id => { void deleteCashReceipt(id); }}
        writeBusy={write.busy}
        dirty={dirty}
        canCashReceive={!!canEntry && !disabled && permitted(user, "cash_handling")}
        scrollTick={scrollTick}
        seal={paymentsSeal}
        onCommit={commitRow}
      /> : null}

      {step === 4 ? <ExpensesMobile
        expenses={expenses}
        onExpenses={next => change(setExpenses)(next)}
        adjustments={adjustments}
        onAdjustments={next => change(setAdjustments)(next)}
        categoryOptions={expenseCategories.options}
        modeOptions={activeOptions.filter(m => !["credit", "temp_credit"].includes(m.value))}
        defaultCategory={expenseCategories.names[0] ?? ""}
        disabled={disabled || !canEntry || !permitted(user, "expenses")}
        adjustDisabled={disabled || !canEntry}
        scrollTick={scrollTick}
        seal={expensesSeal}
        onCommit={commitRow}
      /> : null}

      {step === 5 ? <DetailsMobile
        entry={entry}
        onPatch={patchEntry}
        pumps={ratedPumps}
        staff={source.staff}
        outletId={outletId ?? ""}
        disabled={disabled || !canEntry}
      /> : null}

      {step === 6 ? <ReviewMobile
        pumps={ratedPumps}
        discountOf={discountOf}
        lubes={lubes}
        products={source.products}
        expenses={expenses}
        creditSales={entry.creditSales ?? []}
        cashReceipts={source.cashReceipts}
        entry={entry}
        totals={totals}
        payments={payments}
        staff={source.staff}
        fuelAmount={fuelAmount}
        shopAmount={shopAmount}
        expenseTotal={expenseTotal}
      /> : null}
    </ScrollView>

    <View style={entryStyles.footer}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous"
        disabled={step === 0 || footerBusy}
        onPress={() => goStep(Math.max(0, step - 1))}
        style={({ pressed }) => [
          entryStyles.footerNav,
          entryStyles.footerNavSecondary,
          (step === 0 || footerBusy) ? entryStyles.footerNavDisabled : null,
          pressed && !footerBusy ? entryStyles.footerNavPressed : null,
        ]}
      >
        <Icon name="chevron-back" size={18} color={colors.secondaryForeground} />
        <Text style={entryStyles.footerNavSecondaryText}>Previous</Text>
      </Pressable>
      <View style={entryStyles.footerActions}>
        {canEntry ? (
          <View
            style={[
              entryStyles.footerDraftBtn,
              (locked || noCashier || footerBusy) ? entryStyles.footerNavDisabled : null,
            ]}
          >
            {draftBusy ? <ActivityIndicator size="small" color={colors.secondaryForeground} /> : null}
            <Text style={entryStyles.footerDraftBtnText}>{draftBusy ? "Saving…" : "Save as Draft"}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={draftBusy ? "Saving" : "Save as Draft"}
              accessibilityState={{ disabled: locked || noCashier || footerBusy, busy: draftBusy }}
              disabled={locked || noCashier || footerBusy}
              onPress={() => { void saveDraft(); }}
              style={({ pressed }) => [
                StyleSheet.absoluteFill,
                pressed && !footerBusy ? entryStyles.footerNavPressed : null,
              ]}
            />
          </View>
        ) : null}
        {last ? (
          <View
            style={[
              entryStyles.footerSubmitBtn,
              (!canEntry || locked || noCashier || footerBusy) ? entryStyles.footerNavDisabled : null,
            ]}
          >
            {submitBusy ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
            <Text style={entryStyles.footerSubmitBtnText}>
              {submitBusy ? "Submitting…" : (shift.status === "closed" ? "Save closed shift" : "Submit Shift")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={submitBusy ? "Submitting" : "Submit Shift"}
              accessibilityState={{ disabled: !canEntry || locked || noCashier || footerBusy, busy: submitBusy }}
              disabled={!canEntry || locked || noCashier || footerBusy}
              onPress={() => { void saveSubmit(); }}
              style={({ pressed }) => [
                StyleSheet.absoluteFill,
                pressed && !footerBusy ? entryStyles.footerNavPressed : null,
              ]}
            />
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next"
            disabled={footerBusy}
            onPress={() => goStep(Math.min(ENTRY_STEPS.length - 1, step + 1))}
            style={({ pressed }) => [
              entryStyles.footerNav,
              entryStyles.footerNavPrimary,
              footerBusy ? entryStyles.footerNavDisabled : null,
              pressed && !footerBusy ? entryStyles.footerNavPressed : null,
            ]}
          >
            <Text style={entryStyles.footerNavPrimaryText}>Next</Text>
            <Icon name="chevron-forward" size={18} color="#FFFFFF" />
          </Pressable>
        )}
      </View>
    </View>

    <SaveShiftDialog
      open={leaveAction != null}
      busy={draftBusy}
      onClose={dismissLeave}
      onDiscard={discardLeave}
      onSave={() => { void saveAndLeave(); }}
    />
  </KeyboardAvoidingView>;
}

function MeterCell({ label, value, editable = false, disabled = false, onChange, tone }: {
  label: string; value: string; editable?: boolean; disabled?: boolean; onChange?: (value: string) => void; tone?: "sold";
}) {
  const canType = editable && !disabled;
  return <View style={[
    entryStyles.meterCell,
    tone === "sold" ? entryStyles.meterSold : null,
    !editable && disabled ? entryStyles.meterDisabled : null,
    editable ? entryStyles.meterEditable : null,
  ]}>
    <Text style={[entryStyles.meterLabel, disabled ? entryStyles.meterLabelDisabled : null]}>{label}</Text>
    {editable ? <TextInput
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      value={value}
      onChangeText={onChange}
      keyboardType="decimal-pad"
      editable={canType}
      style={[entryStyles.meterInput, !canType ? entryStyles.meterInputDisabled : null]}
    /> : <Text style={[entryStyles.meterValue, disabled ? entryStyles.meterValueDisabled : null]} numberOfLines={1} adjustsFontSizeToFit>{value || "—"}</Text>}
  </View>;
}

/** Web OfferPicker: compact header button (right) that opens a multi-select popup. */
function OfferChooser({ offers, selected, locked, onChange }: {
  offers: OfferDiscountInput[]; selected: string[]; locked: boolean; onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = offers.filter(offer => !q || `${offer.name} ${offer.applicable}`.toLowerCase().includes(q));
  const picked = offers.filter(offer => selected.includes(offer.id));
  const buttonLabel = picked.length === 0
    ? "Choose offers"
    : picked.length === 1
      ? `Choose offers · ${picked[0].name}`
      : `Choose offers · ${picked.length}`;
  return <>
    <View style={offerStyles.aside}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Choose offers"
        disabled={locked}
        onPress={() => { if (!locked) setOpen(true); }}
        style={({ pressed }) => [offerStyles.button, locked ? offerStyles.disabled : null, pressed && !locked ? offerStyles.pressed : null]}
      >
        <Text style={offerStyles.buttonText} numberOfLines={1}>{buttonLabel}</Text>
        <Icon name="chevron-down" size={14} color={colors.secondaryForeground} />
      </Pressable>
      {picked.length ? <View style={offerStyles.chips}>
        {picked.map(offer => (
          <View key={offer.id} style={offerStyles.chip}>
            <Text style={offerStyles.chipText} numberOfLines={1}>{offer.name}</Text>
            {locked ? null : <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${offer.name}`}
              hitSlop={6}
              onPress={() => onChange(selected.filter(id => id !== offer.id))}
            >
              <Icon name="close" size={14} color={colors.muted} />
            </Pressable>}
          </View>
        ))}
      </View> : null}
    </View>
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => { setOpen(false); setQuery(""); }}>
      <View style={offerStyles.modal}>
        <Pressable style={offerStyles.scrim} accessibilityLabel="Close offers" onPress={() => { setOpen(false); setQuery(""); }} />
        <View style={offerStyles.popup}>
          <View style={offerStyles.sheetHead}>
            <Text style={offerStyles.sheetTitle}>Choose offers</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => { setOpen(false); setQuery(""); }}>
              <Icon name="close" size={20} color={colors.muted} />
            </Pressable>
          </View>
          <Field label="Search offers" value={query} onChangeText={setQuery} />
          <ScrollView keyboardShouldPersistTaps="handled" style={offerStyles.list}>
            {!offers.length ? <Label muted>No active offers on this outlet.</Label> : null}
            {offers.length && !shown.length ? <Label muted>No match.</Label> : null}
            {shown.map(offer => {
              const on = selected.includes(offer.id);
              return <Pressable
                key={offer.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => onChange(on ? selected.filter(id => id !== offer.id) : [...selected, offer.id])}
                style={offerStyles.row}
              >
                <View style={[offerStyles.check, on ? offerStyles.checkOn : null]}>
                  {on ? <Text style={offerStyles.checkMark}>✓</Text> : null}
                </View>
                <View style={offerStyles.flex}>
                  <Text style={offerStyles.rowTitle}>{offer.name}</Text>
                  {offer.applicable ? <Text style={offerStyles.rowMeta} numberOfLines={1}>{offer.applicable}</Text> : null}
                </View>
              </Pressable>;
            })}
          </ScrollView>
          <Button title="Done" onPress={() => { setOpen(false); setQuery(""); }} />
        </View>
      </View>
    </Modal>
  </>;
}

const offerStyles = StyleSheet.create({
  aside: { alignItems: "flex-end", gap: 6, maxWidth: 200, flexShrink: 1 },
  flex: { flex: 1, minWidth: 0 },
  button: {
    flexDirection: "row", alignItems: "center", gap: 6, maxWidth: 200,
    backgroundColor: colors.secondary, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8,
  },
  buttonText: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.secondaryForeground },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "flex-end" },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 4, maxWidth: 180,
    backgroundColor: colors.subtle, borderRadius: 999, paddingLeft: 10, paddingRight: 6, paddingVertical: 4,
  },
  chipText: { fontFamily: fonts.medium, fontSize: 11, color: colors.ink, flexShrink: 1 },
  modal: { flex: 1, justifyContent: "center", paddingHorizontal: 20 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: "#00000066" },
  popup: { ...surface, padding: 16, gap: 12, maxHeight: "70%", zIndex: 1 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  sheetTitle: { fontFamily: fonts.semibold, fontSize: 17, color: colors.ink },
  list: { maxHeight: 260 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  check: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkMark: { fontFamily: fonts.semibold, fontSize: 12, color: "#fff", lineHeight: 14 },
  rowTitle: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  rowMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, marginTop: 1 },
});

function useHeaderScrolledAway(hasItems: boolean, scrollTick: number) {
  const [header, setHeader] = useState<(React.ElementRef<typeof View> & {
    measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void;
  }) | null>(null);
  const [away, setAway] = useState(false);
  if (!hasItems && away) setAway(false);
  useEffect(() => {
    if (!hasItems || !header?.measureInWindow) return;
    header.measureInWindow((_x, y, _w, h) => {
      const next = y + h < 72;
      setAway(prev => (prev === next ? prev : next));
    });
  }, [hasItems, scrollTick, header]);
  return [setHeader, away && hasItems] as const;
}

function AddChip({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [
      entryStyles.lubeAddBtn,
      disabled ? entryStyles.lubeAddDisabled : null,
      pressed ? entryStyles.lubeAddPressed : null,
    ]}
  >
    <Text style={entryStyles.lubeAddPlus}>+</Text>
    <Text style={entryStyles.lubeAddText}>{label}</Text>
  </Pressable>;
}

function AddBelow({ label, disabled, onPress, visible }: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  visible: boolean;
}) {
  const [progress] = useState(() => new Animated.Value(visible ? 1 : 0));
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    const anim = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: 240,
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
    return () => anim.stop();
  }, [visible, progress]);

  if (!mounted) return null;

  return <Animated.View
    pointerEvents={visible ? "auto" : "none"}
    style={{
      opacity: progress,
      transform: [{
        translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }),
      }],
    }}
  >
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || !visible}
      onPress={onPress}
      style={({ pressed }) => [
        entryStyles.addBelowBtn,
        disabled ? entryStyles.lubeAddDisabled : null,
        pressed ? entryStyles.lubeAddPressed : null,
      ]}
    >
      <Text style={entryStyles.addBelowPlus}>+</Text>
      <Text style={entryStyles.addBelowText}>{label}</Text>
    </Pressable>
  </Animated.View>;
}

function CreditRows({ title, addLabel, emptyText, rows, customers, temporary, disabled, seal, scrollTick, onChange, onCommit }: {
  title: string;
  addLabel: string;
  emptyText: string;
  rows: Credit[];
  customers: Bundle["creditCustomers"];
  temporary: Bundle["tempCreditCustomers"];
  disabled: boolean;
  seal: number;
  scrollTick: number;
  onChange: (rows: Credit[]) => void;
  onCommit?: (collapse: () => void) => void;
}) {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<boolean[]>(() => rows.map(() => false));
  const [setCreditHeader, showCreditAdd] = useHeaderScrolledAway(rows.length > 0, scrollTick);
  const total = rows.reduce((sum, row) => sum + (Number.isFinite(row.amount) ? row.amount : 0), 0);
  const q = search.trim().toLowerCase();
  const patch = (index: number, value: Partial<Credit>) => onChange(rows.map((r, i) => i === index ? { ...r, ...value } : r));
  const addRow = () => {
    onChange([...rows, { kind: "credit", customerId: null, name: "", phone: "", vehicle: "", amount: 0 }]);
    setEditing(current => [...current, true]);
  };
  const visible = rows.flatMap((row, i) => {
    const haystack = `${row.name} ${row.phone} ${row.vehicle}`.toLowerCase();
    if (q && !haystack.includes(q)) return [];
    return [{ row, i }];
  });

  const [seenSeal, setSeenSeal] = useState(seal);
  const [seenLength, setSeenLength] = useState(rows.length);
  if (seal !== seenSeal) {
    setSeenSeal(seal);
    setSeenLength(rows.length);
    setEditing(rows.map(() => false));
  } else if (rows.length !== seenLength) {
    setSeenLength(rows.length);
    setEditing(current => {
      if (current.length === rows.length) return current;
      if (rows.length > current.length) return [...current, ...Array.from({ length: rows.length - current.length }, () => true)];
      return current.slice(0, rows.length);
    });
  }

  return <View style={entryStyles.lubeSection}>
    <View ref={setCreditHeader} collapsable={false} style={entryStyles.lubeHead}>
      <Text style={entryStyles.sectionHeadTitle}>{title}</Text>
      <AddChip label={addLabel} disabled={disabled} onPress={addRow} />
    </View>
    {rows.length ? <TextInput
      accessibilityLabel="Search customers"
      value={search}
      onChangeText={setSearch}
      placeholder="Search customer…"
      placeholderTextColor={colors.muted}
      style={entryStyles.lubeSearch}
      autoCapitalize="none"
      autoCorrect={false}
      clearButtonMode="while-editing"
    /> : null}
    {!rows.length ? <Text style={entryStyles.emptyHint}>{emptyText}</Text> : null}
    {visible.map(({ row, i }) => {
      const isEditing = editing[i] === true;
      const typeLabel = row.kind === "temp_credit" ? "Temporary credit" : "Credit";
      const customerLabel = row.name || "Customer";
      if (!isEditing) {
        return <Pressable
          key={i}
          accessibilityRole="button"
          accessibilityLabel={`Edit ${customerLabel}`}
          disabled={disabled}
          onPress={() => setEditing(current => current.map((open, n) => n === i ? true : open))}
          style={({ pressed }) => [entryStyles.summaryCard, pressed ? entryStyles.lubeAddPressed : null]}
        >
          <View style={entryStyles.summaryTop}>
            <View style={entryStyles.flex}>
              <Text style={entryStyles.summaryTitle} numberOfLines={1}>{customerLabel}</Text>
              <Text style={entryStyles.summaryMeta} numberOfLines={1}>
                {typeLabel}{row.vehicle ? ` · ${row.vehicle}` : ""}
              </Text>
            </View>
            <Text style={entryStyles.summaryAmount}>{money(Number.isFinite(row.amount) ? row.amount : 0)}</Text>
          </View>
          {!disabled ? <Text style={entryStyles.summaryHint}>Tap to edit</Text> : null}
        </Pressable>;
      }
      return <View key={i} style={entryStyles.lubeCard}>
        <View style={entryStyles.lubeTop}>
          <View style={entryStyles.lubeIdentity}>
            <Picker
              compact
              label="Type"
              value={row.kind}
              options={[{ value: "credit", label: "Credit" }, { value: "temp_credit", label: "Temporary credit" }]}
              disabled={disabled}
              onChange={kind => patch(i, { kind, customerId: null, name: "" })}
            />
          </View>
        </View>
        <Picker
          compact
          label="Customer"
          value={row.customerId ?? ""}
          options={(row.kind === "temp_credit" ? temporary : customers).map(c => ({ value: c.id, label: c.name }))}
          disabled={disabled}
          onChange={id => {
            const c = [...customers, ...temporary].find(p => p.id === id);
            if (c) patch(i, { customerId: id, name: c.name, phone: c.phone, vehicle: c.vehicle });
          }}
        />
        <View style={entryStyles.lubeMetrics}>
          <View style={entryStyles.lubeMetricWide}>
            <Text style={entryStyles.lubeMetricLabel}>Amount (₹)</Text>
            <TextInput
              accessibilityLabel="Amount"
              value={Number.isFinite(row.amount) ? String(row.amount) : ""}
              editable={!disabled}
              keyboardType="decimal-pad"
              onChangeText={v => patch(i, { amount: v.trim() ? Number(v) : NaN })}
              style={[entryStyles.lubeMetricInput, disabled ? entryStyles.lubeMetricInputDisabled : null]}
            />
          </View>
          <View style={entryStyles.lubeMetricWide}>
            <Text style={entryStyles.lubeMetricLabel}>Vehicle</Text>
            <TextInput
              accessibilityLabel="Vehicle"
              value={row.vehicle}
              editable={!disabled}
              autoCapitalize="characters"
              onChangeText={next => patch(i, { vehicle: next })}
              style={[entryStyles.lubeMetricInput, disabled ? entryStyles.lubeMetricInputDisabled : null]}
              placeholder="Vehicle"
              placeholderTextColor={colors.muted}
            />
          </View>
        </View>
        {!disabled ? <View style={entryStyles.doneRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Delete"
            onPress={() => {
              onChange(rows.filter((_, n) => n !== i));
              setEditing(current => current.filter((_, n) => n !== i));
            }}
            style={({ pressed }) => [entryStyles.deleteBtn, pressed ? entryStyles.lubeAddPressed : null]}
          >
            <Icon name="trash" size={18} color={colors.danger} />
            <Text style={entryStyles.deleteBtnText}>Delete</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Done"
            onPress={() => {
              const collapse = () => setEditing(current => current.map((open, n) => n === i ? false : open));
              if (onCommit) onCommit(collapse);
              else collapse();
            }}
            style={({ pressed }) => [entryStyles.doneBtn, pressed ? entryStyles.lubeAddPressed : null]}
          >
            <Icon name="checkmark-circle" size={18} color="#FFFFFF" />
            <Text style={entryStyles.doneBtnText}>Done</Text>
          </Pressable>
        </View> : null}
      </View>;
    })}
    {rows.length && q && !visible.length ? <Text style={entryStyles.emptyHint}>No customers match “{search.trim()}”.</Text> : null}
    <AddBelow visible={showCreditAdd} label={addLabel} disabled={disabled} onPress={addRow} />
    {rows.length ? <Stat label="Total" value={money(total)} /> : null}
  </View>;
}

function reviewCashWhen(at: string) {
  return `${dateLabel(at)} · ${new Date(at).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit",
  })}`;
}

function reviewDenomSummary(counts?: Record<string, number>) {
  if (!counts) return "";
  return DENOMINATIONS.flatMap(d => {
    let qty = Number(counts[d.id] ?? 0) || 0;
    if (!qty && d.kind === "coin" && d.value === 1 && Number(counts.coins) > 0) {
      const hasCoinKeys = DENOMINATION_COINS.some(c => Number(counts[c.id]) > 0);
      if (!hasCoinKeys) qty = Math.floor(Number(counts.coins) || 0);
    }
    if (!(qty > 0)) return [];
    return [`${d.label}×${qty}`];
  }).join(" · ");
}

function ReviewMobile({
  pumps,
  discountOf,
  lubes,
  products,
  expenses,
  creditSales,
  cashReceipts,
  entry,
  totals,
  payments,
  staff,
  fuelAmount,
  shopAmount,
  expenseTotal,
}: {
  pumps: Nozzle[];
  discountOf: (pump: Nozzle) => number;
  lubes: ShopRow[];
  products: { id: string; name: string }[];
  expenses: Expense[];
  creditSales: Credit[];
  cashReceipts: Bundle["cashReceipts"];
  entry: Entry;
  totals: Record<string, number>;
  payments: Payment[];
  staff: { id: string; name: string }[];
  fuelAmount: number;
  shopAmount: number;
  expenseTotal: number;
}) {
  const cashReceivedTotal = roundPay(cashReceipts.reduce((sum, r) => sum + (Number(r.amount) || 0), 0));
  const synced = syncPaymentTotals(payments, totals, creditSales);
  const displayTotals: Record<string, number> = {
    ...totals,
    ...synced,
    cash: Number(totals.cash) || 0,
    credit: synced.credit ?? totals.credit ?? 0,
    temp_credit: synced.temp_credit ?? totals.temp_credit ?? 0,
  };
  if (cashReceivedTotal > 0 && !(Number(displayTotals.cash) > 0)) {
    displayTotals.cash = cashReceivedTotal;
  }

  const paymentLines = [
    ...PAY_SUMMARY.map(item => ({
      label: item.label === "Fleet Card" ? "Fleet Card Received" : item.label,
      value: roundPay(Number(displayTotals[item.code]) || 0),
    })),
    { label: "Expense", value: roundPay(expenseTotal) },
  ];
  const accounted = roundPay(paymentLines.reduce((sum, line) => sum + line.value, 0));
  const salesTotal = roundPay(fuelAmount + shopAmount);
  const variance = roundPay(salesTotal - accounted);
  const varianceKind = Math.abs(variance) < 0.005 ? "balanced" : variance > 0 ? "shortage" : "excess";
  const varianceAbs = Math.abs(variance);

  const pumpRows = pumps.map(p => {
    const litres = Math.max(0, p.closing - p.opening - p.test);
    return {
      id: p.id,
      label: `${p.label} ${p.fuel}`.trim(),
      qty: litres,
      amount: saleAfterDiscount(litres * p.rate, discountOf(p)),
    };
  });
  const pumpTotal = roundPay(pumpRows.reduce((sum, row) => sum + row.amount, 0));

  const lubeQty = lubes.reduce((sum, row) => sum + (Number(row.qty) || 0), 0);
  const handover = (entry.handover ?? {}) as Record<string, string>;
  const handoverName = staff.find(p => p.id === handover.cashierId)?.name
    || (handover.cashierId ? "Assigned" : "—");
  const otherBits = [entry.weather, entry.footfall, entry.events].filter(Boolean);
  const otherText = otherBits.length
    ? otherBits.join(" · ")
    : (entry.otherNotes?.trim() || "—");
  const remarksText = entry.remarks?.trim() || "—";

  return <View style={entryStyles.lubeSection}>
    <View style={entryStyles.reviewCard}>
      <Text style={entryStyles.reviewCardTitle}>Cash Received Logs</Text>
      {!cashReceipts.length ? (
        <Text style={entryStyles.emptyHint}>No cash received logged for this shift.</Text>
      ) : cashReceipts.map(r => {
        const denoms = reviewDenomSummary(r.counts);
        return <View key={r.id} style={entryStyles.reviewRow}>
          <View style={entryStyles.flex}>
            <Text style={entryStyles.reviewRowLabel}>{reviewCashWhen(r.at)}</Text>
            <Text style={entryStyles.reviewCashMeta}>{r.userName}</Text>
            {denoms ? <Text style={entryStyles.reviewCashDenom} numberOfLines={2}>{denoms}</Text> : null}
          </View>
          <Text style={entryStyles.reviewRowValue}>{money(r.amount)}</Text>
        </View>;
      })}
    </View>

    <View style={entryStyles.reviewCard}>
      <Text style={entryStyles.reviewCardTitle}>1. Pump Readings & Sales</Text>
      <View style={entryStyles.reviewHeadRow}>
        <Text style={entryStyles.reviewHeadLabel}>Pump</Text>
        <Text style={entryStyles.reviewHeadQty}>Qty Sold</Text>
        <Text style={entryStyles.reviewHeadValue}>Amount</Text>
      </View>
      {!pumpRows.length ? <Text style={entryStyles.emptyHint}>No pumps on this shift.</Text> : null}
      {pumpRows.map(row => (
        <View key={row.id} style={entryStyles.reviewRow}>
          <Text style={entryStyles.reviewRowLabel} numberOfLines={2}>{row.label}</Text>
          <Text style={[entryStyles.reviewRowValue, { width: 72 }]}>{quantity(row.qty)}</Text>
          <Text style={[entryStyles.reviewRowValue, { width: 88 }]}>{money(row.amount)}</Text>
        </View>
      ))}
      <View style={entryStyles.reviewDivider} />
      <View style={entryStyles.reviewTotalRow}>
        <Text style={entryStyles.reviewTotalLabel}>Total</Text>
        <Text style={entryStyles.reviewTotalValue}>{money(pumpTotal)}</Text>
      </View>
    </View>

    <View style={entryStyles.reviewCard}>
      <Text style={entryStyles.reviewCardTitle}>2. Payments Summary</Text>
      {paymentLines.map(line => (
        <View key={line.label} style={entryStyles.reviewRow}>
          <Text style={entryStyles.reviewRowLabel}>{line.label}</Text>
          <Text style={entryStyles.reviewRowValue}>{money(line.value)}</Text>
        </View>
      ))}
      <View style={entryStyles.reviewDivider} />
      <View style={entryStyles.reviewTotalRow}>
        <Text style={entryStyles.reviewTotalLabel}>Accounted Total</Text>
        <Text style={entryStyles.reviewTotalValue}>{money(accounted)}</Text>
      </View>
    </View>

    <View style={entryStyles.reviewCard}>
      <Text style={entryStyles.reviewCardTitle}>3. Expenses</Text>
      {!expenses.length ? (
        <View style={entryStyles.reviewRow}>
          <Text style={entryStyles.reviewRowLabel}>Total Expenses</Text>
          <Text style={entryStyles.reviewRowValue}>{money(0)}</Text>
        </View>
      ) : <>
        {expenses.map((row, i) => (
          <View key={`exp-${i}`} style={entryStyles.reviewRow}>
            <View style={entryStyles.flex}>
              <Text style={entryStyles.reviewRowLabel} numberOfLines={1}>{row.category || "Expense"}</Text>
              {row.note ? <Text style={entryStyles.reviewRowMeta} numberOfLines={1}>{row.note}</Text> : null}
            </View>
            <Text style={entryStyles.reviewRowValue}>{money(Number(row.amount) || 0)}</Text>
          </View>
        ))}
        <View style={entryStyles.reviewDivider} />
        <View style={entryStyles.reviewTotalRow}>
          <Text style={entryStyles.reviewTotalLabel}>Total Expenses</Text>
          <Text style={entryStyles.reviewTotalValue}>{money(expenseTotal)}</Text>
        </View>
      </>}
    </View>

    <View style={entryStyles.reviewCard}>
      <Text style={entryStyles.reviewCardTitle}>4. Additional Details</Text>
      <View style={entryStyles.reviewRow}>
        <Text style={entryStyles.reviewRowLabel}>Shift remarks</Text>
        <Text style={[entryStyles.reviewRowValue, { flex: 1.2 }]} numberOfLines={2}>{remarksText}</Text>
      </View>
      <View style={entryStyles.reviewRow}>
        <Text style={entryStyles.reviewRowLabel}>Handover</Text>
        <Text style={[entryStyles.reviewRowValue, { flex: 1.2 }]} numberOfLines={1}>{handoverName}</Text>
      </View>
      <View style={entryStyles.reviewRow}>
        <Text style={entryStyles.reviewRowLabel}>Other</Text>
        <Text style={[entryStyles.reviewRowValue, { flex: 1.2 }]} numberOfLines={2}>{otherText}</Text>
      </View>
    </View>

    <View style={entryStyles.reviewCard}>
      <Text style={entryStyles.reviewCardTitle}>5. Credit Sales</Text>
      {!creditSales.length ? (
        <Text style={entryStyles.emptyHint}>No credit sales.</Text>
      ) : creditSales.map((row, i) => (
        <View key={`credit-${i}`} style={entryStyles.reviewRow}>
          <Text style={entryStyles.reviewRowLabel} numberOfLines={1}>
            {row.name || "Customer"}{row.kind === "temp_credit" ? " · Temp" : " · Credit"}
          </Text>
          <Text style={entryStyles.reviewRowValue}>{money(Number(row.amount) || 0)}</Text>
        </View>
      ))}
    </View>

    <View style={entryStyles.reviewCard}>
      <Text style={entryStyles.reviewCardTitle}>6. Lube / Product Sales</Text>
      {!lubes.length ? (
        <Text style={entryStyles.emptyHint}>No product sales.</Text>
      ) : <>
        <Text style={entryStyles.emptyHint}>
          {lubes.length} line{lubes.length === 1 ? "" : "s"} · qty {quantity(lubeQty)}
        </Text>
        {lubes.slice(0, 4).map((row, i) => {
          const name = row.productName || products.find(p => p.id === row.productId)?.name || "Product";
          const amount = lubeLineAmount(row.qty, row.rate, row.gst, row.discount);
          const gst = Number(row.gst) || 0;
          return <View key={`lube-${i}`} style={entryStyles.reviewRow}>
            <View style={entryStyles.flex}>
              <Text style={entryStyles.reviewRowLabel} numberOfLines={1}>{name}</Text>
              <Text style={entryStyles.reviewRowMeta}>
                Qty {quantity(row.qty)}{gst > 0 ? ` · GST ${gst}%` : ""}
                {row.customerName?.trim() ? ` · ${row.customerName.trim()}` : ""}
                {row.vehicle?.trim() ? ` · ${row.vehicle.trim()}` : ""}
              </Text>
            </View>
            <Text style={entryStyles.reviewRowValue}>{money(amount)}</Text>
          </View>;
        })}
        {lubes.length > 4 ? <Text style={entryStyles.reviewCashMeta}>+{lubes.length - 4} more</Text> : null}
        <View style={entryStyles.reviewDivider} />
        <View style={entryStyles.reviewTotalRow}>
          <Text style={entryStyles.reviewTotalLabel}>Total</Text>
          <Text style={entryStyles.reviewTotalValue}>{money(shopAmount)}</Text>
        </View>
      </>}
    </View>

    <View style={entryStyles.finalStack}>
      <Text style={entryStyles.sectionHeadTitle}>Final Summary</Text>

      <View style={[entryStyles.finalCard, entryStyles.finalSales]}>
        <Text style={entryStyles.finalTitle}>Sales Summary</Text>
        <View style={entryStyles.finalLine}>
          <Text style={entryStyles.finalLineLabel}>Fuel sales</Text>
          <Text style={entryStyles.finalLineValue}>{money(fuelAmount)}</Text>
        </View>
        <View style={entryStyles.finalLine}>
          <Text style={entryStyles.finalLineLabel}>Lube sales</Text>
          <Text style={entryStyles.finalLineValue}>{money(shopAmount)}</Text>
        </View>
        <View style={entryStyles.finalFoot}>
          <Text style={entryStyles.finalFootLabel}>Sales</Text>
          <Text style={entryStyles.finalFootValue}>{money(salesTotal)}</Text>
        </View>
      </View>

      <View style={[entryStyles.finalCard, entryStyles.finalPay]}>
        <Text style={entryStyles.finalTitle}>Payments</Text>
        {paymentLines.map(line => (
          <View key={`final-${line.label}`} style={entryStyles.finalLine}>
            <Text style={entryStyles.finalLineLabel}>{line.label}</Text>
            <Text style={entryStyles.finalLineValue}>{money(line.value)}</Text>
          </View>
        ))}
        <View style={entryStyles.finalFoot}>
          <Text style={entryStyles.finalFootLabel}>Accounted</Text>
          <Text style={entryStyles.finalFootValue}>{money(accounted)}</Text>
        </View>
      </View>

      <View style={[
        entryStyles.finalCard,
        varianceKind === "shortage" ? entryStyles.finalShort
          : varianceKind === "excess" ? entryStyles.finalExcess
            : entryStyles.finalBalanced,
      ]}>
        <Text style={[
          entryStyles.finalTitle,
          varianceKind === "shortage" ? entryStyles.finalTitleShort
            : varianceKind === "excess" ? entryStyles.finalTitleExcess
              : null,
        ]}>
          {varianceKind === "shortage" ? "Shortage" : varianceKind === "excess" ? "Excess" : "Balanced"}
        </Text>
        <Text style={[
          entryStyles.finalHero,
          varianceKind === "excess" ? entryStyles.finalHeroExcess
            : varianceKind === "balanced" ? entryStyles.finalHeroBalanced
              : null,
        ]}>
          {money(varianceAbs)}
        </Text>
        <View style={entryStyles.finalLine}>
          <Text style={entryStyles.finalLineLabel}>Sales</Text>
          <Text style={entryStyles.finalLineValue}>{money(salesTotal)}</Text>
        </View>
        <View style={entryStyles.finalLine}>
          <Text style={entryStyles.finalLineLabel}>− Accounted</Text>
          <Text style={entryStyles.finalLineValue}>{money(accounted)}</Text>
        </View>
        <View style={entryStyles.finalFoot}>
          <Text style={[
            entryStyles.finalFootLabel,
            varianceKind === "shortage" ? entryStyles.finalTitleShort
              : varianceKind === "excess" ? entryStyles.finalTitleExcess
                : null,
          ]}>
            {varianceKind === "shortage" ? "Shortage" : varianceKind === "excess" ? "Excess" : "Difference"}
          </Text>
          <Text style={[
            entryStyles.finalFootValue,
            varianceKind === "shortage" ? entryStyles.finalTitleShort
              : varianceKind === "excess" ? entryStyles.finalTitleExcess
                : null,
          ]}>
            {money(varianceAbs)}
          </Text>
        </View>
      </View>
    </View>
  </View>;
}

const ISSUE_TYPE_OPTIONS = [
  { value: "", label: "None" },
  { value: "Nozzle Issue", label: "Nozzle Issue" },
  { value: "Meter Issue", label: "Meter Issue" },
];
const INCIDENT_STATUS_OPTIONS = [
  { value: "", label: "Open" },
  { value: "Resolved", label: "Resolved" },
];
const WEATHER_OPTIONS = [
  { value: "", label: "Select" },
  { value: "Normal", label: "Normal" },
  { value: "Rain", label: "Rain" },
];
const FOOTFALL_OPTIONS = [
  { value: "", label: "Select" },
  { value: "Normal", label: "Normal" },
  { value: "High", label: "High" },
  { value: "Low", label: "Low" },
];
const EVENT_OPTIONS = [
  { value: "", label: "None" },
  { value: "Festival", label: "Festival" },
];

function attachmentName(raw: string) {
  return raw.split("|")[0] || raw;
}

function DetailsMobile({
  entry,
  onPatch,
  pumps,
  staff,
  outletId,
  disabled,
}: {
  entry: Entry;
  onPatch: (patch: Partial<Entry>) => void;
  pumps: { id: string; label: string }[];
  staff: { id: string; name: string }[];
  outletId: string;
  disabled: boolean;
}) {
  const incident = (entry.incident ?? {}) as Record<string, string>;
  const handover = (entry.handover ?? {}) as Record<string, string>;
  const attachments = Array.isArray(entry.attachments) ? entry.attachments : [];
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const patchIncident = (patch: Record<string, string>) => onPatch({ incident: { ...incident, ...patch } });
  const patchHandover = (patch: Record<string, string>) => onPatch({ handover: { ...handover, ...patch } });

  const addFiles = async () => {
    if (disabled || !outletId || uploadBusy) return;
    setUploadBusy(true);
    setUploadError(null);
    try {
      const uploaded = await uploadFinanceFile(outletId, "shift");
      if (!uploaded) return;
      onPatch({ attachments: [...attachments, `${uploaded.name}|${uploaded.id}`].slice(0, 12) });
    } catch (failure) {
      setUploadError(messageOf(failure));
    } finally {
      setUploadBusy(false);
    }
  };

  return <View style={entryStyles.lubeSection}>
    <View style={entryStyles.payBlock}>
      <View>
        <Text style={entryStyles.sectionHeadTitle}>Shift Remarks</Text>
        <Text style={entryStyles.detailsOptional}>Optional</Text>
      </View>
      <TextInput
        accessibilityLabel="Shift remarks"
        value={entry.remarks ?? ""}
        editable={!disabled}
        multiline
        onChangeText={remarks => onPatch({ remarks })}
        placeholder="General comments for this shift…"
        placeholderTextColor={colors.muted}
        style={[entryStyles.notesInput, disabled ? entryStyles.notesInputDisabled : null]}
      />
    </View>

    <View style={entryStyles.payBlock}>
      <View>
        <Text style={entryStyles.sectionHeadTitle}>Incident / Issue Report</Text>
        <Text style={entryStyles.detailsOptional}>Optional</Text>
      </View>
      <View style={entryStyles.lubeMetrics}>
        <View style={entryStyles.lubeMetricWide}>
          <Text style={entryStyles.lubeMetricLabel}>Issue Type</Text>
          <Picker
            compact
            label="Issue Type"
            value={incident.type ?? ""}
            options={ISSUE_TYPE_OPTIONS}
            disabled={disabled}
            onChange={type => patchIncident({ type })}
          />
        </View>
        <View style={entryStyles.lubeMetricWide}>
          <Text style={entryStyles.lubeMetricLabel}>Affected Pump</Text>
          <Picker
            compact
            label="Affected Pump"
            value={incident.pumpId ?? ""}
            options={[{ value: "", label: "None" }, ...pumps.map(p => ({ value: p.id, label: p.label }))]}
            disabled={disabled}
            onChange={pumpId => patchIncident({ pumpId })}
          />
        </View>
      </View>
      <TextInput
        accessibilityLabel="Issue description"
        value={incident.description ?? ""}
        editable={!disabled}
        multiline
        onChangeText={description => patchIncident({ description })}
        placeholder="Describe the issue…"
        placeholderTextColor={colors.muted}
        style={[entryStyles.notesInput, disabled ? entryStyles.notesInputDisabled : null]}
      />
      <View style={entryStyles.lubeMetricWide}>
        <Text style={entryStyles.lubeMetricLabel}>Status</Text>
        <Picker
          compact
          label="Status"
          value={incident.status ?? ""}
          options={INCIDENT_STATUS_OPTIONS}
          disabled={disabled}
          onChange={status => patchIncident({ status })}
        />
      </View>
      <View style={entryStyles.lubeMetrics}>
        <View style={entryStyles.lubeMetricWide}>
          <Text style={entryStyles.lubeMetricLabel}>Resolved Time</Text>
          <TimeField label="Resolved time" hideLabel compact allowEmpty disabled={disabled} value={incident.resolvedTime ?? ""} onChange={resolvedTime => patchIncident({ resolvedTime })} />
        </View>
        <View style={entryStyles.lubeMetricWide}>
          <Text style={entryStyles.lubeMetricLabel}>Resolved By</Text>
          <TextInput
            accessibilityLabel="Resolved by"
            value={incident.resolvedBy ?? ""}
            editable={!disabled}
            onChangeText={resolvedBy => patchIncident({ resolvedBy })}
            placeholder="Name"
            placeholderTextColor={colors.muted}
            style={[entryStyles.lubeMetricInput, disabled ? entryStyles.lubeMetricInputDisabled : null]}
          />
        </View>
      </View>
    </View>

    <View style={entryStyles.payBlock}>
      <View>
        <Text style={entryStyles.sectionHeadTitle}>Attachments</Text>
        <Text style={entryStyles.detailsOptional}>Optional · up to 12 files</Text>
      </View>
      <ErrorNotice message={uploadError} />
      {!attachments.length ? <Text style={entryStyles.emptyHint}>No files added.</Text> : (
        <View style={entryStyles.attachGrid}>
          {attachments.map((raw, index) => (
            <View key={`${raw}-${index}`} style={entryStyles.attachChip}>
              <Icon name="file-tray-outline" size={14} color={colors.muted} />
              <Text style={entryStyles.attachChipText} numberOfLines={1}>{attachmentName(raw)}</Text>
              {!disabled ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${attachmentName(raw)}`}
                  hitSlop={8}
                  onPress={() => onPatch({ attachments: attachments.filter((_, i) => i !== index) })}
                  style={({ pressed }) => [pressed ? entryStyles.lubeAddPressed : null]}
                >
                  <Icon name="close" size={16} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add files"
        disabled={disabled || uploadBusy || !outletId || attachments.length >= 12}
        onPress={() => { void addFiles(); }}
        style={({ pressed }) => [
          entryStyles.attachAdd,
          (disabled || uploadBusy || !outletId || attachments.length >= 12) ? entryStyles.lubeAddDisabled : null,
          pressed ? entryStyles.lubeAddPressed : null,
        ]}
      >
        <Text style={entryStyles.attachAddText}>{uploadBusy ? "Uploading…" : "+ Add files"}</Text>
      </Pressable>
    </View>

    <View style={entryStyles.payBlock}>
      <View>
        <Text style={entryStyles.sectionHeadTitle}>Hand Over Information</Text>
        <Text style={entryStyles.detailsOptional}>Optional</Text>
      </View>
      <View style={entryStyles.lubeMetrics}>
        <View style={entryStyles.lubeMetricWide}>
          <Text style={entryStyles.lubeMetricLabel}>Next Shift Cashier</Text>
          <Picker
            compact
            label="Next Shift Cashier"
            value={handover.cashierId ?? ""}
            options={[{ value: "", label: "Select" }, ...staff.map(p => ({ value: p.id, label: p.name }))]}
            disabled={disabled}
            onChange={cashierId => patchHandover({ cashierId })}
          />
        </View>
        <View style={entryStyles.lubeMetricWide}>
          <Text style={entryStyles.lubeMetricLabel}>Handover Time</Text>
          <TimeField label="Handover time" hideLabel compact allowEmpty disabled={disabled} value={handover.time ?? ""} onChange={time => patchHandover({ time })} />
        </View>
      </View>
      <TextInput
        accessibilityLabel="Handover notes"
        value={handover.notes ?? ""}
        editable={!disabled}
        multiline
        onChangeText={notes => patchHandover({ notes })}
        placeholder="Handover notes…"
        placeholderTextColor={colors.muted}
        style={[entryStyles.notesInput, disabled ? entryStyles.notesInputDisabled : null]}
      />
    </View>

    <View style={entryStyles.payBlock}>
      <View>
        <Text style={entryStyles.sectionHeadTitle}>Other Details</Text>
        <Text style={entryStyles.detailsOptional}>Optional</Text>
      </View>
      <View style={entryStyles.lubeMetrics}>
        <View style={entryStyles.lubeMetricWide}>
          <Text style={entryStyles.lubeMetricLabel}>Weather Condition</Text>
          <Picker
            compact
            label="Weather Condition"
            value={entry.weather ?? ""}
            options={WEATHER_OPTIONS}
            disabled={disabled}
            onChange={weather => onPatch({ weather })}
          />
        </View>
        <View style={entryStyles.lubeMetricWide}>
          <Text style={entryStyles.lubeMetricLabel}>Footfall</Text>
          <Picker
            compact
            label="Footfall"
            value={entry.footfall ?? ""}
            options={FOOTFALL_OPTIONS}
            disabled={disabled}
            onChange={footfall => onPatch({ footfall })}
          />
        </View>
      </View>
      <View style={entryStyles.lubeMetrics}>
        <View style={entryStyles.lubeMetricWide}>
          <Text style={entryStyles.lubeMetricLabel}>Special Events</Text>
          <Picker
            compact
            label="Special Events"
            value={entry.events ?? ""}
            options={EVENT_OPTIONS}
            disabled={disabled}
            onChange={events => onPatch({ events })}
          />
        </View>
        <View style={entryStyles.lubeMetricWide}>
          <Text style={entryStyles.lubeMetricLabel}>Other Notes</Text>
          <TextInput
            accessibilityLabel="Other notes"
            value={entry.otherNotes ?? ""}
            editable={!disabled}
            onChangeText={otherNotes => onPatch({ otherNotes })}
            placeholder="Enter any other details…"
            placeholderTextColor={colors.muted}
            style={[entryStyles.lubeMetricInput, disabled ? entryStyles.lubeMetricInputDisabled : null]}
          />
        </View>
      </View>
    </View>
  </View>;
}

function ExpensesMobile({
  expenses,
  onExpenses,
  adjustments,
  onAdjustments,
  categoryOptions,
  modeOptions,
  defaultCategory,
  disabled,
  adjustDisabled,
  scrollTick,
  seal,
  onCommit,
}: {
  expenses: Expense[];
  onExpenses: (next: Expense[]) => void;
  adjustments: Adjustment[];
  onAdjustments: (next: Adjustment[]) => void;
  categoryOptions: { label: string; value: string; icon?: IconName; iconColor?: string }[];
  modeOptions: { label: string; value: string }[];
  defaultCategory: string;
  disabled: boolean;
  adjustDisabled: boolean;
  scrollTick: number;
  seal: number;
  onCommit?: (collapse: () => void) => void;
}) {
  const [editing, setEditing] = useState<boolean[]>(() => expenses.map(() => false));
  const [adjustEditing, setAdjustEditing] = useState<boolean[]>(() => adjustments.map(() => false));
  const [setExpenseHeader, showExpenseAdd] = useHeaderScrolledAway(expenses.length > 0, scrollTick);
  const [setAdjustHeader, showAdjustAdd] = useHeaderScrolledAway(adjustments.length > 0, scrollTick);
  const categoryOpts = (category: string) => {
    const withIcons = categoryOptions.map(o => {
      const visual = expenseCategoryVisual(o.value);
      return { ...o, icon: visual.icon, iconColor: visual.fg };
    });
    if (categoryOptions.some(o => o.value === category) || !category) return withIcons;
    const visual = expenseCategoryVisual(category);
    return [{ label: category, value: category, icon: visual.icon, iconColor: visual.fg }, ...withIcons];
  };

  const [seenSeal, setSeenSeal] = useState(seal);
  const [seenExpenseLength, setSeenExpenseLength] = useState(expenses.length);
  const [seenAdjustLength, setSeenAdjustLength] = useState(adjustments.length);
  if (seal !== seenSeal) {
    setSeenSeal(seal);
    setSeenExpenseLength(expenses.length);
    setSeenAdjustLength(adjustments.length);
    setEditing(expenses.map(() => false));
    setAdjustEditing(adjustments.map(() => false));
  } else {
    if (expenses.length !== seenExpenseLength) {
      setSeenExpenseLength(expenses.length);
      setEditing(current => {
        if (current.length === expenses.length) return current;
        if (expenses.length > current.length) return [...current, ...Array.from({ length: expenses.length - current.length }, () => true)];
        return current.slice(0, expenses.length);
      });
    }
    if (adjustments.length !== seenAdjustLength) {
      setSeenAdjustLength(adjustments.length);
      setAdjustEditing(current => {
        if (current.length === adjustments.length) return current;
        if (adjustments.length > current.length) return [...current, ...Array.from({ length: adjustments.length - current.length }, () => true)];
        return current.slice(0, adjustments.length);
      });
    }
  }

  const addExpense = () => {
    if (disabled) return;
    onExpenses([...expenses, { category: defaultCategory, amount: 0, mode: "cash", note: "" }]);
    setEditing(current => [...current, true]);
  };

  const addAdjustment = () => {
    if (adjustDisabled) return;
    onAdjustments([...adjustments, { type: "out", amount: 0, note: "" }]);
    setAdjustEditing(current => [...current, true]);
  };

  const adjustTypeLabel = (type: string) => (
    type === "in" ? "Cash received" : type === "out" ? "Cash given to staff" : "Adjustment"
  );

  return <View style={entryStyles.lubeSection}>
    <View style={entryStyles.payBlock}>
      <View ref={setExpenseHeader} collapsable={false} style={entryStyles.lubeHead}>
        <Text style={entryStyles.sectionHeadTitle}>Shift Expenses</Text>
        <AddChip label="Add" disabled={disabled} onPress={addExpense} />
      </View>
      {!expenses.length ? <Text style={entryStyles.emptyHint}>No expenses on this shift.</Text> : null}
      {expenses.map((row, i) => {
        const isEditing = editing[i] === true;
        const modeLabel = modeOptions.find(m => m.value === row.mode)?.label ?? row.mode;
        if (!isEditing) {
          const visual = expenseCategoryVisual(row.category);
          return <Pressable
            key={`expense-${i}`}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${row.category || "expense"}`}
            disabled={disabled}
            onPress={() => setEditing(current => current.map((open, n) => n === i ? true : open))}
            style={({ pressed }) => [entryStyles.doneCard, pressed ? entryStyles.lubeAddPressed : null]}
          >
            <View style={entryStyles.doneCardTop}>
              <View style={[entryStyles.doneCardMark, { backgroundColor: visual.bg }]}>
                <Icon name={visual.icon} size={16} color={visual.fg} />
              </View>
              <View style={entryStyles.flex}>
                <Text style={entryStyles.doneCardTitle} numberOfLines={1}>{row.category || "Expense"}</Text>
                <View style={entryStyles.doneCardChips}>
                  <View style={entryStyles.doneChip}>
                    <Text style={entryStyles.doneChipText}>{modeLabel}</Text>
                  </View>
                </View>
              </View>
              <Text style={[entryStyles.doneCardAmount, { color: visual.fg }]}>
                {money(Number.isFinite(row.amount) ? row.amount : 0)}
              </Text>
            </View>
            {row.note ? <Text style={entryStyles.doneCardNote} numberOfLines={2}>{row.note}</Text> : null}
          </Pressable>;
        }
        return <View key={`expense-edit-${i}`} style={entryStyles.lubeCard}>
          <Picker
            compact
            label="Category"
            value={row.category}
            options={categoryOpts(row.category)}
            disabled={disabled}
            onChange={category => onExpenses(expenses.map((r, n) => n === i ? { ...r, category } : r))}
          />
          <View style={entryStyles.lubeMetrics}>
            <View style={entryStyles.lubeMetricWide}>
              <Text style={entryStyles.lubeMetricLabel}>Amount (₹)</Text>
              <TextInput
                accessibilityLabel="Amount"
                value={Number.isFinite(row.amount) ? String(row.amount) : ""}
                editable={!disabled}
                keyboardType="decimal-pad"
                onChangeText={v => onExpenses(expenses.map((r, n) => n === i ? { ...r, amount: v.trim() ? Number(v) : NaN } : r))}
                style={[entryStyles.lubeMetricInput, disabled ? entryStyles.lubeMetricInputDisabled : null]}
              />
            </View>
            <View style={entryStyles.lubeMetricWide}>
              <Picker
                compact
                label="Payment Source"
                value={row.mode}
                options={modeOptions}
                disabled={disabled}
                onChange={mode => onExpenses(expenses.map((r, n) => n === i ? { ...r, mode } : r))}
              />
            </View>
          </View>
          <View style={entryStyles.lubeMetricWide}>
            <Text style={entryStyles.lubeMetricLabel}>Remarks</Text>
            <TextInput
              accessibilityLabel="Remarks"
              value={row.note ?? ""}
              editable={!disabled}
              onChangeText={note => onExpenses(expenses.map((r, n) => n === i ? { ...r, note } : r))}
              placeholder="Remarks"
              placeholderTextColor={colors.muted}
              style={[entryStyles.lubeMetricInput, disabled ? entryStyles.lubeMetricInputDisabled : null]}
            />
          </View>
          {!disabled ? <View style={entryStyles.doneRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete"
              onPress={() => {
                onExpenses(expenses.filter((_, n) => n !== i));
                setEditing(current => current.filter((_, n) => n !== i));
              }}
              style={({ pressed }) => [entryStyles.deleteBtn, pressed ? entryStyles.lubeAddPressed : null]}
            >
              <Icon name="trash" size={18} color={colors.danger} />
              <Text style={entryStyles.deleteBtnText}>Delete</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Done"
              onPress={() => {
                const collapse = () => setEditing(current => current.map((open, n) => n === i ? false : open));
                if (onCommit) onCommit(collapse);
                else collapse();
              }}
              style={({ pressed }) => [entryStyles.doneBtn, pressed ? entryStyles.lubeAddPressed : null]}
            >
              <Icon name="checkmark-circle" size={18} color="#FFFFFF" />
              <Text style={entryStyles.doneBtnText}>Done</Text>
            </Pressable>
          </View> : null}
        </View>;
      })}
      <AddBelow visible={showExpenseAdd} label="Add expense" disabled={disabled} onPress={addExpense} />
    </View>

    <View style={entryStyles.payBlock}>
      <View ref={setAdjustHeader} collapsable={false} style={entryStyles.lubeHead}>
        <Text style={entryStyles.sectionHeadTitle}>Cash Adjustment</Text>
        <AddChip label="Add" disabled={adjustDisabled} onPress={addAdjustment} />
      </View>
      {!adjustments.length ? <Text style={entryStyles.emptyHint}>No cash adjustments on this shift.</Text> : null}
      {adjustments.map((row, i) => {
        const isEditing = adjustEditing[i] === true;
        const typeLabel = adjustTypeLabel(row.type);
        if (!isEditing) {
          return <Pressable
            key={`adjust-${i}`}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${typeLabel}`}
            disabled={adjustDisabled}
            onPress={() => setAdjustEditing(current => current.map((open, n) => n === i ? true : open))}
            style={({ pressed }) => [
              entryStyles.doneCard,
              row.type === "in" ? entryStyles.doneCardIn : entryStyles.doneCardOut,
              pressed ? entryStyles.lubeAddPressed : null,
            ]}
          >
            <View style={entryStyles.doneCardTop}>
              <View style={[
                entryStyles.doneCardMark,
                row.type === "in" ? entryStyles.doneCardMarkIn : entryStyles.doneCardMarkOut,
              ]}>
                <Icon
                  name={row.type === "in" ? "arrow-down" : "arrow-up"}
                  size={16}
                  color={row.type === "in" ? "#065f46" : "#92400e"}
                />
              </View>
              <View style={entryStyles.flex}>
                <Text style={entryStyles.doneCardTitle} numberOfLines={1}>{typeLabel}</Text>
                <View style={entryStyles.doneCardChips}>
                  <View style={[
                    entryStyles.doneChip,
                    row.type === "in" ? entryStyles.doneChipIn : entryStyles.doneChipOut,
                  ]}>
                    <Text style={[
                      entryStyles.doneChipText,
                      row.type === "in" ? entryStyles.doneChipTextIn : entryStyles.doneChipTextOut,
                    ]}>
                      {row.type === "in" ? "Cash in" : "Cash out"}
                    </Text>
                  </View>
                </View>
              </View>
              <Text style={[
                entryStyles.doneCardAmount,
                row.type === "in" ? entryStyles.doneCardAmountIn : entryStyles.doneCardAmountOut,
              ]}>
                {row.type === "in" ? "+" : "−"}{money(Number.isFinite(row.amount) ? row.amount : 0)}
              </Text>
            </View>
            {row.note ? <Text style={entryStyles.doneCardNote} numberOfLines={2}>{row.note}</Text> : null}
          </Pressable>;
        }
        return <View key={`adjust-edit-${i}`} style={entryStyles.lubeCard}>
          <Picker
            compact
            label="Adjustment Type"
            value={row.type}
            options={[
              { value: "out", label: "Cash given to staff" },
              { value: "in", label: "Cash received" },
            ]}
            disabled={adjustDisabled}
            onChange={type => onAdjustments(adjustments.map((r, n) => n === i ? { ...r, type } : r))}
          />
          <View style={entryStyles.lubeMetricWide}>
            <Text style={entryStyles.lubeMetricLabel}>Amount (₹)</Text>
            <TextInput
              accessibilityLabel="Adjustment amount"
              value={Number.isFinite(row.amount) ? String(row.amount) : ""}
              editable={!adjustDisabled}
              keyboardType="decimal-pad"
              onChangeText={v => onAdjustments(adjustments.map((r, n) => n === i ? { ...r, amount: v.trim() ? Number(v) : NaN } : r))}
              style={[entryStyles.lubeMetricInput, adjustDisabled ? entryStyles.lubeMetricInputDisabled : null]}
            />
          </View>
          <View style={entryStyles.lubeMetricWide}>
            <Text style={entryStyles.lubeMetricLabel}>Remarks</Text>
            <TextInput
              accessibilityLabel="Adjustment remarks"
              value={row.note}
              editable={!adjustDisabled}
              onChangeText={note => onAdjustments(adjustments.map((r, n) => n === i ? { ...r, note } : r))}
              placeholder="e.g. cash given to staff"
              placeholderTextColor={colors.muted}
              style={[entryStyles.lubeMetricInput, adjustDisabled ? entryStyles.lubeMetricInputDisabled : null]}
            />
          </View>
          {!adjustDisabled ? <View style={entryStyles.doneRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete"
              onPress={() => {
                onAdjustments(adjustments.filter((_, n) => n !== i));
                setAdjustEditing(current => current.filter((_, n) => n !== i));
              }}
              style={({ pressed }) => [entryStyles.deleteBtn, pressed ? entryStyles.lubeAddPressed : null]}
            >
              <Icon name="trash" size={18} color={colors.danger} />
              <Text style={entryStyles.deleteBtnText}>Delete</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Done"
              onPress={() => {
                const collapse = () => setAdjustEditing(current => current.map((open, n) => n === i ? false : open));
                if (onCommit) onCommit(collapse);
                else collapse();
              }}
              style={({ pressed }) => [entryStyles.doneBtn, pressed ? entryStyles.lubeAddPressed : null]}
            >
              <Icon name="checkmark-circle" size={18} color="#FFFFFF" />
              <Text style={entryStyles.doneBtnText}>Done</Text>
            </Pressable>
          </View> : null}
        </View>;
      })}
      <AddBelow visible={showAdjustAdd} label="Add cash adjustment" disabled={adjustDisabled} onPress={addAdjustment} />
    </View>
  </View>;
}

/** Breakdown tabs only — credit / temp credit come from the Credit Sales step. */
const BREAKDOWN_ORDER = ["upi", "card", "fleet", "other"] as const;

function modeShortLabel(label: string) {
  return label.replace(/ Received$/i, "").replace(/ Sales$/i, "").trim();
}

function roundPay(n: number) {
  return Math.round(n * 100) / 100;
}

function syncPaymentTotals(list: Payment[], base: Record<string, number>, creditSales: Credit[]) {
  const next = { ...base };
  next.credit = roundPay(creditSales.filter(r => r.kind === "credit").reduce((sum, r) => sum + (Number(r.amount) || 0), 0));
  next.temp_credit = roundPay(creditSales.filter(r => r.kind === "temp_credit").reduce((sum, r) => sum + (Number(r.amount) || 0), 0));
  const codes = new Set<string>([...BREAKDOWN_ORDER, ...list.map(p => p.mode)]);
  for (const code of codes) {
    if (code === "cash" || code === "credit" || code === "temp_credit") continue;
    next[code] = roundPay(list.filter(p => p.mode === code).reduce((sum, p) => sum + (Number(p.amount) || 0), 0));
  }
  return next;
}

function PaymentsMobile({
  totals,
  payments,
  activeOptions,
  creditSales,
  disabled,
  paymentNotes,
  onPaymentNotes,
  onTotals,
  onPayments,
  cashReceipts,
  receiptId,
  counts,
  setReceiptId,
  setCounts,
  onReceiveCash,
  onDeleteCashReceipt,
  writeBusy,
  dirty,
  canCashReceive,
  scrollTick,
  seal,
  onCommit,
}: {
  totals: Record<string, number>;
  payments: Payment[];
  activeOptions: { value: string; label: string }[];
  creditSales: Credit[];
  disabled: boolean;
  paymentNotes: string;
  onPaymentNotes: (v: string) => void;
  onTotals: (next: Record<string, number>) => void;
  onPayments: (next: Payment[]) => void;
  cashReceipts: Bundle["cashReceipts"];
  receiptId: string | null;
  counts: Record<string, string>;
  setReceiptId: (id: string | null) => void;
  setCounts: (c: Record<string, string>) => void;
  onReceiveCash: () => void;
  onDeleteCashReceipt: (id: string) => void;
  writeBusy: boolean;
  dirty: boolean;
  canCashReceive: boolean;
  scrollTick: number;
  seal: number;
  onCommit?: (collapse: () => void) => void;
}) {
  const breakdownModes = BREAKDOWN_ORDER
    .map(code => activeOptions.find(m => m.value === code) ?? (code === "other" ? null : { value: code, label: modeShortLabel(PAY_SUMMARY.find(p => p.code === code)?.label ?? code) }))
    .filter((m): m is { value: string; label: string } => m != null);
  const uniqueBreakdown = breakdownModes.filter((m, i, arr) => arr.findIndex(x => x.value === m.value) === i);
  const [tab, setTab] = useState(uniqueBreakdown[0]?.value ?? "upi");
  const [draftBatch, setDraftBatch] = useState("");
  const [draftAmount, setDraftAmount] = useState("");
  const [editing, setEditing] = useState<boolean[]>(() => payments.map(() => false));
  const cashReceivedTotal = roundPay(cashReceipts.reduce((sum, r) => sum + (Number(r.amount) || 0), 0));
  const synced = syncPaymentTotals(payments, totals, creditSales);
  const displayTotals: Record<string, number> = {
    ...totals,
    ...synced,
    cash: Number(totals.cash) || 0,
    credit: synced.credit ?? totals.credit ?? 0,
    temp_credit: synced.temp_credit ?? totals.temp_credit ?? 0,
  };
  if (cashReceivedTotal > 0 && !(Number(displayTotals.cash) > 0)) {
    displayTotals.cash = cashReceivedTotal;
  }
  const received = roundPay(PAY_SUMMARY.reduce((sum, item) => sum + (Number(displayTotals[item.code]) || 0), 0));
  const tabRows = payments.flatMap((p, i) => p.mode === tab ? [{ p, i }] : []);
  const tabTotal = roundPay(tabRows.reduce((sum, { p }) => sum + (Number(p.amount) || 0), 0));
  const [setBreakdownHeader, showBreakdownAdd] = useHeaderScrolledAway(tabRows.length > 0, scrollTick);
  const [setReceiptHeader, showReceiptAdd] = useHeaderScrolledAway(cashReceipts.length > 0, scrollTick);

  const [seenSeal, setSeenSeal] = useState(seal);
  const [seenLength, setSeenLength] = useState(payments.length);
  if (seal !== seenSeal) {
    setSeenSeal(seal);
    setSeenLength(payments.length);
    setEditing(payments.map(() => false));
  } else if (payments.length !== seenLength) {
    setSeenLength(payments.length);
    setEditing(current => {
      if (current.length === payments.length) return current;
      if (payments.length > current.length) return [...current, ...Array.from({ length: payments.length - current.length }, () => true)];
      return current.slice(0, payments.length);
    });
  }

  const breakdownKeys = uniqueBreakdown.map(m => m.value).join(",");
  const breakdownOptions = breakdownKeys ? breakdownKeys.split(",") : [];
  if (breakdownOptions.length && !breakdownOptions.includes(tab)) setTab(breakdownOptions[0]!);

  function applyPayments(next: Payment[]) {
    onPayments(next);
    const synced = syncPaymentTotals(next, totals, creditSales);
    synced.cash = totals.cash ?? 0;
    onTotals(synced);
  }

  function addBreakdown() {
    const amount = Number(draftAmount);
    if (!(amount > 0)) {
      Alert.alert("Amount required", "Enter an amount greater than zero.");
      return;
    }
    applyPayments([...payments, { mode: tab, reference: draftBatch.trim() || undefined, amount }]);
    setDraftBatch("");
    setDraftAmount("");
  }

  function openCashReceived() {
    if (dirty) {
      Alert.alert("Save first", "Save the entry before adding a cash receipt.");
      return;
    }
    const seed: Record<string, string> = {};
    for (const item of DENOMINATIONS) seed[item.id] = "";
    setCounts(seed);
    setReceiptId(uuid());
  }

  return <View style={entryStyles.lubeSection}>
    <View style={entryStyles.payBlock}>
      <Text style={entryStyles.sectionHeadTitle}>Payment Summary</Text>
      <KpiGrid>
        {PAY_SUMMARY.map(item => (
          <KpiCard
            key={item.code}
            label={`${item.label} (₹)`}
            value={money(displayTotals[item.code] ?? 0)}
            icon={item.icon}
            wash={item.wash}
            span="half"
          />
        ))}
      </KpiGrid>
      <View style={entryStyles.totalBar}>
        <Text style={entryStyles.totalBarLabel}>Total Received</Text>
        <Text style={entryStyles.totalBarValue}>{money(received)}</Text>
      </View>
    </View>

    <View style={entryStyles.payBlock}>
      <View ref={setReceiptHeader} collapsable={false} style={entryStyles.lubeHead}>
        <View style={entryStyles.flex}>
          <Text style={entryStyles.sectionHeadTitle}>1. Cash received logs</Text>
        </View>
        <AddChip
          label="Add"
          disabled={!canCashReceive || writeBusy || !!receiptId}
          onPress={openCashReceived}
        />
      </View>
      {!cashReceipts.length && !receiptId ? <Text style={entryStyles.emptyHint}>No cash received logged for this shift.</Text> : null}
      {cashReceipts.map(r => {
        const lines = DENOMINATIONS.flatMap(d => {
          let qty = Number(r.counts?.[d.id] ?? 0) || 0;
          // Legacy lump `coins` total when per-coin keys are missing.
          if (!qty && d.kind === "coin" && d.value === 1 && Number(r.counts?.coins) > 0) {
            const hasCoinKeys = DENOMINATION_COINS.some(c => Number(r.counts?.[c.id]) > 0);
            if (!hasCoinKeys) qty = Math.floor(Number(r.counts?.coins) || 0);
          }
          if (!(qty > 0)) return [];
          return [{ d, qty, line: qty * d.value }];
        });
        const noteLines = lines.filter(l => l.d.kind === "note");
        const coinLines = lines.filter(l => l.d.kind === "coin");
        const receiptWhen = `${dateLabel(r.at)} · ${new Date(r.at).toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit",
        })}`;
        return <View key={r.id} style={entryStyles.receiptCard}>
          <View style={entryStyles.receiptHead}>
            <View style={entryStyles.flex}>
              <Text style={entryStyles.receiptTotal}>{money(r.amount)}</Text>
              <View style={entryStyles.receiptTimeChip}>
                <Icon name="time" size={12} color={colors.secondary} />
                <Text style={entryStyles.receiptTimeText}>{receiptWhen}</Text>
              </View>
              {/* <Text style={entryStyles.receiptMeta}>{r.userName}</Text> */}
            </View>
            {canCashReceive ? <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete cash receipt"
              disabled={writeBusy || dirty}
              hitSlop={8}
              onPress={() => Alert.alert(
                "Delete cash receipt?",
                `Remove ${money(r.amount)} logged by ${r.userName}?`,
                [
                  { text: "Cancel", style: "cancel" },
                  { text: "Delete", style: "destructive", onPress: () => onDeleteCashReceipt(r.id) },
                ],
              )}
              style={({ pressed }) => [
                entryStyles.receiptTrash,
                pressed ? entryStyles.lubeAddPressed : null,
                (writeBusy || dirty) ? entryStyles.lubeAddDisabled : null,
              ]}
            >
              <Icon name="trash" size={18} color={colors.danger} />
            </Pressable> : null}
          </View>
          {noteLines.length ? <View style={entryStyles.receiptGroup}>
            <Text style={entryStyles.receiptGroupLabel}>Notes</Text>
            <View style={entryStyles.receiptDenoms}>
              {noteLines.map(({ d, qty, line }) => (
                <View key={d.id} style={entryStyles.receiptDenom}>
                  <DenominationMark item={d} size="sm" showLabel={false} />
                  <View style={entryStyles.receiptDenomCopy}>
                    <Text style={entryStyles.receiptDenomQty}>×{qty}</Text>
                    <Text style={entryStyles.receiptDenomLine}>{money(line)}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View> : null}
          {coinLines.length ? <View style={entryStyles.receiptGroup}>
            <Text style={entryStyles.receiptGroupLabel}>Coins</Text>
            <View style={entryStyles.receiptDenoms}>
              {coinLines.map(({ d, qty, line }) => (
                <View key={d.id} style={entryStyles.receiptDenom}>
                  <DenominationMark item={d} size="sm" showLabel={false} />
                  <View style={entryStyles.receiptDenomCopy}>
                    <Text style={entryStyles.receiptDenomQty}>×{qty}</Text>
                    <Text style={entryStyles.receiptDenomLine}>{money(line)}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View> : null}
          {!lines.length ? <Text style={entryStyles.summaryHint}>No denomination breakdown saved.</Text> : null}
        </View>;
      })}
      <AddBelow
        visible={showReceiptAdd && !receiptId}
        label="Add cash received"
        disabled={!canCashReceive || writeBusy}
        onPress={openCashReceived}
      />
      {dirty && canCashReceive ? <Text style={entryStyles.emptyHint}>Save the entry before adding or deleting a cash receipt.</Text> : null}
    </View>

    <View style={entryStyles.payBlock}>
      <View ref={setBreakdownHeader} collapsable={false} style={entryStyles.lubeHead}>
        <View style={entryStyles.flex}>
          <Text style={entryStyles.sectionHeadTitle}>2. Payment Breakdown</Text>
        </View>
      </View>
      {!uniqueBreakdown.length ? <Text style={entryStyles.emptyHint}>No non-cash payment modes on this outlet.</Text> : <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={entryStyles.payChips}>
          {uniqueBreakdown.map(mode => {
            const on = mode.value === tab;
            return <Pressable
              key={mode.value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setTab(mode.value)}
              style={[entryStyles.payChip, on ? entryStyles.payChipOn : null]}
            >
              <Text style={[entryStyles.payChipText, on ? entryStyles.payChipTextOn : null]}>{modeShortLabel(mode.label)}</Text>
            </Pressable>;
          })}
        </ScrollView>

        <View style={entryStyles.breakdownDraft}>
          <View style={entryStyles.breakdownBatch}>
            <Text style={entryStyles.lubeMetricLabel}>Batch ID</Text>
            <TextInput
              accessibilityLabel="Batch ID"
              value={draftBatch}
              editable={!disabled}
              onChangeText={setDraftBatch}
              placeholder="Batch / reference"
              placeholderTextColor={colors.muted}
              style={[entryStyles.lubeMetricInput, disabled ? entryStyles.lubeMetricInputDisabled : null]}
            />
          </View>
          <View style={entryStyles.breakdownAmount}>
            <Text style={entryStyles.lubeMetricLabel}>Amount (₹)</Text>
            <TextInput
              accessibilityLabel="Amount"
              value={draftAmount}
              editable={!disabled}
              keyboardType="decimal-pad"
              onChangeText={setDraftAmount}
              placeholder="0"
              placeholderTextColor={colors.muted}
              style={[entryStyles.lubeMetricInput, disabled ? entryStyles.lubeMetricInputDisabled : null]}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add payment"
            disabled={disabled}
            onPress={addBreakdown}
            style={({ pressed }) => [entryStyles.breakdownAdd, disabled ? entryStyles.lubeAddDisabled : null, pressed ? entryStyles.lubeAddPressed : null]}
          >
            <Text style={entryStyles.breakdownAddText}>Add</Text>
          </Pressable>
        </View>

        {!tabRows.length ? <Text style={entryStyles.emptyHint}>No {modeShortLabel(uniqueBreakdown.find(m => m.value === tab)?.label ?? tab)} lines yet.</Text> : null}
        {tabRows.map(({ p, i }) => {
          const isEditing = editing[i] === true;
          const label = p.reference?.trim() || "Payment";
          if (!isEditing) {
            return <Pressable
              key={`${i}-${p.mode}`}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${label}`}
              disabled={disabled}
              onPress={() => setEditing(current => current.map((open, n) => n === i ? true : open))}
              style={({ pressed }) => [entryStyles.summaryCard, pressed ? entryStyles.lubeAddPressed : null]}
            >
              <View style={entryStyles.summaryTop}>
                <View style={entryStyles.flex}>
                  <Text style={entryStyles.summaryTitle} numberOfLines={1}>{label}</Text>
                  <Text style={entryStyles.summaryMeta} numberOfLines={1}>
                    {modeShortLabel(activeOptions.find(m => m.value === p.mode)?.label ?? p.mode)}
                    {p.customer ? ` · ${p.customer}` : ""}
                  </Text>
                </View>
                <Text style={entryStyles.summaryAmount}>{money(Number.isFinite(p.amount) ? p.amount : 0)}</Text>
              </View>
              {!disabled ? <Text style={entryStyles.summaryHint}>Tap to edit</Text> : null}
            </Pressable>;
          }
          return <View key={`${i}-${p.mode}-edit`} style={entryStyles.lubeCard}>
            <View style={entryStyles.lubeMetrics}>
              <View style={entryStyles.lubeMetricWide}>
                <Text style={entryStyles.lubeMetricLabel}>Batch ID</Text>
                <TextInput
                  accessibilityLabel="Batch ID"
                  value={p.reference ?? ""}
                  editable={!disabled}
                  onChangeText={reference => applyPayments(payments.map((r, n) => n === i ? { ...r, reference } : r))}
                  style={[entryStyles.lubeMetricInput, disabled ? entryStyles.lubeMetricInputDisabled : null]}
                  placeholder="Batch / reference"
                  placeholderTextColor={colors.muted}
                />
              </View>
              <View style={entryStyles.lubeMetricWide}>
                <Text style={entryStyles.lubeMetricLabel}>Amount (₹)</Text>
                <TextInput
                  accessibilityLabel="Amount"
                  value={Number.isFinite(p.amount) ? String(p.amount) : ""}
                  editable={!disabled}
                  keyboardType="decimal-pad"
                  onChangeText={v => applyPayments(payments.map((r, n) => n === i ? { ...r, amount: v.trim() ? Number(v) : NaN } : r))}
                  style={[entryStyles.lubeMetricInput, disabled ? entryStyles.lubeMetricInputDisabled : null]}
                />
              </View>
            </View>
            {!disabled ? <View style={entryStyles.doneRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Delete"
                onPress={() => {
                  applyPayments(payments.filter((_, n) => n !== i));
                  setEditing(current => current.filter((_, n) => n !== i));
                }}
                style={({ pressed }) => [entryStyles.deleteBtn, pressed ? entryStyles.lubeAddPressed : null]}
              >
                <Icon name="trash" size={18} color={colors.danger} />
                <Text style={entryStyles.deleteBtnText}>Delete</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Done"
                onPress={() => {
                  const collapse = () => setEditing(current => current.map((open, n) => n === i ? false : open));
                  if (onCommit) onCommit(collapse);
                  else collapse();
                }}
                style={({ pressed }) => [entryStyles.doneBtn, pressed ? entryStyles.lubeAddPressed : null]}
              >
                <Icon name="checkmark-circle" size={18} color="#FFFFFF" />
                <Text style={entryStyles.doneBtnText}>Done</Text>
              </Pressable>
            </View> : null}
          </View>;
        })}
        <AddBelow visible={showBreakdownAdd} label="Add" disabled={disabled} onPress={addBreakdown} />
        <Stat label={`Total ${modeShortLabel(uniqueBreakdown.find(m => m.value === tab)?.label ?? tab)}`} value={money(tabTotal)} />
      </>}
    </View>

    <View style={entryStyles.payBlock}>
      <Text style={entryStyles.sectionHeadTitle}>3. Payment Notes (Optional)</Text>
      <TextInput
        accessibilityLabel="Payment notes"
        value={paymentNotes}
        editable={!disabled}
        multiline
        onChangeText={onPaymentNotes}
        placeholder="Enter any payment related notes for this shift…"
        placeholderTextColor={colors.muted}
        style={[entryStyles.notesInput, disabled ? entryStyles.notesInputDisabled : null]}
      />
    </View>

    <CashCountModal
      visible={!!receiptId}
      title="Add cash received"
      submitLabel="Add cash received"
      qty={counts}
      setQty={setCounts}
      locked={writeBusy || disabled}
      busy={writeBusy}
      onClose={() => { setReceiptId(null); setCounts({}); }}
      onApply={amount => {
        if (!(amount > 0)) {
          Alert.alert("Amount required", "Enter cash received greater than zero.");
          return;
        }
        onReceiveCash();
      }}
    />
  </View>;
}

function CashCountModal({
  visible,
  title,
  submitLabel,
  qty,
  setQty,
  locked,
  busy,
  onClose,
  onApply,
}: {
  visible: boolean;
  title: string;
  submitLabel: string;
  qty: Record<string, string>;
  setQty: (next: Record<string, string>) => void;
  locked: boolean;
  busy: boolean;
  onClose: () => void;
  onApply: (amount: number) => void;
}) {
  const total = drawerCashFromCounts(qty);
  return <SheetModal visible={visible} onClose={onClose} closeLabel="Dismiss">
      <View style={entryStyles.cashSheet}>
        <View style={entryStyles.helpHead}>
          <Text style={entryStyles.helpTitle}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={onClose}>
            <Icon name="close" size={22} color={colors.ink} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={entryStyles.cashSheetBody} keyboardShouldPersistTaps="handled">
          {DENOMINATIONS.map(item => {
            const count = Number(qty[item.id] || 0) || 0;
            const line = count * item.value;
            return <View key={item.id} style={entryStyles.cashDenomRow}>
              <View style={entryStyles.cashDenomMark}>
                <DenominationMark item={item} size="sm" />
              </View>
              <TextInput
                accessibilityLabel={`${item.label} quantity`}
                value={qty[item.id] ?? ""}
                editable={!locked}
                keyboardType="number-pad"
                onChangeText={value => setQty({ ...qty, [item.id]: value })}
                style={[entryStyles.cashQtyInput, locked ? entryStyles.lubeMetricInputDisabled : null]}
                placeholder="0"
                placeholderTextColor={colors.muted}
              />
              <Text style={entryStyles.cashLineAmount}>{money(line)}</Text>
            </View>;
          })}
        </ScrollView>
        <View style={entryStyles.cashSheetFoot}>
          <Stat label="Total" value={money(total)} />
          <Row>
            <Button title="Cancel" variant="secondary" disabled={busy} onPress={onClose} />
            <Button title={submitLabel} busy={busy} disabled={locked} onPress={() => onApply(total)} />
          </Row>
        </View>
      </View>
  </SheetModal>;
}
