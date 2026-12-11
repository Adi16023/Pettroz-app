import React, { useState } from "react";
import { View } from "react-native";
import { useOperationsBooks } from "./daily-overview";
import { dateSpan, stockPeriod } from "./stock-trend";
import { quantity, money, dateLabel } from "../../core/format";
import { DateRangeBar, DeskCard, DeskRow, Empty, ErrorNotice, FilterChips, KpiCard, KpiGrid, Label, Stat, colors, useDateRange } from "../../ui";
import { QueryState, useFeedback } from "./common";

export function StockOverview() {
  const period = useDateRange("month");
  const [tank, setTank] = useState("all");
  const [fuel, setFuel] = useState("all");
  const [status, setStatus] = useState("all");
  const books = useOperationsBooks(period.from, period.to);
  const feedback = useFeedback();
  const periods = books.data ? stockPeriod(books.data, period.from, period.to, tank) : [];
  const rows = periods.filter(p => (fuel === "all" || p.product === fuel) && (status === "all" || p.status === status));
  let spanError: string | null = null;
  try { dateSpan(period.from, period.to); } catch (error) { spanError = error instanceof Error ? error.message : "Choose a shorter range."; }
  const days = books.data && !spanError ? dateSpan(period.from, period.to).map(day => {
    const values = stockPeriod(books.data!, day, day, tank).filter(p => fuel === "all" || p.product === fuel);
    const known = values.filter(p => p.status !== "pending" && p.variation != null);
    return { day, sold: values.reduce((sum, p) => sum + p.sold, 0), receipts: values.reduce((sum, p) => sum + p.receipts, 0), known: known.length,
      variation: known.reduce((sum, p) => sum + (p.variation ?? 0), 0) };
  }) : [];
  const max = Math.max(1, ...days.map(d => Math.abs(d.variation)));
  const fuels = [...new Set(periods.map(p => p.product))];
  return <>
    <DeskCard title="Stock movement & variation">
      <DateRangeBar range={period.range} from={period.from} to={period.to} onRange={period.setRange} onFrom={period.setCustomFrom} onTo={period.setCustomTo} />
      <FilterChips value={tank} onChange={setTank} options={[{ value: "all", label: "All tanks" }, ...(books.data?.equipment ?? []).filter(e => e.kind === "tank").map(e => ({ value: e.id, label: e.label }))]} />
      <FilterChips value={fuel} onChange={setFuel} options={[{ value: "all", label: "All fuels" }, ...fuels.map(p => ({ value: p, label: p }))]} />
      <FilterChips value={status} onChange={setStatus} options={[{ value: "all", label: "All" }, ...["pending", "shortage", "excess", "matched"].map(value => ({ value, label: value }))]} />
    </DeskCard>
    <QueryState query={books} /><ErrorNotice message={spanError ?? feedback.error} />
    {books.data && !spanError ? <>
      <KpiGrid>
        <KpiCard label="Sold in range" value={`${quantity(rows.reduce((sum, p) => sum + p.sold, 0))} L`} icon="shopping-cart" wash="fuel" />
        <KpiCard label="Restocked in range" value={`${quantity(rows.reduce((sum, p) => sum + p.receipts, 0))} L`} icon="package-check" wash="cash" />
      </KpiGrid>
      {rows.map(p => <DeskCard key={p.tankId} title={`${p.label} · ${p.product}`} hint={p.status.toUpperCase()}>
        {p.warning ? <Label muted>{p.warning}</Label> : null}
        <Label>Opening {quantity(p.opening)} L · Receipts {quantity(p.receipts)} L · Sold {quantity(p.sold)} L</Label>
        <Stat label="Expected closing stock" value={`${quantity(p.expected)} L`} />
        <Stat label="Latest physical stock in period" value={p.actual == null ? "Not recorded" : `${quantity(p.actual)} L`} />
        <Stat label="Physical less expected" value={p.variation == null ? "Unknown" : `${quantity(p.variation)} L`} tone={p.status === "shortage" ? "danger" : "default"} />
        <Label>Weighted cost {money(p.cost)} / L · Variation value {p.impact == null ? "—" : money(p.impact)}{p.status === "pending" ? " (unapproved)" : ""}</Label>
      </DeskCard>)}
      {!rows.length && <Empty text="No tanks match these filters." />}
      <DeskCard title="Daily variation trend" hint="Only days with a non-pending dip contribute to variation. Missing dips are unknown, not zero losses.">
        {days.map(d => <DeskRow key={d.day} title={dateLabel(d.day)} subtitle={`Sold ${quantity(d.sold)} L · Received ${quantity(d.receipts)} L`}
          amount={d.known ? `${quantity(d.variation)} L` : "No approved dip"}>
          {d.known > 0 ? <View accessibilityLabel={`Variation ${quantity(d.variation)} litres`} style={{ height: 8, width: `${Math.max(1, Math.abs(d.variation) / max * 100)}%`, backgroundColor: d.variation < 0 ? colors.danger : colors.success, borderRadius: 4 }} /> : null}
        </DeskRow>)}
      </DeskCard>
    </> : null}
  </>;
}
