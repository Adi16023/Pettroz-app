import React, { useState } from "react";
import { Alert } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router/react-navigation";
import { api, scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { money, quantity, today, validDate, required, numberInput, dateLabel } from "../../core/format";
import type { Shift, Party, Equipment, ApiRecord } from "../../core/types";
import { Screen, Section, Row, Label, Field, Picker, Button, ErrorNotice, Empty, RecordCard, Stat, Tabs, Loading } from "../../ui";
import { CheckList, FormActions, Numeric, QueryState, managers, permitted, useClock, useFeedback, useFormBack } from "./common";
import { uuid } from "./audit-model";
import { buildShiftPayload } from "./shift-payload";
import { ShiftActions } from "./shift-actions";
import { entryFreshness } from "./shift-entry-query";

type Duty = { partyId: string; partyName: string; nozzleId: string | null; windowStart: string; windowEnd: string; checkedOutAt: string | null };
export type ShiftDetail = Shift & { duties: Duty[] };
type Nozzle = { id: string; label: string; fuel: string; opening: number; closing: number; test: number; rate: number };
type ShopRow = { productId: string; productName?: string; qty: number; rate: number; mode: string; vehicle?: string; note?: string; docNo?: string; time?: string; at?: string };
type Payment = { mode: string; customer?: string; reference?: string; amount: number; at?: string };
type Expense = { category: string; amount: number; mode: string; note?: string };
type Credit = { kind: string; customerId: string | null; name: string; phone: string; vehicle: string; amount: number };
type Entry = ApiRecord & { totals?: Record<string, number>; remarks?: string; lubeNotes?: string; paymentNotes?: string; creditSales?: Credit[]; creditReceipts?: Credit[] };
type Bundle = {
  shift: Shift & { entry: Entry; dsrLocked: boolean; cashierIds: string[]; cashierNames: string[] };
  nozzles: Nozzle[]; lubes: ShopRow[]; payments: Payment[]; expenses: Expense[];
  adjustment: { type: string; amount: number; note: string } | null;
  products: { id: string; name: string; rate: number }[];
  staff: { id: string; name: string }[];
  creditCustomers: { id: string; name: string; phone: string; vehicle: string }[];
  tempCreditCustomers: { id: string; name: string; phone: string; vehicle: string }[];
  creditSales: Credit[]; creditReceipts: Credit[]; cashReceipts: { id: string; amount: number; at: string; userName: string }[];
};
type Mode = { id?: string; code: string; name: string; active: boolean };
export function useModes() {
  const outletId = useSession(s => s.outletId);
  return useResource<Mode[]>(outletId ? scoped("/api/payment-methods", outletId) : null);
}
const standardModes = ["cash", "card", "upi", "credit", "fleet", "temp_credit", "other"];
export const modeOptions = standardModes.map(value => ({ value, label: value.replace("_", " ").toUpperCase() }));

export function ShiftsScreen({ mine }: { mine: boolean }) {
  const { outletId, user } = useSession();
  const shifts = useResource<Shift[]>(outletId ? scoped("/api/shifts", outletId) : null);
  const [selected, setSelected] = useState<string | null>(null);
  const [create, setCreate] = useState(false);
  const [status, setStatus] = useState("all");
  if (create) return <ShiftForm onBack={() => setCreate(false)} />;
  if (selected) return <ShiftEntryScreen id={selected} onBack={() => setSelected(null)} />;
  const rows = (shifts.data ?? []).filter(row => status === "all" || row.status === status);
  return <Screen title={mine ? "My shift" : "Shifts"} refreshing={shifts.isRefetching} onRefresh={() => { void shifts.refetch(); }}
    action={managers(user) ? <Button title="New shift" onPress={() => setCreate(true)} /> : undefined}>
    <Tabs value={status} options={[{ value: "all", label: "All" }, { value: "open", label: "Open" }, { value: "upcoming", label: "Upcoming" }, { value: "closed", label: "Closed" }]} onChange={setStatus} />
    <QueryState query={shifts} />
    {user?.role === "staff" && <Label muted>Only your assigned, active duties are shown. Shift entry requires an assigned cashier.</Label>}
    {rows.map(shift => <ShiftCard key={shift.id} shift={shift} onPress={() => setSelected(shift.id)} />)}
    {!shifts.isLoading && !rows.length && <Empty text="No shifts in this view." />}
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
  const badgeTone = shift.status === "open" ? "ok" : shift.status === "upcoming" ? "warn" : "bad";
  return <RecordCard title={shift.label} subtitle={`${dateLabel(shift.startsAt)} · ${new Date(shift.startsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} – ${new Date(shift.endsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`} badge={shift.status} badgeTone={badgeTone} onPress={onPress}>
    <Label>Expected cash {money(shift.expectedCash)} · Declared {shift.declaredCash == null ? "—" : money(shift.declaredCash)}</Label>
  </RecordCard>;
}

function ShiftForm({ onBack, initial }: { onBack: () => void; initial?: ShiftDetail }) {
  const { outletId, user } = useSession();
  const people = useResource<Party[]>(outletId ? scoped("/api/parties", outletId) : null);
  const equipment = useResource<Equipment[]>(outletId ? scoped("/api/equipment?kind=nozzle", outletId) : null);
  const write = useWrite();
  const feedback = useFeedback();
  const [label, setLabel] = useState(initial?.label ?? "");
  const [date, setDate] = useState(initial ? new Date(initial.startsAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : today());
  const [endDate, setEndDate] = useState(initial ? new Date(initial.endsAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : today());
  const clock = (at: string) => new Date(at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  const [start, setStart] = useState(initial ? clock(initial.startsAt) : "06:00");
  const [end, setEnd] = useState(initial ? clock(initial.endsAt) : "14:00");
  const [staffIds, setStaff] = useState<string[]>(initial ? [...new Set(initial.duties.map(d => d.partyId))] : []);
  const [cashierIds, setCashiers] = useState<string[]>(Array.isArray(initial?.entry.cashierIds) ? initial.entry.cashierIds as string[] : []);
  const [nozzleIds, setNozzles] = useState<string[]>(initial ? [...new Set(initial.duties.flatMap(d => d.nozzleId ? [d.nozzleId] : []))] : []);
  const [dirty, setDirty] = useState(false);
  const close = useFormBack(onBack, dirty, write.busy);
  const crew = (people.data ?? []).filter(p => p.active !== false && ["staff", "manager"].includes(p.role));
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); setDirty(true); };
  async function save() {
    try {
      if (!managers(user) || !outletId) throw new Error("You cannot assign shifts.");
      if (!staffIds.length || !cashierIds.length || !nozzleIds.length) throw new Error("Choose staff, at least one cashier, and nozzles.");
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(start) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(end)) throw new Error("Use HH:mm for shift times.");
      const startsAt = new Date(`${validDate(date)}T${start}:00+05:30`).toISOString();
      const endsAt = new Date(`${validDate(endDate)}T${end}:00+05:30`).toISOString();
      if (endsAt <= startsAt) throw new Error("End must be after start. Change the end date for overnight shifts.");
      await write.save(initial ? `/api/shifts/${initial.id}` : "/api/shifts", { outletId, label: required(label, "Label"), startsAt, endsAt, staffIds, cashierIds, nozzleIds }, initial ? "PATCH" : "POST");
      onBack();
    } catch (error) { feedback.fail(error); }
  }
  return <Screen title={initial ? "Edit shift assignments" : "New shift"}>
    <QueryState query={people} /><QueryState query={equipment} />
    <ErrorNotice message={feedback.error ?? write.error} />
    <Section><Field label="Shift label" value={label} onChangeText={change(setLabel)} /><Field label="Start date (YYYY-MM-DD)" value={date} onChangeText={change(setDate)} />
      <Field label="Start time (HH:mm, IST)" value={start} onChangeText={change(setStart)} /><Field label="End date (YYYY-MM-DD)" value={endDate} onChangeText={change(setEndDate)} />
      <Field label="End time (HH:mm, IST)" value={end} onChangeText={change(setEnd)} /></Section>
    <CheckList title="Staff" options={crew} value={staffIds} onChange={change(setStaff)} />
    <CheckList title="Cashiers (required)" options={crew.filter(p => p.staffType === "cashier")} value={cashierIds} onChange={change(setCashiers)} />
    <CheckList title="Nozzles" options={(equipment.data ?? []).filter(n => n.active !== false).map(n => ({ id: n.id, name: n.label }))} value={nozzleIds} onChange={change(setNozzles)} />
    <FormActions busy={write.busy} close={close} save={() => { void save(); }} />
  </Screen>;
}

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
  const [edit, setEdit] = useState(false);
  if (edit && detail.data) return <ShiftForm initial={detail.data} onBack={() => { setEdit(false); void query.refetch(); void detail.refetch(); }} />;
  if (!query.isFetchedAfterMount || query.isError || !query.data || !detail.data) return <Screen title="Shift entry" action={<Button title="Back" variant="secondary" onPress={onBack} />}>
    {!query.isFetchedAfterMount && <Loading />}<QueryState query={query} /><QueryState query={detail} />
  </Screen>;
  return <EntryForm key={id} bundle={query.data} detail={detail.data} onBack={onBack} onEdit={managers(user) ? () => setEdit(true) : undefined} refresh={() => { void query.refetch(); void detail.refetch(); }} />;
}

function EntryForm({ bundle, detail, onBack, onEdit, refresh }: { bundle: Bundle; detail: ShiftDetail; onBack: () => void; onEdit?: () => void; refresh: () => void }) {
  const { user, outletId } = useSession();
  const now = useClock();
  const write = useWrite();
  const feedback = useFeedback();
  const methods = useModes();
  const dealer = useResource<{ varianceAlert: number }>(outletId ? scoped("/api/dealer", outletId) : null);
  const attendance = useResource<{ partyId: string; checkOut: string | null }[]>(user?.role === "staff" && outletId ? scoped(`/api/attendance?partyId=${user.id}`, outletId) : null);
  const [source, setSource] = useState(bundle);
  const [pumps, setPumps] = useState(bundle.nozzles);
  const [lubes, setLubes] = useState(bundle.lubes);
  const [payments, setPayments] = useState(bundle.payments);
  const [expenses, setExpenses] = useState(bundle.expenses);
  const [entry, setEntry] = useState<Entry>({ ...bundle.shift.entry, creditSales: bundle.creditSales, creditReceipts: bundle.creditReceipts });
  const [adjustment, setAdjustment] = useState(bundle.adjustment);
  const [cash, setCash] = useState(String(bundle.shift.declaredCash ?? bundle.shift.expectedCash));
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState("pumps");
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [reviewDirty, setReviewDirty] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const close = useFormBack(onBack, dirty || !!receiptId || reviewDirty, write.busy || reviewBusy);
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
  const fuelAmount = pumps.reduce((sum, p) => sum + Math.max(0, p.closing - p.opening - p.test) * p.rate, 0);
  const shopAmount = lubes.reduce((sum, row) => sum + row.qty * row.rate, 0);
  const totalCollected = Object.values(entry.totals ?? {}).reduce((a, b) => a + b, 0);
  const activeOptions = [...(methods.data ?? []).filter(m => m.active).map(m => ({ value: m.code, label: m.name })), ...modeOptions.filter(m => !methods.data?.some(n => n.code === m.value))];
  function applySaved(data: Bundle) {
    setSource(data); setPumps(data.nozzles); setLubes(data.lubes); setPayments(data.payments); setExpenses(data.expenses);
    setEntry({ ...data.shift.entry, creditSales: data.creditSales, creditReceipts: data.creditReceipts });
    setAdjustment(data.adjustment); setCash(String(data.shift.declaredCash ?? data.shift.expectedCash)); setDirty(false);
  }
  async function save(submit: boolean) {
    try {
      if (disabled || !canEntry) throw new Error("Only assigned cashiers or management can save the complete shift entry.");
      const payload = buildShiftPayload({ pumps, lubes, payments, expenses, adjustment, entry }, submit, source.cashReceipts.map(r => r.id));
      const result = await write.save<Bundle>(`/api/shifts/${shift.id}/entry`, payload, "PUT");
      applySaved(result);
      feedback.setNotice(submit ? "Shift submitted. It remains open until explicitly closed." : "Draft saved.");
    } catch (error) { feedback.fail(error); }
  }
  async function closeShift() {
    try {
      if (dirty || reviewDirty || receiptId) throw new Error("Save your entry and review notes, and finish any cash receipt before closing the shift.");
      if (!permitted(user, "shift_closing") || disabled) throw new Error("This shift cannot be closed.");
      if (!dealer.data) throw new Error("Wait for the dealer variance threshold before closing.");
      const declaredCash = numberInput(cash, "Declared cash");
      const variance = Math.round((declaredCash - shift.expectedCash) * 100) / 100;
      const overLimit = Math.abs(variance) > dealer.data.varianceAlert;
      await write.save(`/api/shifts/${shift.id}`, {
        declaredCash, status: "closed", closedBy: user?.id,
        ...(overLimit ? { investigation: "open", investigationNote: `Variance ${variance} over alert ${dealer.data.varianceAlert}` } : {}),
        detail: overLimit ? `Variance ${variance} — over limit` : `Variance ${variance}`,
      }, "PATCH");
      onBack();
    } catch (error) { feedback.fail(error); }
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
      for (const note of ["10", "20", "50", "100", "200", "500"]) {
        const n = numberInput(counts[note] || "0", `${note} note count`);
        if (!Number.isSafeInteger(n) || n > 100000) throw new Error("Note counts must be whole numbers up to 100000.");
        values[note] = n;
      }
      values.coins = numberInput(counts.coins || "0", "Coins");
      if (Math.abs(Math.round(values.coins * 100) / 100 - values.coins) > 0.00000001) throw new Error("Coins can have up to two decimal places.");
      const result = await write.save<{ cashReceipts: Bundle["cashReceipts"]; cashTotal: number; expectedCash: number; declaredCash: number | null }>(`/api/shifts/${shift.id}/cash-receipts`, {
        id: receiptId, counts: values, cashTotal: entry.totals?.cash ?? 0, knownReceiptIds: source.cashReceipts.map(r => r.id),
      });
      setSource({ ...source, cashReceipts: result.cashReceipts, shift: { ...shift, expectedCash: result.expectedCash, declaredCash: result.declaredCash } });
      setEntry({ ...entry, totals: { ...entry.totals, cash: result.cashTotal } });
      setCash(String(result.declaredCash ?? result.expectedCash)); setReceiptId(null); setCounts({});
      feedback.setNotice("Cash receipt recorded once and added to the cash total.");
    } catch (error) { feedback.fail(error); }
  }
  const numberText = (n: number) => Number.isFinite(n) ? String(n) : "";
  const totals = entry.totals ?? {};
  const incident = (entry.incident ?? {}) as Record<string, string>;
  const handover = (entry.handover ?? {}) as Record<string, string>;
  return <Screen title={shift.label} subtitle={`${dateLabel(shift.startsAt)} · ${shift.status}`} action={<Button title="Back" variant="secondary" onPress={close} />}>
    <Section><Label>Cashiers: {shift.cashierNames?.join(", ") || "Unassigned"}</Label>
      {shift.dsrLocked && <ErrorNotice message="DSR is locked. Shift figures are read-only." />}
      {noCashier && <ErrorNotice message="Assign at least one cashier before entering transactions." />}
      {locked && !shift.dsrLocked && <Label muted>This shift is read-only for your role or duty window.</Label>}
      {user?.role === "staff" && !punched && <Label muted>Check in through Attendance before entering shift readings or transactions.</Label>}
      {onEdit && !shift.dsrLocked && <Button title="Edit staff / cashier / nozzle assignments" variant="secondary" disabled={dirty || reviewDirty || !!receiptId || write.busy} onPress={onEdit} />}
      <Row><Stat label="Fuel sales" value={money(fuelAmount)} /><Stat label="Shop sales" value={money(shopAmount)} /></Row>
      <Stat label="Collection less sales" value={money(totalCollected - fuelAmount - shopAmount)} />
    </Section>
    <ErrorNotice message={feedback.error ?? write.error} /><QueryState query={methods} /><QueryState query={attendance} /><QueryState query={dealer} />{feedback.notice && <Label>{feedback.notice}</Label>}
    <Tabs value={tab} options={[{ value: "pumps", label: "Meters" }, { value: "shop", label: "Products" }, { value: "payments", label: "Collections" }, { value: "expenses", label: "Expenses" }, { value: "notes", label: "Handover" }]} onChange={setTab} />
    {tab === "pumps" && <>{pumps.map((p, i) => {
      const own = managers(user) || cashier || detail.duties.some(d => d.partyId === user?.id && d.nozzleId === p.id && !d.checkedOutAt);
      return <Section key={p.id} title={`${p.label} · ${p.fuel}`}>
        <Label>Opening {quantity(p.opening)} · Rate {money(p.rate)} (read-only)</Label>
        <Numeric label="Closing totalizer" value={numberText(p.closing)} disabled={disabled || !pumpPermission || !own} onChange={value => patchPump(i, { closing: value.trim() ? Number(value) : NaN })} />
        <Numeric label="Testing quantity" value={numberText(p.test)} disabled={disabled || !canEntry} onChange={value => patchPump(i, { test: value.trim() ? Number(value) : NaN })} />
        <Label>Net sold {quantity(Math.max(0, p.closing - p.opening - p.test))} · {money(Math.max(0, p.closing - p.opening - p.test) * p.rate)}</Label>
        {!canEntry && own && <Button title="Save closing reading" busy={write.busy} disabled={disabled || !pumpPermission} onPress={() => { void saveReading(i); }} />}
      </Section>;
    })}{!pumps.length && <Empty text="No nozzles assigned to this shift." />}</>}
    {tab === "shop" && <Section title="Lube / product sales">
      {lubes.map((l, i) => <Section key={i}>
        <Picker label="Product" value={l.productId} options={source.products.map(p => ({ value: p.id, label: p.name }))} disabled={disabled || !canEntry} onChange={id => change(setLubes)(lubes.map((r, n) => n === i ? { ...r, productId: id, rate: source.products.find(p => p.id === id)?.rate ?? 0 } : r))} />
        <Numeric label="Quantity" value={numberText(l.qty)} disabled={disabled || !canEntry} onChange={v => change(setLubes)(lubes.map((r, n) => n === i ? { ...r, qty: v.trim() ? Number(v) : NaN } : r))} />
        <Numeric label="Rate" value={numberText(l.rate)} disabled={disabled || !canEntry} onChange={v => change(setLubes)(lubes.map((r, n) => n === i ? { ...r, rate: v.trim() ? Number(v) : NaN } : r))} />
        <Picker label="Payment mode" value={l.mode} options={activeOptions} disabled={disabled || !canEntry} onChange={mode => change(setLubes)(lubes.map((r, n) => n === i ? { ...r, mode } : r))} />
        <Button title="Remove sale" variant="danger" disabled={disabled || !canEntry} onPress={() => change(setLubes)(lubes.filter((_, n) => n !== i))} />
      </Section>)}
      <Button title="Add product sale" variant="secondary" disabled={disabled || !canEntry || !source.products.length} onPress={() => change(setLubes)([...lubes, { productId: source.products[0].id, qty: 1, rate: source.products[0].rate, mode: "cash" }])} />
      <Field label="Product notes" value={entry.lubeNotes ?? ""} editable={!disabled && canEntry} onChangeText={v => patchEntry({ lubeNotes: v })} />
    </Section>}
    {tab === "payments" && <>
      <Section title="Collection totals"><Label muted>Enter actual totals by tender. Credit totals are derived from customer allocations below.</Label>
        {[...new Set([...activeOptions.map(m => m.value), ...Object.keys(totals)])].map(mode => <Numeric key={mode} label={activeOptions.find(m => m.value === mode)?.label ?? mode.replace("_", " ").toUpperCase()} value={numberText(totals[mode] ?? 0)} disabled={disabled || !canEntry || ["credit", "temp_credit"].includes(mode)}
          onChange={v => patchEntry({ totals: { ...totals, [mode]: v.trim() ? Number(v) : NaN } })} />)}
      </Section>
      <CreditRows title="Credit sales" rows={entry.creditSales ?? []} customers={source.creditCustomers} temporary={source.tempCreditCustomers} disabled={disabled || !canEntry || !permitted(user, "credit_sale")} onChange={rows => {
        patchEntry({ creditSales: rows, totals: { ...totals, credit: rows.filter(r => r.kind === "credit").reduce((n, r) => n + r.amount, 0), temp_credit: rows.filter(r => r.kind === "temp_credit").reduce((n, r) => n + r.amount, 0) } });
      }} />
      <CreditRows title="Credit receipts" rows={entry.creditReceipts ?? []} customers={source.creditCustomers} temporary={source.tempCreditCustomers} disabled={disabled || !canEntry || !permitted(user, "credit_sale")} onChange={rows => patchEntry({ creditReceipts: rows })} />
      <Section title="Payment breakdown">
        {payments.map((p, i) => <Section key={i}><Picker label="Mode" value={p.mode} options={activeOptions} disabled={disabled || !canEntry} onChange={mode => change(setPayments)(payments.map((r, n) => n === i ? { ...r, mode } : r))} />
          <Numeric label="Amount" value={numberText(p.amount)} disabled={disabled || !canEntry} onChange={v => change(setPayments)(payments.map((r, n) => n === i ? { ...r, amount: Number(v) } : r))} />
          <Field label="Customer / note" value={p.customer ?? ""} editable={!disabled && canEntry} onChangeText={customer => change(setPayments)(payments.map((r, n) => n === i ? { ...r, customer } : r))} />
          <Field label="Reference" value={p.reference ?? ""} editable={!disabled && canEntry} onChangeText={reference => change(setPayments)(payments.map((r, n) => n === i ? { ...r, reference } : r))} />
          <Button title="Remove payment" variant="danger" disabled={disabled || !canEntry} onPress={() => change(setPayments)(payments.filter((_, n) => n !== i))} /></Section>)}
        <Button title="Add payment detail" variant="secondary" disabled={disabled || !canEntry} onPress={() => change(setPayments)([...payments, { mode: "upi", amount: 0 }])} />
      </Section>
      <Section title="Cash received history">{source.cashReceipts.map(r => <RecordCard key={r.id} title={money(r.amount)} subtitle={`${r.userName} · ${dateLabel(r.at)}`} />)}{!source.cashReceipts.length && <Empty text="No denomination receipts." />}
        {receiptId ? <Section title="Cash denomination receipt">
          {["10", "20", "50", "100", "200", "500"].map(note => <Numeric key={note} label={`₹${note} note count`} value={counts[note] ?? ""} disabled={write.busy} onChange={value => setCounts({ ...counts, [note]: value })} />)}
          <Numeric label="Coin amount" value={counts.coins ?? ""} disabled={write.busy} onChange={value => setCounts({ ...counts, coins: value })} />
          <Stat label="Receipt total" value={money(["10", "20", "50", "100", "200", "500"].reduce((sum, note) => sum + Number(note) * Number(counts[note] || 0), 0) + Number(counts.coins || 0))} />
          <Row><Button title="Cancel receipt" variant="secondary" disabled={write.busy} onPress={() => { setReceiptId(null); setCounts({}); }} /><Button title="Receive cash" busy={write.busy} disabled={disabled || dirty} onPress={() => { void receiveCash(); }} /></Row>
        </Section> : <Button title="Receive cash by denominations" variant="secondary" disabled={disabled || dirty || !canEntry || !permitted(user, "cash_handling")} onPress={() => { setReceiptId(uuid()); setCounts({}); }} />}
        {dirty && <Label muted>Save the entry before adding a cash receipt.</Label>}
      </Section>
    </>}
    {tab === "expenses" && <>
      <Section title="Shift expenses">
        {expenses.map((e, i) => <Section key={i}><Field label="Category" value={e.category} editable={!disabled && canEntry && permitted(user, "expenses")} onChangeText={category => change(setExpenses)(expenses.map((r, n) => n === i ? { ...r, category } : r))} />
          <Numeric label="Amount" value={numberText(e.amount)} disabled={disabled || !canEntry || !permitted(user, "expenses")} onChange={v => change(setExpenses)(expenses.map((r, n) => n === i ? { ...r, amount: Number(v) } : r))} />
          <Picker label="Mode" value={e.mode} options={activeOptions.filter(m => !["credit", "temp_credit"].includes(m.value))} disabled={disabled || !canEntry || !permitted(user, "expenses")} onChange={mode => change(setExpenses)(expenses.map((r, n) => n === i ? { ...r, mode } : r))} />
          <Field label="Note" value={e.note ?? ""} editable={!disabled && canEntry && permitted(user, "expenses")} onChangeText={note => change(setExpenses)(expenses.map((r, n) => n === i ? { ...r, note } : r))} />
          <Button title="Remove expense" variant="danger" disabled={disabled || !canEntry || !permitted(user, "expenses")} onPress={() => change(setExpenses)(expenses.filter((_, n) => n !== i))} /></Section>)}
        <Button title="Add expense" variant="secondary" disabled={disabled || !canEntry || !permitted(user, "expenses")} onPress={() => change(setExpenses)([...expenses, { category: "", amount: 0, mode: "cash", note: "" }])} />
      </Section>
      <Section title="Cash adjustment"><Picker label="Direction" value={adjustment?.type ?? ""} options={[{ value: "", label: "None" }, { value: "in", label: "Cash in" }, { value: "out", label: "Cash out" }]} disabled={disabled || !canEntry} onChange={type => change(setAdjustment)(type ? { type, amount: adjustment?.amount ?? 0, note: adjustment?.note ?? "" } : null)} />
        {adjustment && <><Numeric label="Adjustment amount" value={numberText(adjustment.amount)} disabled={disabled || !canEntry} onChange={v => change(setAdjustment)({ ...adjustment, amount: Number(v) })} />
          <Field label="Adjustment note" value={adjustment.note} editable={!disabled && canEntry} onChangeText={note => change(setAdjustment)({ ...adjustment, note })} /></>}
      </Section>
    </>}
    {tab === "notes" && <><Section title="Shift notes">
      {(["remarks", "paymentNotes", "weather", "footfall", "events", "otherNotes"] as const).map(field => <Field key={field} label={field.replace(/([A-Z])/g, " $1")} value={String(entry[field] ?? "")} multiline={field === "remarks"} editable={!disabled && canEntry} onChangeText={v => patchEntry({ [field]: v })} />)}
      <Label muted>Existing attachment metadata and cash-count totals are preserved when saving.</Label>
    </Section>
      <Section title="Incident">
        <Field label="Incident type" value={incident.type ?? ""} editable={!disabled && canEntry} onChangeText={type => patchEntry({ incident: { ...incident, type } })} />
        <Picker label="Affected nozzle" value={incident.pumpId ?? ""} options={[{ value: "", label: "None" }, ...pumps.map(p => ({ value: p.id, label: p.label }))]} disabled={disabled || !canEntry} onChange={pumpId => patchEntry({ incident: { ...incident, pumpId } })} />
        <Field label="Incident description" value={incident.description ?? ""} multiline editable={!disabled && canEntry} onChangeText={description => patchEntry({ incident: { ...incident, description } })} />
        <Field label="Incident status" value={incident.status ?? ""} editable={!disabled && canEntry} onChangeText={status => patchEntry({ incident: { ...incident, status } })} />
        <Field label="Resolved time (HH:mm)" value={incident.resolvedTime ?? ""} editable={!disabled && canEntry} onChangeText={resolvedTime => patchEntry({ incident: { ...incident, resolvedTime } })} />
        <Field label="Resolved by" value={incident.resolvedBy ?? ""} editable={!disabled && canEntry} onChangeText={resolvedBy => patchEntry({ incident: { ...incident, resolvedBy } })} />
      </Section><Section title="Cashier handover">
        <Picker label="Handover cashier" value={handover.cashierId ?? ""} options={[{ value: "", label: "None" }, ...source.staff.map(p => ({ value: p.id, label: p.name }))]} disabled={disabled || !canEntry} onChange={cashierId => patchEntry({ handover: { ...handover, cashierId } })} />
        <Field label="Handover time (HH:mm)" value={handover.time ?? ""} editable={!disabled && canEntry} onChangeText={time => patchEntry({ handover: { ...handover, time } })} />
        <Field label="Handover notes" value={handover.notes ?? ""} multiline editable={!disabled && canEntry} onChangeText={notes => patchEntry({ handover: { ...handover, notes } })} />
      </Section>
    </>}
    {canEntry && <Section title="Save entry"><Label muted>Save stores a draft. Submit posts the entries but does not close the shift.</Label>
      <Row><Button title="Save draft" variant="secondary" busy={write.busy} disabled={disabled} onPress={() => { void save(false); }} />
        <Button title={shift.status === "closed" ? "Save closed shift" : "Submit entry"} busy={write.busy} disabled={disabled} onPress={() => { void save(true); }} /></Row>
    </Section>}
    {shift.status === "open" && permitted(user, "shift_closing") && <Section title="Close shift">
      <Numeric label="Declared cash" value={cash} onChange={setCash} disabled={disabled} />
      {dealer.data && <Label muted>Variance alert {money(dealer.data.varianceAlert)}. A variance beyond this opens an investigation.</Label>}
      <Button title="Close shift" variant="danger" disabled={disabled || dirty || reviewDirty || !!receiptId || !dealer.data} busy={write.busy} onPress={() => Alert.alert("Close shift?", "This is separate from submitting the entry. Confirm all figures are saved.", [{ text: "Cancel", style: "cancel" }, { text: "Close shift", style: "destructive", onPress: () => { void closeShift(); } }])} />
    </Section>}
    <ShiftActions shift={detail} dsrLocked={shift.dsrLocked} dirty={dirty || !!receiptId} onComplete={onBack} onDirty={() => setReviewDirty(true)} onBusy={setReviewBusy} />
  </Screen>;
}

function CreditRows({ title, rows, customers, temporary, disabled, onChange }: { title: string; rows: Credit[]; customers: Bundle["creditCustomers"]; temporary: Bundle["tempCreditCustomers"]; disabled: boolean; onChange: (rows: Credit[]) => void }) {
  const outletId = useSession(s => s.outletId);
  const write = useWrite();
  const feedback = useFeedback();
  const [newCustomer, setNewCustomer] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [created, setCreated] = useState<Bundle["tempCreditCustomers"]>([]);
  const tempChoices = [...temporary, ...created.filter(c => !temporary.some(t => t.id === c.id))];
  async function createCustomer() {
    try {
      if (disabled) throw new Error("Credit editing is not available.");
      const customer = await write.save<Bundle["tempCreditCustomers"][number]>("/api/temp-credit-customers", {
        outletId, name: required(name, "Customer name"), phone: phone.trim(), vehicle: vehicle.trim(),
      });
      setCreated([...created, customer]); setNewCustomer(false); setName(""); setPhone(""); setVehicle("");
      onChange([...rows, { kind: "temp_credit", customerId: customer.id, name: customer.name, phone: customer.phone ?? "", vehicle: customer.vehicle ?? "", amount: 0 }]);
      feedback.setNotice("Temporary customer created. Enter the allocation amount and save the shift.");
    } catch (error) { feedback.fail(error); }
  }
  const patch = (index: number, value: Partial<Credit>) => onChange(rows.map((r, i) => i === index ? { ...r, ...value } : r));
  return <Section title={title}><ErrorNotice message={feedback.error ?? write.error} />{feedback.notice && <Label>{feedback.notice}</Label>}
    {rows.map((row, i) => <Section key={i}>
    <Picker label="Account type" value={row.kind} options={[{ value: "credit", label: "Credit customer" }, { value: "temp_credit", label: "Temporary credit" }]} disabled={disabled} onChange={kind => patch(i, { kind, customerId: null, name: "" })} />
    <Picker label="Customer" value={row.customerId ?? ""} options={(row.kind === "temp_credit" ? tempChoices : customers).map(c => ({ value: c.id, label: c.name }))} disabled={disabled} onChange={id => {
      const c = [...customers, ...tempChoices].find(p => p.id === id);
      if (c) patch(i, { customerId: id, name: c.name, phone: c.phone, vehicle: c.vehicle });
    }} />
    <Numeric label="Amount" value={Number.isFinite(row.amount) ? String(row.amount) : ""} disabled={disabled} onChange={v => patch(i, { amount: v.trim() ? Number(v) : NaN })} />
    <Field label="Vehicle" value={row.vehicle} editable={!disabled} onChangeText={vehicle => patch(i, { vehicle })} />
    <Button title="Remove allocation" variant="danger" disabled={disabled} onPress={() => onChange(rows.filter((_, n) => n !== i))} />
  </Section>)}<Button title="Add customer allocation" variant="secondary" disabled={disabled} onPress={() => onChange([...rows, { kind: "credit", customerId: null, name: "", phone: "", vehicle: "", amount: 0 }])} />
    {newCustomer ? <Section title="New temporary-credit customer">
      <Field label="Customer name" value={name} onChangeText={setName} editable={!write.busy} />
      <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" editable={!write.busy} />
      <Field label="Vehicle" value={vehicle} onChangeText={setVehicle} editable={!write.busy} />
      <Label muted>This creates a customer record immediately. The credit amount is posted only when the shift is saved/submitted.</Label>
      <Row><Button title="Cancel customer" variant="secondary" disabled={write.busy} onPress={() => setNewCustomer(false)} /><Button title="Create & allocate" busy={write.busy} disabled={disabled} onPress={() => { void createCustomer(); }} /></Row>
    </Section> : <Button title="New temporary-credit customer" variant="secondary" disabled={disabled} onPress={() => setNewCustomer(true)} />}
  </Section>;
}
