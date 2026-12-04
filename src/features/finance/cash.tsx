import React, { useState } from "react";
import { useResource, useWrite } from "../../core/query";
import type { Shift } from "../../core/types";
import { DENOMINATION_COINS, DENOMINATION_NOTES, DENOMINATIONS } from "../../core/denominations";
import { money, numberInput, today, validDate } from "../../core/format";
import { Button, DenominationMark, Detail, ErrorNotice, Field, KpiCard, KpiGrid, Label, Row, Screen, Section, Stat } from "../../ui";
import { type Capital, type Draft, type FinanceDoc, DeleteAction, DocCard, Form, ResourceStatus, amountField, dateField, newDocument, noteField, ready, useDocs, useFinance } from "./shared";
import { countTotal, drawerSummary, parseCounts } from "./cash-model";

export function CashScreen() {
  const { path, outletId, dealer } = useFinance();
  const docs = useDocs("sale,receipt,adjustment");
  const shifts = useResource<Shift[]>(path("/api/shifts"));
  const capital = useResource<Capital[]>(path("/api/capital"));
  const settings = useResource<{ desk?: { businessDayEnd?: string } }>(path("/api/dealer"));
  const queries = [docs, shifts, capital, settings];
  const write = useWrite();
  const [range, setRange] = useState({ from: today(), to: today() });
  const [from, setFrom] = useState(range.from), [to, setTo] = useState(range.to);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<"opening" | "count" | null>(null);
  const endTime = settings.data?.desk?.businessDayEnd ?? "00:00";
  const summary = ready(queries) ? drawerSummary(shifts.data ?? [], docs.data ?? [], capital.data ?? [], range.from, range.to, endTime) : null;
  const latestCounts = parseCounts(summary?.latestCount?.note);
  const [initial, setInitial] = useState<Draft>(newDocument);
  function showForm(kind: "opening" | "count") {
    setInitial(kind === "opening" ? { ...newDocument(), docDate: range.to } : {
      docDate: range.to,
      ...Object.fromEntries(DENOMINATIONS.map(item => [item.id, String(latestCounts[item.id] ?? 0)])),
      ...(!DENOMINATION_COINS.some(item => Number(latestCounts[item.id]) > 0) && latestCounts.coins
        ? { coins: String(latestCounts.coins) } : {}),
    }); setForm(kind);
  }
  if (form) return <Form title={form === "opening" ? "Opening cash balance" : "Count drawer cash"} initial={initial}
    fields={form === "opening" ? [dateField, amountField, noteField] : [
      dateField,
      ...DENOMINATION_NOTES.map(item => ({ key: item.id, label: `${item.label} notes — quantity`, numeric: true })),
      ...DENOMINATION_COINS.map(item => ({ key: item.id, label: `${item.label} — quantity`, numeric: true })),
    ]} busy={write.busy} onCancel={() => setForm(null)} onSave={async draft => {
      const docDate = validDate(draft.docDate);
      if (form === "opening") {
        const amount = numberInput(draft.amount, "Opening cash", false);
        await write.save("/api/documents", { outletId, kind: "adjustment", category: "opening_cash", status: "approved",
          docDate, amount, net: amount, mode: "cash", note: draft.note.trim() }, "POST", ["documents"]);
      } else {
        const counts = Object.fromEntries(DENOMINATIONS.map(item => {
          const value = numberInput(draft[item.id] || "0", item.label);
          if (!Number.isInteger(value) || value > 100000) throw new Error(`${item.label} quantity must be a whole number up to 100000.`);
          return [item.id, value];
        }));
        await write.save("/api/cash-drawer-count", { outletId, date: docDate, counts }, "PUT", ["documents"]);
      }
      setForm(null);
    }}>{draft => form === "count" ? <Stat label="Counted cash" value={money(countTotal(draft))} /> : <Label muted>Opening cash replaces the carried balance for this date. It is not added to it.</Label>}</Form>;
  const openings = (docs.data ?? []).filter(doc => ["opening_cash", "drawer_cash_count"].includes(doc.category ?? "")
    && doc.docDate.slice(0, 10) >= range.from && doc.docDate.slice(0, 10) <= range.to);
  return <Screen title="Cash drawer" subtitle={`Business day starts ${endTime} IST`} refreshing={queries.some(query => query.isFetching)}
    onRefresh={() => queries.forEach(query => { void query.refetch(); })}>
    <Section><Field label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} />
      <Field label="To (YYYY-MM-DD)" value={to} onChangeText={setTo} />
      <ErrorNotice message={error} /><Button title="Apply dates" variant="secondary" onPress={() => {
        try { validDate(from); validDate(to); if (from > to) throw new Error("From date must not be after To date.");
          if ((Date.parse(to) - Date.parse(from)) / 86400000 > 3660) throw new Error("Select at most ten years.");
          setRange({ from, to }); setError(null);
        } catch (failure) { setError((failure as Error).message); }
      }} /></Section>
    <ResourceStatus queries={queries} />
    {summary ? <><KpiGrid>
      <KpiCard label="Opening cash" value={money(summary.cashOpening)} icon="wallet" wash="net" />
      <KpiCard featured label="Cash collected" value={money(summary.cashSales)} icon="banknote" />
      <KpiCard label="Bank deposit" value={money(summary.deposited)} icon="landmark" wash="upi" />
      <KpiCard label="Owner cash withdrawals" value={money(summary.withdrawn)} icon="arrow-up-outline" wash="expense" />
      <KpiCard label="Expected Drawer Total" value={money(summary.systemCash)} hint="Opening + collected − deposits − withdrawals" icon="wallet" wash="net" />
      {summary.latestCount ? <KpiCard label="Drawer Total" value={money(summary.latestCount.net)} icon="wallet" wash="clear"
        trend={{ tone: summary.latestCount.net === summary.systemCash ? "ok" : "warn", label: summary.latestCount.net === summary.systemCash ? "Matched" : `Counted − system ${money(summary.latestCount.net - summary.systemCash)}` }} />
        : <KpiCard label="Drawer Total" value="Not counted" hint="Update denominations to record physical cash" icon="wallet" wash="clear" />}
    </KpiGrid>
      {summary.latestCount ? <Section title="Latest count">
        {DENOMINATION_NOTES.map(item => <Row key={item.id}><DenominationMark item={item} /><Label>{Number(latestCounts[item.id] || 0)} · {money(item.value * Number(latestCounts[item.id] || 0))}</Label></Row>)}
        {DENOMINATION_COINS.map(item => <Row key={item.id}><DenominationMark item={item} /><Label>{Number(latestCounts[item.id] || 0)} · {money(item.value * Number(latestCounts[item.id] || 0))}</Label></Row>)}
        {!DENOMINATION_COINS.some(item => Number(latestCounts[item.id]) > 0) && Number(latestCounts.coins) > 0
          ? <Label muted>Legacy coin total {money(Number(latestCounts.coins))}</Label> : null}
      </Section> : null}
      <Section><Label muted>Opening + booked cash sales − deposits − cash withdrawals. Shift totals count once, not again per sale. Expenses and credit collections are not independently subtracted/added in this web drawer calculation. DSR lock never freezes cash totals.</Label></Section>
      {dealer ? <Row><Button title="Opening balance" onPress={() => showForm("opening")} /><Button title="Count cash" variant="secondary" onPress={() => showForm("count")} /></Row> : null}
      {openings.map((doc: FinanceDoc) => <React.Fragment key={doc.id}><DocCard doc={doc} />
        {doc.category === "drawer_cash_count" ? <Section><Detail data={parseCounts(doc.note)} /></Section> : dealer ? <DeleteAction busy={write.busy} onDelete={async reason => {
          await write.save(`/api/documents/${doc.id}`, { reason }, "DELETE", ["documents"]);
        }} /> : null}
      </React.Fragment>)}
    </> : null}
  </Screen>;
}
