import React, { useEffect, useMemo, useState } from "react";
import { Alert } from "react-native";
import { useIsFocused } from "expo-router/react-navigation";
import { scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { money, quantity, today, validDate, required, numberInput, dateLabel } from "../../core/format";
import type { Equipment, Document, Shift } from "../../core/types";
import { stockKl } from "../finance/fuel-stock";
import {
  DateField, DateRangeBar, DeskCard, DeskRow, Empty, ErrorNotice, Field, FilterChips, InfoRows,
  KpiCard, KpiGrid, Label, Button, Picker, Screen, Section, Stat, SummaryList, useDateRange,
} from "../../ui";
import { FormActions, Numeric, QueryState, managers, permitted, useDirtyGuard, useFeedback, useFormBack } from "./common";
import { interpolateDip } from "./dip-model";
import { useDailyOverview, useOperationsBooks } from "./daily-overview";
import { buildFuelSummaryRows } from "./dsr-fuel";

type Dsr = { date: string; locked: boolean; collection: Record<string, number>; cash: Record<string, number>; shifts: Shift[] };
const FUEL_RANGES = [
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 days" },
  { id: "custom", label: "Custom" },
] as const;
export function DsrScreen() {
  const { outletId, user } = useSession();
  const [date, setDate] = useState(today());
  const [day, setDay] = useState(today());
  const [fuelRange, setFuelRange] = useState<(typeof FUEL_RANGES)[number]["id"]>("today");
  const [fuelFrom, setFuelFrom] = useState(today());
  const [fuelTo, setFuelTo] = useState(today());
  const query = useResource<Dsr>(outletId ? scoped(`/api/dsr?date=${day}`, outletId) : null);
  const overview = useDailyOverview(day);
  const documents = useResource<Document[]>(outletId ? scoped(`/api/documents?kind=dsr&from=${day}&to=${day}`, outletId) : null);
  const fuelBounds = useMemo(() => {
    if (fuelRange === "today" || day === today()) return { from: day, to: day };
    if (fuelRange === "7d") {
      const end = new Date(`${day}T12:00:00`);
      const start = new Date(end);
      start.setDate(start.getDate() - 6);
      const key = (value: Date) => value.toISOString().slice(0, 10);
      return { from: key(start), to: key(end) };
    }
    return { from: fuelFrom <= fuelTo ? fuelFrom : fuelTo, to: fuelFrom <= fuelTo ? fuelTo : fuelFrom };
  }, [fuelRange, day, fuelFrom, fuelTo]);
  const books = useOperationsBooks(fuelBounds.from, fuelBounds.to);
  const fuelRows = useMemo(() => {
    if (!books.data) return [];
    const nozzles = books.data.equipment.filter(item => item.kind === "nozzle").map(item => ({
      id: item.id, label: item.label, fuel: item.productName || "",
    }));
    return buildFuelSummaryRows({
      from: fuelBounds.from, to: fuelBounds.to,
      shifts: books.data.shifts, sales: books.data.sales, readings: books.data.readings,
      nozzles, fuelProducts: books.data.products.map(product => ({ name: product.name, sellingPrice: product.sellingPrice })),
      cutoff: books.data.cutoff,
    });
  }, [books.data, fuelBounds]);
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
  function applyDate(next: string) {
    setDate(next);
    try {
      validDate(next);
      if (dirty) { Alert.alert("Discard note changes?", "The note is not saved.", [{ text: "Keep editing", style: "cancel" }, { text: "Change date", style: "destructive", onPress: () => { setDirty(false); setNote(null); setDay(next); setFuelRange(next === today() ? "today" : "custom"); setFuelFrom(next); setFuelTo(next); feedback.setNotice(null); } }]); return; }
      setDay(next); setNote(null); setFuelRange(next === today() ? "today" : "custom"); setFuelFrom(next); setFuelTo(next); feedback.setNotice(null); feedback.setError(null);
    } catch (error) { feedback.fail(error); }
  }
  return <Screen title="Daily Sales Report" subtitle={`${dateLabel(day)} · ${locked ? "Locked" : "Open"}`}
    refreshing={query.isRefetching || documents.isRefetching || books.isRefetching} onRefresh={() => { void query.refetch(); void documents.refetch(); void overview.refetch(); void books.refetch(); }}>
    <DateField label="Business date" value={date} onChange={applyDate} />
    <QueryState query={query} /><QueryState query={documents} /><QueryState query={{ isPending: overview.isPending, error: overview.error, refetch: overview.refetch }} /><ErrorNotice message={feedback.error ?? write.error} />{feedback.notice && <Label>{feedback.notice}</Label>}
    {overview.data ? <>
      <KpiGrid>
        <KpiCard featured label="Total sales" value={money(overview.data.sales)} icon="fuel" />
        <KpiCard label="Fuel sales" value={money(overview.data.fuel)} icon="droplets" wash="fuel" />
        <KpiCard label="Lube/Product Sales" value={money(overview.data.shop)} icon="shopping-bag" wash="shop" />
      </KpiGrid>
      <KpiGrid>
        <KpiCard label="Cash collected" value={money(overview.data.cash)} icon="wallet" wash="cash" span="half" />
        <KpiCard label="Credit sales" value={money(overview.data.credit)} icon="users" wash="credit" span="half" />
      </KpiGrid>
    </> : null}
    <DeskCard title="Fuel summary" hint={`${fuelRows.length} gun readings`}>
      <FilterChips value={fuelRange} options={FUEL_RANGES.map(item => ({ value: item.id, label: item.label }))} onChange={value => setFuelRange(value as typeof fuelRange)} />
      {fuelRange === "custom" ? <><DateField label="From" value={fuelFrom} onChange={setFuelFrom} /><DateField label="To" value={fuelTo} onChange={setFuelTo} /></> : null}
      <QueryState query={{ isPending: books.isPending, error: books.error, refetch: books.refetch }} />
      {fuelRows.map(row => <DeskRow key={row.id} title={`${row.gun} · ${row.shift}`} subtitle={`${row.day} · ${row.staff}`}
        meta={`Open ${quantity(row.opening)} → Close ${quantity(row.closing)} · Test ${quantity(row.testing)}`}
        amount={money(row.amount)}>
        <Label muted>{quantity(row.litres)} L × {money(row.rate)}</Label>
      </DeskRow>)}
      {!books.isPending && !fuelRows.length ? <Empty text="No gun readings for this range." /> : null}
      {fuelRows.length ? <SummaryList rows={[{ label: "Fuel litres", value: `${quantity(fuelRows.reduce((n, row) => n + row.litres, 0))} L` }]}
        footer={{ label: "Fuel amount", value: money(fuelRows.reduce((n, row) => n + row.amount, 0)) }} /> : null}
    </DeskCard>
    {query.data ? <>
      <Label muted>Expense/deposit/purchase totals below come from the server day ledger, separate from reconciled sales. Locking makes closed shifts view-only.</Label>
      {query.data.collection && Object.keys(query.data.collection).length ? <DeskCard title="Collections">
        <SummaryList rows={Object.entries(query.data.collection).map(([label, amount]) => ({ label: label.replace(/_/g, " "), value: money(amount) }))} />
      </DeskCard> : null}
      <DeskCard title="Cash outflows">
        <SummaryList rows={Object.entries(query.data.cash).map(([label, amount]) => ({ label: label.replace(/_/g, " "), value: money(amount) }))} />
      </DeskCard>
      <DeskCard title="Day shifts">
        {query.data.shifts.map(s => <DeskRow key={s.id} title={s.label} badge={s.status} subtitle={`Expected ${money(s.expectedCash)} · Declared ${s.declaredCash == null ? "—" : money(s.declaredCash)}`} amount={money(s.declaredCash ?? s.expectedCash)} />)}
        {!query.data.shifts.length ? <Empty text="No shifts on this date." /> : null}
      </DeskCard>
      <DeskCard title="Day notes">
        <Field label="DSR note" value={note} multiline editable={managers(user) && !write.busy} onChangeText={v => { setNote(v); setDirty(true); }} />
        {managers(user) ? <><Button title="Save note" busy={write.busy} disabled={!documents.data} onPress={() => { void save(locked); }} />
          <Button title={locked ? "Unlock DSR" : "Lock DSR"} variant={locked ? "secondary" : "danger"} busy={write.busy} disabled={!documents.data} onPress={() => Alert.alert(locked ? "Unlock DSR?" : "Lock DSR?", locked ? "Linked closed shift entries will become editable." : "Linked closed shift entries will become read-only.", [{ text: "Cancel", style: "cancel" }, { text: locked ? "Unlock" : "Lock", onPress: () => { void save(!locked); } }])} /></> : null}
      </DeskCard>
    </> : null}
  </Screen>;
}

export type DipReading = { id: string; equipmentId: string; equipmentLabel: string; shiftId: string | null; shiftLabel: string | null; at: string; partyName: string; mm: number | null; qty: number; bookQty: number; status: string | null; remarks: string | null; reviewNote: string | null };
export function DipScreen() {
  const { outletId, user } = useSession();
  const focused = useIsFocused();
  // live_qty moves on purchase/sale/dip — always re-pull tanks when Dip opens (web volatile tanks parity).
  const tanks = useResource<Equipment[]>(outletId ? scoped("/api/equipment?kind=tank", outletId) : null, {
    staleTime: 0,
    refetchOnMount: "always",
  });
  const readings = useResource<DipReading[]>(outletId ? scoped("/api/readings?kind=dip", outletId) : null, {
    staleTime: 0,
    refetchOnMount: "always",
  });
  useEffect(() => {
    if (!focused) return;
    void tanks.refetch();
    // Force book-stock refresh on every Dip visit; ignore tanks identity churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused]);
  const [form, setForm] = useState(false);
  const [selected, setSelected] = useState<DipReading | null>(null);
  const [tankFilter, setTankFilter] = useState("all");
  const period = useDateRange("today");
  const feedback = useFeedback();
  const write = useWrite();
  const [review, setReview] = useState("");
  useFormBack(() => { setSelected(null); setReview(""); }, !!review, write.busy, !!selected);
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
  const tankList = (tanks.data ?? []).map(tank => ({
    ...tank,
    liveKl: stockKl(tank.liveQty),
    capacityKl: stockKl(tank.capacity),
  }));
  const book = tankList.reduce((n, tank) => n + tank.liveKl, 0);
  const latestByTank = new Map<string, DipReading>();
  for (const reading of readings.data ?? []) {
    if ((reading.status ?? "").toLowerCase() === "rejected") continue;
    const prior = latestByTank.get(reading.equipmentId);
    if (!prior || prior.at < reading.at) latestByTank.set(reading.equipmentId, reading);
  }
  const latestCompleted = [...latestByTank.values()];
  const physical = latestCompleted.reduce((n, row) => n + stockKl(row.qty), 0);
  const diff = latestCompleted.reduce((n, row) => {
    const tank = tankList.find(item => item.id === row.equipmentId);
    return n + (stockKl(row.qty) - (tank?.liveKl ?? stockKl(row.bookQty)));
  }, 0);
  if (form) return <DipForm tanks={tankList} onBack={() => setForm(false)} />;
  if (selected) {
    const liveBook = tankList.find(tank => tank.id === selected.equipmentId)?.liveKl ?? stockKl(selected.bookQty);
    return <Screen title={selected.equipmentLabel || "Dip reading"}>
    <ErrorNotice message={feedback.error ?? write.error} />
    <DeskCard title={selected.status || "Recorded"} hint={`${new Date(selected.at).toLocaleString()} · ${selected.partyName}`}>
      <InfoRows rows={[
        { label: "Physical stock", value: `${quantity(stockKl(selected.qty) * 1000)} L` },
        { label: "Book stock", value: `${quantity(liveBook * 1000)} L` },
        { label: "Variation", value: `${quantity((stockKl(selected.qty) - liveBook) * 1000)} L` },
        { label: "Dip", value: selected.mm == null ? "—" : `${quantity(selected.mm)} mm` },
        { label: "Shift", value: selected.shiftLabel || "Unlinked" },
        { label: "Remarks", value: selected.remarks || "No remarks" },
      ]} />
    </DeskCard>
    {managers(user) && <Section title="Review"><Label muted>The server supports review notes, not quantity edits. Add a corrected reading rather than overwriting a measurement.</Label>
      <Field label="Review reason" value={review} multiline onChangeText={setReview} /><Button title="Save review" busy={write.busy} onPress={() => { void saveReview(); }} />
      <Button title="Delete reading" variant="danger" busy={write.busy} onPress={() => Alert.alert("Delete dip reading?", "This permanently removes the history entry.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => { void remove(); } }])} /></Section>}
  </Screen>;
  }
  const rows = (readings.data ?? []).filter(r => {
    const date = new Date(r.at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return (tankFilter === "all" || r.equipmentId === tankFilter) && date >= period.from && date <= period.to;
  });
  return <Screen title="Tank dip" action={permitted(user, "tank_dip") ? <Button title="Record dip" disabled={!tankList.length} onPress={() => setForm(true)} /> : undefined}
    refreshing={readings.isRefetching || tanks.isRefetching} onRefresh={() => { void readings.refetch(); void tanks.refetch(); }}>
    <QueryState query={tanks} /><QueryState query={readings} /><ErrorNotice message={feedback.error} />
    <KpiGrid>
      <KpiCard featured label="Total tanks" value={String(tankList.length)} icon="ruler" />
      <KpiCard label="Book stock" value={`${quantity(book)} KL`} hint="Same live qty as Dashboard" icon="clipboard-list" wash="shop" />
      <KpiCard label="Physical stock" value={`${quantity(physical)} KL`} icon="droplets" wash="fuel" />
      <KpiCard label="Stock difference" value={`${quantity(diff)} KL`} icon="scale" wash="alert" />
    </KpiGrid>
    <DeskCard title="Live tank stocks">{tankList.map(t => <DeskRow key={t.id} title={`${t.label} · ${t.productName || "Unassigned fuel"}`}
      subtitle={`${quantity(t.liveKl * 1000)} / ${quantity(t.capacityKl * 1000)} L`}
      amount={t.capacityKl > 0 ? `${Math.round((t.liveKl / t.capacityKl) * 100)}%` : undefined} />)}</DeskCard>
    <DeskCard title="History">
      <FilterChips value={tankFilter} onChange={setTankFilter} options={[{ value: "all", label: "All tanks" }, ...tankList.map(t => ({ value: t.id, label: t.label }))]} />
      <DateRangeBar range={period.range} from={period.from} to={period.to} onRange={period.setRange} onFrom={period.setCustomFrom} onTo={period.setCustomTo} />
    </DeskCard>
    {rows.map(r => {
      const liveBook = tankList.find(tank => tank.id === r.equipmentId)?.liveKl ?? stockKl(r.bookQty);
      return <DeskRow key={r.id} title={r.equipmentLabel} subtitle={`${dateLabel(r.at)} · ${r.partyName}`}
        meta={`Difference ${quantity((stockKl(r.qty) - liveBook) * 1000)} L`} amount={`${quantity(stockKl(r.qty) * 1000)} L`}
        badge={r.status || "Recorded"} onPress={() => { feedback.setError(null); setSelected(r); }} />;
    })}
    {!readings.isLoading && !rows.length && <Empty text="No dip readings for these filters." />}
  </Screen>;
}
function DipForm({ tanks, onBack }: { tanks: (Equipment & { liveKl?: number; capacityKl?: number })[]; onBack: () => void }) {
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
  const liveKl = tank?.liveKl ?? stockKl(tank?.liveQty);
  const capacityKl = tank?.capacityKl ?? stockKl(tank?.capacity);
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
      if (capacityKl > 0 && litres > capacityKl * 1000) throw new Error("Reading exceeds tank capacity.");
      const qty = litres / 1000;
      const bookQty = tank.liveKl ?? stockKl(tank.liveQty);
      await write.save("/api/readings", { outletId, equipmentId: tank.id, kind: "dip", qty, mm, bookQty, status: Math.abs(qty - bookQty) > 0.3 ? "difference" : "normal", remarks: remarks.trim() }, "POST", ["readings", "fuel-stock"]);
      onBack();
    } catch (error) { feedback.fail(error); }
  }
  return <Screen title="Record tank dip"><ErrorNotice message={feedback.error ?? write.error} />
    <DeskCard><Picker label="Tank" value={tankId} options={tanks.filter(t => t.active !== false).map(t => ({ value: t.id, label: `${t.label} · ${t.productName ?? ""}` }))} onChange={v => { setTank(v); setValue(""); setUnit("litres"); }} />
      <Label>Book stock {quantity(liveKl * 1000)} L · Capacity {quantity(capacityKl * 1000)} L</Label>
      <Picker label="Entry unit" value={unit} options={[{ value: "litres", label: "Litres" }, ...(chart.length ? [{ value: "mm", label: "Millimetres (configured dip chart)" }] : [])]} onChange={v => { setUnit(v); setValue(""); }} />
      <Numeric label={`Physical reading (${unit === "mm" ? "mm" : "L"})`} value={value} onChange={setValue} />
      {conversionError && <ErrorNotice message={conversionError} />}
      {litres != null && <><Stat label="Physical" value={`${quantity(litres)} L`} /><Stat label="Physical less book" value={`${quantity(litres - liveKl * 1000)} L`} />{mm != null && <Label>Dip {quantity(mm)} mm</Label>}</>}
      {!chart.length && <Label muted>No configured chart. Enter measured litres directly; no estimated chart is substituted.</Label>}
      <Field label="Remarks" value={remarks} onChangeText={setRemarks} multiline /></DeskCard>
    <FormActions busy={write.busy} close={close} save={() => { void save(); }} title="Save formal reading" />
  </Screen>;
}
