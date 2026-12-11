import React, { useEffect, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, View } from "react-native";
import { useResource, useWrite } from "../../core/query";
import type { Party, Shift } from "../../core/types";
import { dateLabel, money, numberInput, required, validDate } from "../../core/format";
import { messageOf } from "../../core/api";
import { BankingActions } from "./banking-sections";
import { Button, colors, DeskCard, DeskRow, DeskSearch, Empty, ErrorNotice, FilterChips, FilterDate, InfoRows, KpiCard, KpiGrid, Label, QuickActions, Screen, Stamp, type StampTone } from "../../ui";
import { Icon } from "../../ui/icon";
import { Text } from "../../ui/typography";
import { surface } from "../../ui/theme";
import { useExpenseCategories } from "../../core/expense-categories";
import { businessDayKey, cutoffOf } from "../operations/daily-model";
import { type Draft, type FinanceDoc, DeleteAction, Form, ResourceStatus, amountField, dateField, modeField,
  newDocument, noteField, options, ready, sum, useDocs, useFinance, useLocalBack, yesNo } from "./shared";
import { AttachmentLink } from "./attachments";

type ExpenseTab = "overview" | "approvals";
type ExpenseView = "expenses" | "reimbursements" | "recurring";
type ExpenseWithStaff = FinanceDoc & { staffId?: string };

function expenseStatusTone(status: string): StampTone {
  const value = status.trim().toLowerCase();
  if (["approved", "paid", "completed"].includes(value)) return "ok";
  if (["pending", "open"].includes(value)) return "warn";
  if (["rejected", "cancelled"].includes(value)) return "bad";
  return "ink";
}

function expenseStatusLabel(status: string) {
  return status.replace(/_/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

function expenseModeLabel(mode?: string | null) {
  const value = mode?.trim().toLowerCase() || "";
  if (["upi", "neft", "rtgs", "imps"].includes(value)) return value.toUpperCase();
  return value ? value[0].toUpperCase() + value.slice(1) : "—";
}

function expenseModeStyle(mode?: string | null) {
  const value = mode?.trim().toLowerCase();
  if (value === "cash") return { backgroundColor: "#ecfdf5", color: "#047857" };
  if (value === "upi") return { backgroundColor: "#eff6ff", color: "#1d4ed8" };
  if (value === "card") return { backgroundColor: "#f5f3ff", color: "#6d28d9" };
  if (value === "bank") return { backgroundColor: "#fff7ed", color: "#c2410c" };
  return { backgroundColor: "#eeeeee", color: "#333333" };
}

function ExpenseCard({ doc, paidBy, status, onPress }: { doc: FinanceDoc; paidBy: string; status: string; onPress: () => void }) {
  const category = doc.category?.replace(/_/g, " ") || "Uncategorized";
  return <DeskRow title={doc.note?.trim() || category} subtitle={dateLabel(doc.docDate)}
    amount={money(doc.net)} badge={expenseStatusLabel(status)} badgeTone={expenseStatusTone(status)}
    badgeAccessory={<View style={{ backgroundColor: expenseModeStyle(doc.mode).backgroundColor, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 }}>
      <Text style={{ color: expenseModeStyle(doc.mode).color, fontSize: 11, fontWeight: "600" }}>{expenseModeLabel(doc.mode)}</Text>
    </View>} onPress={onPress}>
    <Label muted>Paid by {paidBy}</Label>
  </DeskRow>;
}

const EXPENSE_TABS: { value: ExpenseTab; label: string }[] = [
  { value: "overview", label: "Overview" }, { value: "approvals", label: "Approvals" },
];

function ExpenseSectionTabs({ value, onChange }: { value: ExpenseTab; onChange: (value: ExpenseTab) => void }) {
  const index = Math.max(0, EXPENSE_TABS.findIndex(option => option.value === value));
  const [width, setWidth] = useState(0);
  const [slide] = useState(() => new Animated.Value(index));
  const tabWidth = width > 0 ? (width - 6) / EXPENSE_TABS.length : 0;

  useEffect(() => {
    Animated.timing(slide, { toValue: index, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [index, slide]);

  const translateX = slide.interpolate({
    inputRange: [0, EXPENSE_TABS.length - 1],
    outputRange: [0, tabWidth * (EXPENSE_TABS.length - 1)],
  });

  return <View style={expenseTabStyles.tabs} accessibilityRole="tablist" onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {tabWidth > 0 ? <Animated.View pointerEvents="none" style={[expenseTabStyles.indicator, { width: tabWidth, transform: [{ translateX }] }]} /> : null}
    {EXPENSE_TABS.map(option => {
      const active = option.value === value;
      return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(option.value)}
        style={({ pressed }) => [expenseTabStyles.tab, pressed && expenseTabStyles.pressed]}>
        <Text style={[expenseTabStyles.tabText, active && expenseTabStyles.activeText]}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const expenseTabStyles = StyleSheet.create({
  tabs: { flexDirection: "row", backgroundColor: "#ece7e2", borderRadius: 12, padding: 3 },
  indicator: { position: "absolute", top: 3, bottom: 3, left: 3, borderRadius: 10, backgroundColor: "#1a1c29" },
  tab: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 2, zIndex: 1 },
  tabText: { fontSize: 14, fontWeight: "600", color: "#6b6b6b" },
  activeText: { color: "#f3f3f3" },
  pressed: { opacity: 0.75 },
});

const expenseDetailStyles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  hero: { ...surface, padding: 16, gap: 16 },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  mark: { width: 56, height: 56, borderRadius: 16, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  heroName: { fontSize: 19, fontWeight: "700", color: colors.ink },
  heroMeta: { fontSize: 12, color: colors.muted, marginTop: 3 },
  stamps: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 7 },
  heroAmount: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  amountBlock: { gap: 2 },
  grossBlock: { alignItems: "flex-end", gap: 2 },
  caption: { fontSize: 12, fontWeight: "600", color: colors.muted },
  amount: { fontSize: 24, fontWeight: "700", color: colors.ink },
  grossAmount: { fontSize: 16, fontWeight: "600", color: colors.ink },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { ...surface, width: "48%", flexGrow: 1, padding: 14, gap: 4 },
  metricPrimary: { backgroundColor: "#e0f2fe" },
  metricSecondary: { backgroundColor: "#ecfdf5" },
  metricWarm: { backgroundColor: "#fff7ed" },
  metricCool: { backgroundColor: "#f5f3ff" },
  metricLabel: { fontSize: 12, fontWeight: "600", color: colors.muted },
  metricValue: { fontSize: 14, fontWeight: "600", color: colors.ink },
});

export function ExpensesScreen() {
  const { path, outletId, dealer, can, user } = useFinance();
  const resource = useDocs("expense,expense_schedule");
  const purchases = useDocs("purchase");
  const people = useResource<Party[]>(path("/api/parties"));
  const shifts = useResource<(Shift & { cashierIds?: string[] })[]>(path("/api/shifts"));
  const settings = useResource<{ desk?: { businessDayEnd?: string } }>(path("/api/dealer"));
  const queries = [resource, purchases, people, shifts, settings];
  const expenseCategories = useExpenseCategories();
  const categories = expenseCategories.names;
  const write = useWrite();
  const [selected, setSelected] = useState<FinanceDoc | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tab, setTab] = useState<ExpenseTab>("overview"), [view, setView] = useState<ExpenseView>("expenses");
  const [filter, setFilter] = useState("all"), [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  useLocalBack(selected && !draft ? () => { setSelected(null); setError(null); } : showAll ? () => setShowAll(false) : null);
  const expenseOptions = (resource.data ?? []).filter(doc => doc.kind === "expense").map(doc => ({
    label: `${doc.note || doc.category || "Expense"} · ${money(doc.net)} · ${doc.docDate.slice(0, 10)}`,
    value: doc.id,
  }));
  function paidBy(doc: FinanceDoc) {
    const expense = doc as ExpenseWithStaff;
    if (expense.shiftId) {
      const shift = shifts.data?.find(item => item.id === expense.shiftId);
      const nestedCashierIds = shift?.entry.cashierIds;
      const cashierIds = shift?.cashierIds ?? (Array.isArray(nestedCashierIds)
        ? nestedCashierIds.filter((id): id is string => typeof id === "string") : []);
      if (!cashierIds.length) return "Unassigned cashier";
      return [...new Set(cashierIds.map(id => people.data?.find(person => person.id === id)?.name || "Unknown cashier"))].join(", ");
    }
    const staffId = expense.staffId || expense.partyId || expense.createdBy;
    return people.data?.find(person => person.id === staffId)?.name || (user?.id === staffId ? user?.name : "—") || "—";
  }
  function expenseStatus(doc: FinanceDoc) {
    const status = doc.status.trim().toLowerCase();
    if (status === "rejected") return "rejected";
    if (status === "draft" || status === "pending") return "pending";
    if (status === "paid" || status === "approved") return "approved";
    const actor = people.data?.find(person => person.id === doc.createdBy || person.id === doc.partyId)
      ?? (user && (user.id === doc.createdBy || user.id === doc.partyId) ? user : undefined);
    return actor && ["owner", "manager", "super_admin"].includes(actor.role) ? "approved" : "pending";
  }
  function edit(doc?: FinanceDoc, recurring = false, reimbursable = false) {
    setSelected(doc ?? null);
    setDraft(doc ? { ...newDocument(), kind: doc.kind, amount: String(doc.net), category: doc.category || categories[0] || "Miscellaneous",
      mode: doc.mode || "cash", note: doc.note || "", attachment: doc.attachment || "" } : { ...newDocument(), kind: recurring ? "expense_schedule" : "expense",
      category: categories[0] || "Miscellaneous", reimbursable: reimbursable ? "Yes" : "No", deductFromShiftCash: "Yes", partyId: user?.role === "staff" ? user.id : "",
      frequency: "Monthly", nextDue: "", vendor: "" });
  }
  function splitPayment() {
    setSelected(null);
    setDraft({ ...newDocument(), kind: "expense_split", expenseId: "", cash: "0", upi: "0", bank: "0" });
  }
  function vendorRefund() {
    setSelected(null);
    setDraft({ ...newDocument(), kind: "vendor_refund", expenseId: "", vendor: "", mode: "cash", note: "" });
  }
  const splitDraft = draft?.kind === "expense_split";
  const refundDraft = draft?.kind === "vendor_refund";
  if (draft) return <Form title={selected ? "Edit expense" : splitDraft ? "Split payment" : refundDraft ? "Vendor refund"
    : draft.kind === "expense_schedule" ? "Recurring expense" : draft.reimbursable === "Yes" ? "Add reimbursable expense" : "Add expense"}
    initial={draft} busy={write.busy} onCancel={() => setDraft(null)}
    attachment={!splitDraft && !refundDraft && draft.kind === "expense" ? { outletId, kind: "expense", idKey: "attachment", nameKey: "fileName" } : undefined}
    fields={splitDraft ? [
      dateField,
      { key: "expenseId", label: "Expense", options: [{ label: "Select expense", value: "" }, ...expenseOptions] },
      { key: "amount", label: "Total amount", numeric: true },
      { key: "cash", label: "Cash", numeric: true },
      { key: "upi", label: "UPI", numeric: true },
      { key: "bank", label: "Bank", numeric: true },
      { ...noteField, label: "Note" },
    ] : refundDraft ? [
      dateField,
      { key: "vendor", label: "Vendor" },
      { key: "expenseId", label: "Original expense (optional)", options: [{ label: "None", value: "" }, ...expenseOptions] },
      amountField,
      modeField,
      { ...noteField, label: "Reason" },
    ] : [
      ...(!selected ? [dateField] : []),
      { key: "category", label: "Category", options: options(categories.includes(draft.category) ? categories : [draft.category, ...categories]) },
      amountField, modeField, noteField,
      ...(!selected ? [
        { key: "partyId", label: "Staff (optional)", options: [{ label: "No staff", value: "" }, ...(people.data ?? []).filter(person => person.role === "staff").map(person => ({ label: person.name, value: person.id }))], hidden: (d: Draft) => d.kind === "expense_schedule" },
        { key: "vendor", label: "Vendor (optional)" },
        { key: "reimbursable", label: "Reimbursable", options: yesNo, hidden: (d: Draft) => d.kind === "expense_schedule" },
        { key: "deductFromShiftCash", label: "Deduct from shift cash", options: yesNo, hidden: (d: Draft) => d.kind === "expense_schedule" },
        { key: "frequency", label: "Frequency", options: options(["Daily", "Weekly", "Monthly", "Quarterly", "Yearly"]), hidden: (d: Draft) => d.kind !== "expense_schedule" },
        { key: "nextDue", label: "Next due (YYYY-MM-DD)", hidden: (d: Draft) => d.kind !== "expense_schedule" },
      ] : []),
    ]} validateDraft={values => {
      if (splitDraft) {
        required(values.expenseId, "Expense");
        const total = numberInput(values.amount, "Total amount", false);
        const split = numberInput(values.cash, "Cash") + numberInput(values.upi, "UPI") + numberInput(values.bank, "Bank");
        if (Math.abs(total - split) > 0.01) throw new Error("Cash, UPI, and bank amounts must equal the total.");
      }
      if (refundDraft) required(values.vendor, "Vendor");
    }} onSave={async values => {
      if (splitDraft) {
        const amount = numberInput(values.amount, "Total amount", false);
        const cash = numberInput(values.cash, "Cash");
        const upi = numberInput(values.upi, "UPI");
        const bank = numberInput(values.bank, "Bank");
        const original = expenseOptions.find(option => option.value === values.expenseId);
        const originalDoc = resource.data?.find(doc => doc.id === values.expenseId);
        await write.save("/api/documents", {
          outletId, kind: "expense", category: "split", status: dealer ? "approved" : "pending", docDate: validDate(values.docDate),
          amount, net: amount, mode: "cash", partyName: null, reference: original?.label ?? null,
          note: `Split · cash ${cash} · UPI ${upi} · bank ${bank}${originalDoc?.note ? ` · ${originalDoc.note}` : ""}${values.note.trim() ? ` · ${values.note.trim()}` : ""}`,
        });
      } else if (refundDraft) {
        const amount = numberInput(values.amount, "Amount", false);
        const originalDoc = resource.data?.find(doc => doc.id === values.expenseId);
        await write.save("/api/documents", {
          outletId, kind: "receipt", category: "vendor_refund", status: "completed", docDate: validDate(values.docDate),
          amount, net: amount, mode: values.mode, partyName: required(values.vendor, "Vendor"),
          reference: originalDoc?.note || null, note: values.note.trim() || "Vendor refund",
        });
      } else {
        const amount = numberInput(values.amount, "Amount", false);
        const body = { amount, category: values.category, mode: values.mode, note: required(values.note, "Description / notes"), attachment: values.attachment || null };
        if (selected) await write.save(`/api/documents/${selected.id}`, body, "PATCH");
        else await write.save("/api/documents", { ...body, outletId, kind: values.kind, net: amount, docDate: validDate(values.docDate),
          status: values.kind === "expense_schedule" ? "open" : dealer ? "approved" : "pending",
          partyId: values.partyId || null, partyName: values.kind === "expense_schedule" ? values.vendor.trim() || null : null,
          reference: values.vendor.trim() || null, reimbursable: values.reimbursable === "Yes",
          deductFromShiftCash: values.deductFromShiftCash === "Yes",
          frequency: values.kind === "expense_schedule" ? values.frequency : null,
          nextDue: values.kind === "expense_schedule" ? validDate(values.nextDue) : null });
      }
      setDraft(null); setSelected(null);
    }}>{() => !selected && !splitDraft && !refundDraft ? <Label muted>Shift cash is only changed by the server when an expense is linked to a shift. This desk expense is not linked to a shift.</Label> : null}</Form>;
  async function action(body: Record<string, unknown>) {
    if (!selected) return;
    try { await write.save(`/api/documents/${selected.id}`, body, "PATCH"); setSelected(null); }
    catch (failure) { setError(messageOf(failure)); }
  }
  if (selected) {
    const status = selected.kind === "expense" ? expenseStatus(selected) : selected.status;
    const category = selected.category?.replace(/_/g, " ") || "Uncategorized";
    const title = selected.note?.trim() || category;
    const detailActions = dealer ? [
      ...(selected.kind === "expense" ? [{ label: "Edit expense", icon: "pencil" as const, onPress: () => edit(selected) }] : []),
      ...(selected.kind === "expense" && status === "pending" ? [
        { label: "Approve", icon: "checkmark-circle" as const, onPress: () => { void action({ status: "approved" }); } },
        { label: "Reject", icon: "close" as const, onPress: () => { void action({ status: "rejected" }); } },
      ] : []),
      ...(selected.reimbursable && selected.status === "approved" ? [{ label: "Mark reimbursement paid", icon: "cash" as const, onPress: () => { void action({ status: "paid" }); } }] : []),
      ...(selected.kind === "expense" ? [
        { label: "Request correction", icon: "pencil" as const, onPress: () => { void action({ flag: "correction" }); } },
        { label: "Mark exception", icon: "warning-outline" as const, onPress: () => { void action({ flag: "exception" }); } },
        ...(selected.flag ? [{ label: "Clear review flag", icon: "close" as const, onPress: () => { void action({ flag: "" }); } }] : []),
      ] : []),
      ...(selected.kind === "expense_schedule" ? [{ label: selected.status === "cancelled" ? "Activate schedule" : "Deactivate schedule", icon: "calendar-outline" as const,
        onPress: () => { void action({ status: selected.status === "cancelled" ? "open" : "cancelled" }); } }] : []),
      { label: "Delete record", icon: "trash" as const, onPress: () => setDeleteOpen(true) },
    ] : [];
    return <Screen title={title} showHeading={false}>
      <ErrorNotice message={error} />
      <View style={expenseDetailStyles.hero}>
        <View style={expenseDetailStyles.heroTop}>
          <View style={expenseDetailStyles.mark}><Icon name={selected.kind === "expense_schedule" ? "calendar-outline" : "receipt-outline"} size={26} color={colors.primary} /></View>
          <View style={expenseDetailStyles.flex}>
            <Text style={expenseDetailStyles.heroName} numberOfLines={2}>{title}</Text>
            <Text style={expenseDetailStyles.heroMeta}>{category} · {dateLabel(selected.docDate)}</Text>
            <View style={expenseDetailStyles.stamps}>
              <Stamp label={expenseStatusLabel(status)} tone={expenseStatusTone(status)} />
              <Stamp label={selected.mode ? selected.mode[0].toUpperCase() + selected.mode.slice(1) : "No mode"} tone="ink" />
            </View>
          </View>
          <BankingActions actions={detailActions} />
        </View>
        <View style={expenseDetailStyles.heroAmount}>
          <View style={expenseDetailStyles.amountBlock}>
            <Text style={expenseDetailStyles.caption}>Net amount</Text>
            <Text style={expenseDetailStyles.amount}>{money(selected.net)}</Text>
          </View>
          {selected.amount !== selected.net ? <View style={expenseDetailStyles.grossBlock}>
            <Text style={expenseDetailStyles.caption}>Original amount</Text>
            <Text style={expenseDetailStyles.grossAmount}>{money(selected.amount)}</Text>
          </View> : null}
        </View>
      </View>
      <View style={expenseDetailStyles.metrics}>
        <View style={[expenseDetailStyles.metric, expenseDetailStyles.metricPrimary]}>
          <Text style={expenseDetailStyles.metricLabel}>Paid by</Text>
          <Text style={expenseDetailStyles.metricValue} numberOfLines={2}>{paidBy(selected)}</Text>
        </View>
        <View style={[expenseDetailStyles.metric, expenseDetailStyles.metricSecondary]}>
          <Text style={expenseDetailStyles.metricLabel}>Vendor</Text>
          <Text style={expenseDetailStyles.metricValue} numberOfLines={2}>{selected.reference || selected.partyName || "—"}</Text>
        </View>
      </View>
      <DeskCard title="Details" hint="Expense record">
        <InfoRows rows={[
          { label: "Date", value: dateLabel(selected.docDate) },
          { label: "Category", value: category },
          { label: "Payment mode", value: selected.mode || "—" },
          { label: "Reimbursable", value: selected.reimbursable ? "Yes" : "No" },
          { label: "Reference", value: selected.reference || "—" },
          ...(selected.frequency ? [{ label: "Frequency", value: selected.frequency }] : []),
          ...(selected.nextDue ? [{ label: "Next due", value: dateLabel(selected.nextDue) }] : []),
          ...(selected.flag ? [{ label: "Review flag", value: selected.flag }] : []),
        ]} />
      </DeskCard>
      <AttachmentLink id={selected.attachment} />
      {dealer && selected.kind === "expense_schedule" && selected.status !== "cancelled" ? <DeskCard title="Schedule action">
        <Label muted>This creates a separate expense. The backend does not expose a next-due update or automatic schedule payment endpoint.</Label>
        <Button title="Create expense from schedule" variant="secondary" disabled={write.busy} onPress={() => {
          setDraft({ ...newDocument(), kind: "expense", amount: String(selected.net), category: selected.category || "Miscellaneous",
            mode: selected.mode || "cash", note: selected.note || "", partyId: selected.partyId || "", vendor: selected.partyName || "",
            reimbursable: "No", deductFromShiftCash: "Yes" });
          setSelected(null);
        }} />
      </DeskCard> : null}
      {dealer ? <DeleteAction busy={write.busy} hideTrigger open={deleteOpen} onOpenChange={setDeleteOpen}
        onDelete={async reason => { await write.save(`/api/documents/${selected.id}`, { reason }, "DELETE"); setSelected(null); }} /> : null}
    </Screen>;
  }
  const reimbursementRows = (resource.data ?? []).filter(doc => doc.kind === "expense" && doc.reimbursable);
  const businessDayEnd = cutoffOf(settings.data?.desk?.businessDayEnd);
  const todayKey = businessDayKey(new Date().toISOString(), businessDayEnd);
  const expenseRows = (resource.data ?? []).filter(doc => doc.kind === "expense");
  const businessDate = (doc: FinanceDoc) => businessDayKey(doc.createdAt || doc.docDate, businessDayEnd);
  const todayExpenses = expenseRows.filter(doc => businessDate(doc) === todayKey);
  const todayPending = todayExpenses.filter(doc => expenseStatus(doc) === "pending");
  const thisMonthExpenses = expenseRows.filter(doc => businessDate(doc).slice(0, 7) === todayKey.slice(0, 7));
  const vendorPayables = sum(purchases.data ?? [], doc =>
    ["paid", "cancelled", "settled"].includes(doc.status.trim().toLowerCase()) ? 0 : doc.amount);
  const rows = (resource.data ?? []).filter(doc => {
    if (tab === "approvals") {
      if (doc.kind !== "expense" || expenseStatus(doc) !== "pending") return false;
    } else {
      if (view === "recurring" ? doc.kind !== "expense_schedule" : doc.kind !== "expense") return false;
      if (view === "reimbursements" && !doc.reimbursable) return false;
      const status = view === "recurring" ? doc.status : expenseStatus(doc);
      if (filter !== "all" && status !== filter) return false;
      if (categoryFilter !== "all" && (doc.category || "Miscellaneous") !== categoryFilter) return false;
    }
    const date = doc.docDate.slice(0, 10);
    if (fromDate && date < fromDate) return false;
    if (toDate && date > toDate) return false;
    return `${doc.note} ${doc.category} ${doc.partyName} ${doc.reference}`.toLowerCase().includes(search.trim().toLowerCase());
  }).sort((left, right) => {
    const leftAt = left.createdAt || left.docDate;
    const rightAt = right.createdAt || right.docDate;
    return rightAt.localeCompare(leftAt) || right.docDate.localeCompare(left.docDate);
  });
  const availableCategories = Array.from(new Set([
    ...categories,
    ...(resource.data ?? []).filter(doc => doc.kind === "expense").map(doc => doc.category || "Miscellaneous"),
  ]));
  const statusOptions = view === "recurring"
    ? [{ value: "all", label: "All" }, { value: "open", label: "Active" }, { value: "cancelled", label: "Inactive" }]
    : [{ value: "all", label: "All" }, { value: "pending", label: "Pending" }, { value: "approved", label: "Approved" },
      { value: "paid", label: "Paid" }, { value: "rejected", label: "Rejected" }, { value: "cancelled", label: "Cancelled" }];
  const pendingApprovals = (resource.data ?? []).filter(doc => doc.kind === "expense" && expenseStatus(doc) === "pending");
  const allRowsTitle = tab === "approvals" ? "All pending approvals"
    : view === "reimbursements" ? "All reimbursements"
    : view === "recurring" ? "All recurring expenses" : "All expenses";
  if (showAll) return <Screen title={allRowsTitle} subtitle={`${rows.length} records`}
    action={<Button title="Back" variant="secondary" onPress={() => setShowAll(false)} />}
    refreshing={queries.some(query => query.isFetching)} onRefresh={() => { queries.forEach(query => { void query.refetch(); }); }}>
    <ResourceStatus queries={queries} />
    <ErrorNotice message={error} />
    {ready(queries) ? rows.length ? rows.map(doc => <ExpenseCard key={doc.id} doc={doc} paidBy={paidBy(doc)}
      status={tab === "approvals" || view === "expenses" ? expenseStatus(doc) : doc.status} onPress={() => setSelected(doc)} />)
      : <Empty text="No matching expenses." /> : null}
  </Screen>;
  return <Screen title="Expenses" refreshing={queries.some(query => query.isFetching)} onRefresh={() => { queries.forEach(query => { void query.refetch(); }); }}>
    <ExpenseSectionTabs value={tab} onChange={value => { setTab(value); setFilter("all"); setCategoryFilter("all"); setFromDate(""); setToDate(""); setSearch(""); setShowAll(false); }} />
    <ResourceStatus queries={queries} />
    {ready(queries) ? <>
      {tab === "overview" ? <FilterChips label="Record type" value={view} onChange={value => { setView(value as ExpenseView); setFilter("all"); setShowAll(false); }} options={[
        { value: "expenses", label: "Expenses" }, { value: "reimbursements", label: "Reimbursements" }, { value: "recurring", label: "Recurring" },
      ]} /> : null}
      {tab === "overview" && view === "expenses" ? <KpiGrid>
        <KpiCard featured label="Today's expenses" value={money(sum(todayExpenses, doc => doc.amount))} icon="wallet" />
        <KpiCard label="Pending approval" value={String(todayPending.length)} icon="warning-outline" wash="alert" trend={{ tone: todayPending.length ? "warn" : "ok", label: todayPending.length ? "Queue" : "Clear" }} />
        <KpiCard label="Pending reimbursement" value={String(reimbursementRows.filter(doc => doc.status === "pending").length)} icon="cash" wash="credit" />
        <KpiCard label="Vendor payables" value={money(vendorPayables)} icon="landmark" wash="shop" />
        <KpiCard label="This month" value={money(sum(thisMonthExpenses, doc => doc.amount))} icon="calendar-outline" wash="net" />
      </KpiGrid> : null}
      {tab === "overview" && view === "reimbursements" ? <KpiGrid>
        <KpiCard label="Pending" value={String(reimbursementRows.filter(doc => expenseStatus(doc) === "pending").length)} />
        <KpiCard label="Approved" value={String(reimbursementRows.filter(doc => doc.status === "approved").length)} />
        <KpiCard label="Paid" value={String(reimbursementRows.filter(doc => doc.status === "paid").length)} />
        <KpiCard label="Total reimbursed" value={money(sum(reimbursementRows.filter(doc => doc.status === "paid"), doc => doc.net))} />
      </KpiGrid> : null}
      {tab === "approvals" ? <KpiGrid>
        <KpiCard label="Pending approvals" value={String(pendingApprovals.length)} icon="warning-outline" wash="alert" />
        <KpiCard label="Pending amount" value={money(sum(pendingApprovals, doc => doc.net))} icon="cash" wash="credit" />
      </KpiGrid> : null}
      <ErrorNotice message={error} />
      {tab === "overview" ? <QuickActions items={[
        ...(can("expenses") && view === "expenses" ? [{ label: "Add expense", icon: "receipt-outline" as const, onPress: () => edit(undefined) }] : []),
        ...(can("expenses") && view === "expenses" ? [
          { label: "Split payment", icon: "scale" as const, onPress: splitPayment },
          { label: "Vendor refund", icon: "arrow-down" as const, onPress: vendorRefund },
        ] : []),
        ...(can("expenses") && view === "reimbursements" ? [{ label: "Add reimbursable expense", icon: "cash" as const, onPress: () => edit(undefined, false, true) }] : []),
        ...(can("expenses") && dealer ? [{ label: "Recurring expense", icon: "calendar-outline" as const, onPress: () => edit(undefined, true) }] : []),
      ]} /> : null}
      {tab === "overview" ? <FilterChips label="Status" value={filter} onChange={setFilter} options={statusOptions} /> : null}
      {tab === "overview" ? <FilterChips label="Category" value={categoryFilter} onChange={setCategoryFilter} options={[
        { value: "all", label: "All categories" }, ...availableCategories.map(category => ({ value: category, label: category })),
      ]} /> : null}
      <FilterDate label="From" value={fromDate} onChange={setFromDate} />
      <FilterDate label="To" value={toDate} onChange={setToDate} />
      <DeskSearch value={search} onChangeText={setSearch} placeholder="Search expenses" />
      {rows.length > 5 && !showAll ? <Pressable accessibilityRole="link" accessibilityLabel={`View all ${tab === "approvals" ? "pending approvals" : view}`}
        onPress={() => setShowAll(true)} hitSlop={8} style={{ alignSelf: "flex-end", paddingVertical: 8 }}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: colors.primary }}>View all</Text>
      </Pressable> : null}
      {!rows.length ? <Empty text="No matching expenses." /> : rows.slice(0, 5).map(doc => <ExpenseCard key={doc.id} doc={doc} paidBy={paidBy(doc)}
        status={tab === "approvals" || view === "expenses" ? expenseStatus(doc) : doc.status} onPress={() => setSelected(doc)} />)}
    </> : null}
  </Screen>;
}
