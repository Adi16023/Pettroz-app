import React, { useState } from "react";
import { Alert } from "react-native";
import { scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { money, quantity, today, validDate, required, numberInput, dateLabel } from "../../core/format";
import type { Equipment, Document, Shift } from "../../core/types";
import { Screen, Section, Label, Field, KpiCard, KpiGrid, Picker, Button, ErrorNotice, Empty, RecordCard, Stat, Badge } from "../../ui";
import { FormActions, Numeric, QueryState, managers, permitted, useDirtyGuard, useFeedback, useFormBack } from "./common";
import { interpolateDip } from "./dip-model";
import { useDailyOverview } from "./daily-overview";

type Dsr = { date: string; locked: boolean; collection: Record<string, number>; cash: Record<string, number>; shifts: Shift[] };
export function DsrScreen() {
  const { outletId, user } = useSession();
  const [date, setDate] = useState(today());
  const [day, setDay] = useState(today());
  const query = useResource<Dsr>(outletId ? scoped(`/api/dsr?date=${day}`, outletId) : null);
  const overview = useDailyOverview(day);
  const documents = useResource<Document[]>(outletId ? scoped(`/api/documents?kind=dsr&from=${day}&to=${day}`, outletId) : null);
  const saved = documents.data?.find(d => d.status !== "cancelled");
  const [draftNote, setNote] = useState<string | null>(null);
  const note = draftNote ?? saved?.note ?? "";
  const [dirty, setDirty] = useState(false);
  const write = useWrite();
  const feedback = useFeedback();
  useDirtyGuard(dirty, write.busy);
  const locked = saved?.status === "locked";
  async function save(nextLocked: boolean) {
    try {
      if (!managers(user)) throw new Error("Only management can save or lock the DSR.");
      if (!documents.data || !query.data) throw new Error("Wait for the day report to load.");
      await write.save(saved ? `/api/documents/${saved.id}` : "/api/documents",
        saved ? { status: nextLocked ? "locked" : "open", note } : { outletId, kind: "dsr", status: nextLocked ? "locked" : "open", note, docDate: day, amount: 0, net: 0, category: "day" },
        saved ? "PATCH" : "POST");
      setDirty(false); setNote(null); feedback.setNotice(nextLocked ? "Day locked." : "Day saved and unlocked.");
    } catch (error) { feedback.fail(error); }
  }
  function applyDate() {
    try {
      validDate(date);
      if (dirty) { Alert.alert("Discard note changes?", "The note is not saved.", [{ text: "Keep editing", style: "cancel" }, { text: "Change date", style: "destructive", onPress: () => { setDirty(false); setNote(null); setDay(date); feedback.setNotice(null); } }]); return; }
      setDay(date); setNote(null); feedback.setNotice(null); feedback.setError(null);
    } catch (error) { feedback.fail(error); }
  }
  return <Screen title="Daily Sales Report" subtitle="Saved sales with web dashboard business-day and credit/tender booking rules."
    refreshing={query.isRefetching || documents.isRefetching} onRefresh={() => { void query.refetch(); void documents.refetch(); void overview.refetch(); }}>
    <Section><Field label="Business date (YYYY-MM-DD)" value={date} onChangeText={setDate} /><Button title="Load day" variant="secondary" disabled={write.busy} onPress={applyDate} /></Section>
    <QueryState query={query} /><QueryState query={documents} /><QueryState query={{ isLoading: overview.isPending, error: overview.error, refetch: overview.refetch }} /><ErrorNotice message={feedback.error ?? write.error} />{feedback.notice && <Label>{feedback.notice}</Label>}
    {overview.data && <KpiGrid>
      <KpiCard featured label="Total sales" value={money(overview.data.sales)} />
      <KpiCard label="Fuel sales" value={money(overview.data.fuel)} icon="water-outline" wash="fuel" />
      <KpiCard label="Lube/Product Sales" value={money(overview.data.shop)} icon="basket-outline" wash="shop" />
      <KpiCard label="Cash collected" value={money(overview.data.cash)} icon="wallet-outline" wash="cash" />
      <KpiCard label="Credit sales" value={money(overview.data.credit)} icon="people-outline" wash="credit" />
    </KpiGrid>}
    {query.data && <><Section title={`${dateLabel(day)} · ${locked ? "Locked" : "Open"}`}><Label muted>Expense/deposit/purchase totals below come from the server day ledger, separate from reconciled sales.</Label></Section>
      <Section title="Cash outflows">{Object.entries(query.data.cash).map(([label, amount]) => <Stat key={label} label={label} value={money(amount)} />)}</Section>
      <Section title="Day shifts">{query.data.shifts.map(s => <RecordCard key={s.id} title={s.label} badge={s.status} subtitle={`Expected ${money(s.expectedCash)} · Declared ${s.declaredCash == null ? "—" : money(s.declaredCash)}`} />)}{!query.data.shifts.length && <Empty text="No shifts on this date." />}</Section>
      <Section title="Day notes"><Field label="DSR note" value={note} multiline editable={managers(user) && !write.busy} onChangeText={v => { setNote(v); setDirty(true); }} />
        {managers(user) && <><Button title="Save note" busy={write.busy} disabled={!documents.data} onPress={() => { void save(locked); }} />
          <Button title={locked ? "Unlock DSR" : "Lock DSR"} variant={locked ? "secondary" : "danger"} busy={write.busy} disabled={!documents.data} onPress={() => Alert.alert(locked ? "Unlock DSR?" : "Lock DSR?", locked ? "Linked closed shift entries will become editable." : "Linked closed shift entries will become read-only.", [{ text: "Cancel", style: "cancel" }, { text: locked ? "Unlock" : "Lock", onPress: () => { void save(!locked); } }])} /></>}
      </Section></>}
  </Screen>;
}

export type DipReading = { id: string; equipmentId: string; equipmentLabel: string; shiftId: string | null; shiftLabel: string | null; at: string; partyName: string; mm: number | null; qty: number; bookQty: number; status: string | null; remarks: string | null; reviewNote: string | null };
export function DipScreen() {
  const { outletId, user } = useSession();
  const tanks = useResource<Equipment[]>(outletId ? scoped("/api/equipment?kind=tank", outletId) : null);
  const readings = useResource<DipReading[]>(outletId ? scoped("/api/readings?kind=dip", outletId) : null);
  const [form, setForm] = useState(false);
  const [selected, setSelected] = useState<DipReading | null>(null);
  const [tankFilter, setTankFilter] = useState("all");
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [range, setRange] = useState({ from: today(), to: today() });
  const feedback = useFeedback();
  const write = useWrite();
  const [review, setReview] = useState("");
  const close = useFormBack(() => { setSelected(null); setReview(""); }, !!review, write.busy, !!selected);
  async function remove() {
    if (!selected) return;
    try {
      await write.save(`/api/readings/${selected.id}`, undefined, "DELETE");
      setSelected(null); setReview("");
    } catch (error) { feedback.fail(error); }
  }
  async function saveReview() {
    if (!selected) return;
    try {
      await write.save(`/api/readings/${selected.id}`, { reviewNote: required(review, "Review reason") }, "PATCH");
      setReview(""); setSelected(null);
    } catch (error) { feedback.fail(error); }
  }
  if (form) return <DipForm tanks={tanks.data ?? []} onBack={() => setForm(false)} />;
  if (selected) return <Screen title={selected.equipmentLabel || "Dip reading"} action={<Button title="Back" variant="secondary" onPress={close} />}>
    <ErrorNotice message={feedback.error ?? write.error} /><Section><Badge label={selected.status || "Recorded"} /><Label>{new Date(selected.at).toLocaleString()} · {selected.partyName}</Label>
      <Stat label="Physical stock" value={`${quantity(selected.qty * 1000)} L`} /><Stat label="Book stock" value={`${quantity(selected.bookQty * 1000)} L`} /><Stat label="Variation" value={`${quantity((selected.qty - selected.bookQty) * 1000)} L`} />
      <Label>Dip {selected.mm == null ? "—" : `${quantity(selected.mm)} mm`} · Shift {selected.shiftLabel || "Unlinked"}</Label><Label>{selected.remarks || "No remarks"}</Label>
    </Section>
    {managers(user) && <Section title="Review"><Label muted>The server supports review notes, not quantity edits. Add a corrected reading rather than overwriting a measurement.</Label>
      <Field label="Review reason" value={review} multiline onChangeText={setReview} /><Button title="Save review" busy={write.busy} onPress={() => { void saveReview(); }} />
      <Button title="Delete reading" variant="danger" busy={write.busy} onPress={() => Alert.alert("Delete dip reading?", "This permanently removes the history entry.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => { void remove(); } }])} /></Section>}
  </Screen>;
  const rows = (readings.data ?? []).filter(r => {
    const date = new Date(r.at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return (tankFilter === "all" || r.equipmentId === tankFilter) && date >= range.from && date <= range.to;
  });
  return <Screen title="Tank dip" action={permitted(user, "tank_dip") ? <Button title="Record dip" disabled={!tanks.data?.length} onPress={() => setForm(true)} /> : undefined}
    refreshing={readings.isRefetching || tanks.isRefetching} onRefresh={() => { void readings.refetch(); void tanks.refetch(); }}>
    <QueryState query={tanks} /><QueryState query={readings} /><ErrorNotice message={feedback.error} />
    <Section title="Live tank stocks">{(tanks.data ?? []).map(t => <RecordCard key={t.id} title={`${t.label} · ${t.productName || "Unassigned fuel"}`} subtitle={`${quantity((t.liveQty ?? 0) * 1000)} / ${quantity((t.capacity ?? 0) * 1000)} L`} />)}</Section>
    <Section title="History filters"><Picker label="Tank" value={tankFilter} options={[{ value: "all", label: "All tanks" }, ...(tanks.data ?? []).map(t => ({ value: t.id, label: t.label }))]} onChange={setTankFilter} />
      <Field label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} /><Field label="To (YYYY-MM-DD)" value={to} onChangeText={setTo} /><Button title="Apply dates" variant="secondary" onPress={() => { try { validDate(from); validDate(to); if (from > to) throw new Error("From must not follow to."); setRange({ from, to }); feedback.setError(null); } catch (error) { feedback.fail(error); } }} /></Section>
    {rows.map(r => <RecordCard key={r.id} title={`${r.equipmentLabel} · ${quantity(r.qty * 1000)} L`} subtitle={`${dateLabel(r.at)} · ${r.partyName} · Difference ${quantity((r.qty - r.bookQty) * 1000)} L`} badge={r.status || "Recorded"} onPress={() => { feedback.setError(null); setSelected(r); }} />)}
    {!readings.isLoading && !rows.length && <Empty text="No dip readings for these filters." />}
  </Screen>;
}
function DipForm({ tanks, onBack }: { tanks: Equipment[]; onBack: () => void }) {
  const { user, outletId } = useSession();
  const [tankId, setTank] = useState(tanks.find(t => t.active !== false)?.id ?? "");
  const [unit, setUnit] = useState("litres");
  const [value, setValue] = useState("");
  const [remarks, setRemarks] = useState("");
  const write = useWrite();
  const feedback = useFeedback();
  const close = useFormBack(onBack, !!value || !!remarks, write.busy);
  const tank = tanks.find(t => t.id === tankId);
  const chart = tank?.dipChart ?? [];
  let litres: number | null = null;
  let mm: number | null = null;
  let conversionError: string | null = null;
  if (value.trim() && Number.isFinite(Number(value))) {
    try {
      litres = unit === "mm" ? interpolateDip(Number(value), chart, "mm") : Number(value);
      mm = unit === "mm" ? Number(value) : chart.length ? Math.round(interpolateDip(litres, chart, "litres")) : null;
    } catch (error) { conversionError = error instanceof Error ? error.message : "Invalid dip."; }
  }
  async function save() {
    try {
      if (!permitted(user, "tank_dip")) throw new Error("Tank dip is not on your permissions.");
      if (!tank || tank.active === false) throw new Error("Choose an active tank.");
      numberInput(value, "Dip reading");
      if (conversionError) throw new Error(conversionError);
      if (litres == null || litres < 0 || !Number.isFinite(litres)) throw new Error("Enter a valid dip reading.");
      if (tank.capacity != null && litres > tank.capacity * 1000) throw new Error("Reading exceeds tank capacity.");
      const qty = litres / 1000;
      const bookQty = tank.liveQty ?? 0;
      await write.save("/api/readings", { outletId, equipmentId: tank.id, kind: "dip", qty, mm, bookQty, status: Math.abs(qty - bookQty) > 0.3 ? "difference" : "normal", remarks: remarks.trim() });
      onBack();
    } catch (error) { feedback.fail(error); }
  }
  return <Screen title="Record tank dip"><ErrorNotice message={feedback.error ?? write.error} />
    <Section><Picker label="Tank" value={tankId} options={tanks.filter(t => t.active !== false).map(t => ({ value: t.id, label: `${t.label} · ${t.productName ?? ""}` }))} onChange={v => { setTank(v); setValue(""); setUnit("litres"); }} />
      <Label>Book stock {quantity((tank?.liveQty ?? 0) * 1000)} L · Capacity {quantity((tank?.capacity ?? 0) * 1000)} L</Label>
      <Picker label="Entry unit" value={unit} options={[{ value: "litres", label: "Litres" }, ...(chart.length ? [{ value: "mm", label: "Millimetres (configured dip chart)" }] : [])]} onChange={v => { setUnit(v); setValue(""); }} />
      <Numeric label={`Physical reading (${unit === "mm" ? "mm" : "L"})`} value={value} onChange={setValue} />
      {conversionError && <ErrorNotice message={conversionError} />}
      {litres != null && <><Stat label="Physical" value={`${quantity(litres)} L`} /><Stat label="Physical less book" value={`${quantity(litres - (tank?.liveQty ?? 0) * 1000)} L`} />{mm != null && <Label>Dip {quantity(mm)} mm</Label>}</>}
      {!chart.length && <Label muted>No configured chart. Enter measured litres directly; no estimated chart is substituted.</Label>}
      <Field label="Remarks" value={remarks} onChangeText={setRemarks} multiline /></Section>
    <FormActions busy={write.busy} close={close} save={() => { void save(); }} title="Save formal reading" />
  </Screen>;
}
