import React, { useState } from "react";
import { View } from "react-native";
import { useOperationsBooks } from "./daily-overview";
import { dateSpan, stockPeriod } from "./stock-trend";
import { today, validDate, quantity, money, dateLabel } from "../../core/format";
import { Section, Field, KpiCard, KpiGrid, Picker, Button, ErrorNotice, Label, Stat, RecordCard, Empty, colors } from "../../ui";
import { QueryState, useFeedback } from "./common";

export function StockOverview() {
  const [from, setFrom] = useState(`${today().slice(0, 7)}-01`);
  const [to, setTo] = useState(today());
  const [range, setRange] = useState({ from: `${today().slice(0, 7)}-01`, to: today() });
  const [tank, setTank] = useState("all");
  const [fuel, setFuel] = useState("all");
  const [status, setStatus] = useState("all");
  const books = useOperationsBooks(range.from, range.to);
  const feedback = useFeedback();
  const periods = books.data ? stockPeriod(books.data, range.from, range.to, tank) : [];
  const rows = periods.filter(p => (fuel === "all" || p.product === fuel) && (status === "all" || p.status === status));
  const days = books.data ? dateSpan(range.from, range.to).map(day => {
    const values = stockPeriod(books.data!, day, day, tank).filter(p => fuel === "all" || p.product === fuel);
    const known = values.filter(p => p.status !== "pending" && p.variation != null);
    return { day, sold: values.reduce((sum, p) => sum + p.sold, 0), receipts: values.reduce((sum, p) => sum + p.receipts, 0), known: known.length,
      variation: known.reduce((sum, p) => sum + (p.variation ?? 0), 0) };
  }) : [];
  const max = Math.max(1, ...days.map(d => Math.abs(d.variation)));
  function apply() {
    try {
      validDate(from); validDate(to);
      if (from > to) throw new Error("From date must not follow to date.");
      dateSpan(from, to);
      setRange({ from, to }); feedback.setError(null);
    } catch (error) { feedback.fail(error); }
  }
  return <>
    <Section title="Stock movement & variation"><Field label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} /><Field label="To (YYYY-MM-DD)" value={to} onChangeText={setTo} />
      <Button title="Load trend" variant="secondary" onPress={apply} />
      <Picker label="Tank" value={tank} options={[{ value: "all", label: "All tanks" }, ...(books.data?.equipment ?? []).filter(e => e.kind === "tank").map(e => ({ value: e.id, label: e.label }))]} onChange={setTank} />
      <Picker label="Fuel" value={fuel} options={[{ value: "all", label: "All fuels" }, ...[...new Set(periods.map(p => p.product))].map(p => ({ value: p, label: p }))]} onChange={setFuel} />
      <Picker label="Variation status" value={status} options={[{ value: "all", label: "All" }, ...["pending", "shortage", "excess", "matched"].map(value => ({ value, label: value }))]} onChange={setStatus} />
    </Section>
    <QueryState query={books} /><ErrorNotice message={feedback.error} />
    {books.data && <>
      <KpiGrid>
        <KpiCard label="Sold in range" value={`${quantity(rows.reduce((sum, p) => sum + p.sold, 0))} L`} icon="cart-outline" wash="fuel" />
        <KpiCard label="Restocked in range" value={`${quantity(rows.reduce((sum, p) => sum + p.receipts, 0))} L`} icon="checkmark-done-outline" wash="cash" />
      </KpiGrid>
      {rows.map(p => <Section key={p.tankId} title={`${p.label} · ${p.product}`}>
        <Label>{p.status.toUpperCase()}</Label>{p.warning && <Label muted>{p.warning}</Label>}
        <Label>Opening {quantity(p.opening)} L · Receipts {quantity(p.receipts)} L · Sold {quantity(p.sold)} L</Label>
        <Stat label="Expected closing stock" value={`${quantity(p.expected)} L`} />
        <Stat label="Latest physical stock in period" value={p.actual == null ? "Not recorded" : `${quantity(p.actual)} L`} />
        <Stat label="Physical less expected" value={p.variation == null ? "Unknown" : `${quantity(p.variation)} L`} tone={p.status === "shortage" ? "danger" : "default"} />
        <Label>Weighted cost {money(p.cost)} / L · Variation value {p.impact == null ? "—" : money(p.impact)}{p.status === "pending" ? " (unapproved)" : ""}</Label>
      </Section>)}
      {!rows.length && <Empty text="No tanks match these filters." />}
      <Section title="Daily variation trend"><Label muted>Only days with a non-pending dip contribute to variation. Missing dips are unknown, not zero losses.</Label>
        {days.map(d => <RecordCard key={d.day} title={dateLabel(d.day)} subtitle={`Sold ${quantity(d.sold)} L · Received ${quantity(d.receipts)} L`}>
          <Label>{d.known ? `${quantity(d.variation)} L physical less expected` : "No approved dip"}</Label>
          {d.known > 0 && <View accessibilityLabel={`Variation ${quantity(d.variation)} litres`} style={{ height: 8, width: `${Math.max(1, Math.abs(d.variation) / max * 100)}%`, backgroundColor: d.variation < 0 ? colors.danger : colors.success, borderRadius: 4 }} />}
        </RecordCard>)}
      </Section>
      <Button title="Refresh movements" variant="secondary" busy={books.isFetching} onPress={() => { void books.refetch(); }} />
    </>}
  </>;
}
