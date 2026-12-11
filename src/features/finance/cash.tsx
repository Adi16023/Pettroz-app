import React, { useState } from "react";
import { useResource, useWrite } from "../../core/query";
import type { Shift } from "../../core/types";
import { DENOMINATION_COINS, DENOMINATION_NOTES, DENOMINATIONS } from "../../core/denominations";
import { dateLabel, money, numberInput, today, validDate } from "../../core/format";
import {
  ActionPills, Button, DateField, DateRangeBar, DenominationMark, DeskCard, DeskRow, Detail, Empty,
  ErrorNotice, Field, KpiCard, KpiGrid, Label, QtyStepper, Screen, Section, Stat, SummaryList, useDateRange,
} from "../../ui";
import { type Capital, type Draft, type FinanceDoc, DeleteAction, DocCard, Form, ResourceStatus, amountField, dateField, newDocument, noteField, ready, useDocs, useFinance, useLocalBack } from "./shared";
import { countTotal, drawerSummary, parseCounts } from "./cash-model";

export function CashScreen() {
  const { path, outletId, dealer } = useFinance();
  const docs = useDocs("sale,receipt,adjustment");
  const shifts = useResource<Shift[]>(path("/api/shifts"));
  const capital = useResource<Capital[]>(path("/api/capital"));
  const settings = useResource<{ desk?: { businessDayEnd?: string } }>(path("/api/dealer"));
  const queries = [docs, shifts, capital, settings];
  const write = useWrite();
  const period = useDateRange("today");
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<"opening" | "count" | null>(null);
  useLocalBack(form === "count" ? () => setForm(null) : null);
  const [counts, setCounts] = useState<Draft>({});
  const [countDate, setCountDate] = useState(today());
  const endTime = settings.data?.desk?.businessDayEnd ?? "00:00";
  const summary = ready(queries) ? drawerSummary(shifts.data ?? [], docs.data ?? [], capital.data ?? [], period.from, period.to, endTime) : null;
  const latestCounts = parseCounts(summary?.latestCount?.note);
  const [initial, setInitial] = useState<Draft>(newDocument);
  function showForm(kind: "opening" | "count") {
    setError(null);
    if (kind === "opening") {
      setInitial({ ...newDocument(), docDate: period.to });
      setForm("opening");
      return;
    }
    setCountDate(period.to);
    setCounts({
      ...Object.fromEntries(DENOMINATIONS.map(item => [item.id, String(latestCounts[item.id] ?? 0)])),
      ...(!DENOMINATION_COINS.some(item => Number(latestCounts[item.id]) > 0) && latestCounts.coins
        ? { coins: String(latestCounts.coins) } : {}),
    });
    setForm("count");
  }
  if (form === "opening") return <Form title="Opening cash balance" initial={initial}
    fields={[dateField, amountField, noteField]} busy={write.busy} onCancel={() => setForm(null)} onSave={async draft => {
      const docDate = validDate(draft.docDate);
      const amount = numberInput(draft.amount, "Opening cash", false);
      await write.save("/api/documents", { outletId, kind: "adjustment", category: "opening_cash", status: "approved",
        docDate, amount, net: amount, mode: "cash", note: draft.note.trim() }, "POST", ["documents"]);
      setForm(null);
    }}>{() => <Label muted>Opening cash replaces the carried balance for this date. It is not added to it.</Label>}</Form>;
  if (form === "count") {
    const saveCount = async () => {
      try {
        const docDate = validDate(countDate);
        const payload = Object.fromEntries(DENOMINATIONS.map(item => {
          const value = numberInput(counts[item.id] || "0", item.label);
          if (!Number.isInteger(value) || value > 100000) throw new Error(`${item.label} quantity must be a whole number up to 100000.`);
          return [item.id, value];
        }));
        await write.save("/api/cash-drawer-count", { outletId, date: docDate, counts: payload }, "PUT", ["documents"]);
        setForm(null); setError(null);
      } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save the count."); }
    };
    return <Screen title="Count drawer cash" action={<Button title="Cancel" variant="secondary" onPress={() => setForm(null)} />}>
      <ErrorNotice message={error ?? write.error} />
      <DeskCard>
        <DateField label="Count date" value={countDate} onChange={setCountDate} />
      </DeskCard>
      <DeskCard title="Notes">
        {DENOMINATION_NOTES.map(item => <QtyStepper key={item.id} label={item.label} hint={money(item.value * (Number(counts[item.id]) || 0))}
          value={counts[item.id] ?? "0"} onChange={value => setCounts(previous => ({ ...previous, [item.id]: value }))}
          accessory={<DenominationMark item={item} showLabel={false} />} />)}
      </DeskCard>
      <DeskCard title="Coins">
        {DENOMINATION_COINS.map(item => <QtyStepper key={item.id} label={item.label} hint={money(item.value * (Number(counts[item.id]) || 0))}
          value={counts[item.id] ?? "0"} onChange={value => setCounts(previous => ({ ...previous, [item.id]: value }))}
          accessory={<DenominationMark item={item} showLabel={false} />} />)}
        {counts.coins != null ? <Field label="Legacy coin total" value={counts.coins} keyboardType="decimal-pad"
          onChangeText={value => setCounts(previous => ({ ...previous, coins: value }))} /> : null}
      </DeskCard>
      <Stat label="Counted cash" value={money(countTotal(counts))} />
      <Button title="Save count" busy={write.busy} onPress={() => { void saveCount(); }} />
    </Screen>;
  }
  const openings = (docs.data ?? []).filter(doc => ["opening_cash", "drawer_cash_count"].includes(doc.category ?? "")
    && doc.docDate.slice(0, 10) >= period.from && doc.docDate.slice(0, 10) <= period.to);
  return <Screen title="Cash drawer" subtitle={`Business day starts ${endTime} IST`} refreshing={queries.some(query => query.isFetching)}
    onRefresh={() => queries.forEach(query => { void query.refetch(); })}>
    <DateRangeBar range={period.range} from={period.from} to={period.to} onRange={period.setRange} onFrom={period.setCustomFrom} onTo={period.setCustomTo} />
    <ErrorNotice message={error} />
    <ResourceStatus queries={queries} />
    {summary ? <>
      <KpiGrid>
        <KpiCard label="Opening cash" value={money(summary.cashOpening)} icon="wallet" wash="net" />
        <KpiCard featured label="Cash collected" value={money(summary.cashSales)} icon="banknote" />
        <KpiCard label="Bank deposit" value={money(summary.deposited)} icon="landmark" wash="upi" />
        <KpiCard label="Owner cash withdrawals" value={money(summary.withdrawn)} icon="arrow-up-outline" wash="expense" />
        <KpiCard label="Expected Drawer Total" value={money(summary.systemCash)} hint="Opening + collected − deposits − withdrawals" icon="wallet" wash="net" />
        {summary.latestCount ? <KpiCard label="Drawer Total" value={money(summary.latestCount.net)} icon="wallet" wash="clear"
          trend={{ tone: summary.latestCount.net === summary.systemCash ? "ok" : "warn", label: summary.latestCount.net === summary.systemCash ? "Matched" : `Counted − system ${money(summary.latestCount.net - summary.systemCash)}` }} />
          : <KpiCard label="Drawer Total" value="Not counted" hint="Update denominations to record physical cash" icon="wallet" wash="clear" />}
      </KpiGrid>
      <DeskCard title="Drawer summary">
        <SummaryList rows={[
          { label: "Opening cash", value: money(summary.cashOpening) },
          { label: "Cash collected", value: money(summary.cashSales) },
          { label: "Bank deposits", value: money(summary.deposited) },
          { label: "Cash withdrawals", value: money(summary.withdrawn) },
          { label: "Expected drawer", value: money(summary.systemCash), strong: true },
        ]} footer={{ label: "Counted cash", value: summary.latestCount ? money(summary.latestCount.net) : "Not counted" }} />
      </DeskCard>
      {summary.latestCount ? <DeskCard title="Latest count" hint={dateLabel(summary.latestCount.docDate)}>
        {DENOMINATION_NOTES.map(item => <DeskRow key={item.id} title={item.label} subtitle={`${Number(latestCounts[item.id] || 0)} notes`} amount={money(item.value * Number(latestCounts[item.id] || 0))} />)}
        {DENOMINATION_COINS.map(item => <DeskRow key={item.id} title={item.label} subtitle={`${Number(latestCounts[item.id] || 0)}`} amount={money(item.value * Number(latestCounts[item.id] || 0))} />)}
        {!DENOMINATION_COINS.some(item => Number(latestCounts[item.id]) > 0) && Number(latestCounts.coins) > 0
          ? <Label muted>Legacy coin total {money(Number(latestCounts.coins))}</Label> : null}
      </DeskCard> : null}
      <Label muted>Opening + booked cash sales − deposits − cash withdrawals. Shift totals count once, not again per sale. Expenses and credit collections are not independently subtracted/added in this web drawer calculation. DSR lock never freezes cash totals.</Label>
      {dealer ? <ActionPills actions={[
        { label: "Opening balance", onPress: () => showForm("opening") },
        { label: "Count cash", tone: "secondary", onPress: () => showForm("count") },
      ]} /> : null}
      {!openings.length ? <Empty text="No opening balances or counts in this range." /> : openings.map((doc: FinanceDoc) => <React.Fragment key={doc.id}>
        <DocCard doc={doc} />
        {doc.category === "drawer_cash_count" ? <Section><Detail data={parseCounts(doc.note)} /></Section> : dealer ? <DeleteAction busy={write.busy} onDelete={async reason => {
          await write.save(`/api/documents/${doc.id}`, { reason }, "DELETE", ["documents"]);
        }} /> : null}
      </React.Fragment>)}
    </> : null}
  </Screen>;
}
