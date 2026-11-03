import React, { useState } from "react";
import { useResource, useWrite } from "../../core/query";
import { dateLabel, money, numberInput, required, validDate } from "../../core/format";
import { Button, Detail, Empty, Field, KpiCard, KpiGrid, Label, RecordCard, Screen, Section, Tabs } from "../../ui";
import { type Capital, type Draft, Form, ResourceStatus, amountField, dateField, newDocument, noteField, options, ready, sum, useFinance, useLocalBack } from "./shared";

export function CapitalScreen() {
  const { path, user, outletId, dealer } = useFinance();
  const capital = useResource<Capital[]>(path("/api/capital"));
  const transactions = useResource<Capital[]>(path("/api/transactions"));
  const write = useWrite();
  const [book, setBook] = useState("capital"), [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Capital | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const canWrite = dealer || user?.role === "accounts_auditor";
  useLocalBack(selected && !draft ? () => setSelected(null) : null);
  if (draft) return <Form title="Record capital" initial={draft} busy={write.busy} onCancel={() => setDraft(null)}
    fields={[{ key: "kind", label: "Entry type", options: options(["investment", "withdrawal", "loan"]) },
      { key: "party", label: "Investor / owner / lender" }, dateField, amountField,
      { key: "mode", label: "Payment mode", options: options(["cash", "bank"]) }, noteField]}
    onSave={async values => {
      await write.save("/api/capital", { outletId, kind: values.kind, party: required(values.party, "Name"),
        docDate: validDate(values.docDate), amount: numberInput(values.amount, "Amount", false), mode: values.mode, note: values.note.trim() });
      setDraft(null);
    }}>{values => <Label muted>{values.kind === "withdrawal" ? "Cash withdrawals reduce the drawer. Bank withdrawals do not." : "This creates a posted capital entry and matching transaction together on the server."}</Label>}</Form>;
  if (selected) return <Screen title={selected.party} action={<Button title="Back" variant="secondary" onPress={() => setSelected(null)} />}>
    <Section><Detail data={{ kind: selected.kind, date: dateLabel(selected.docDate), amount: money(selected.amount), mode: selected.mode,
      status: selected.status, note: selected.note }} /></Section><Label muted>Posted capital is immutable; the API does not expose edit or delete actions.</Label>
  </Screen>;
  const rows = ((book === "capital" ? capital.data : transactions.data) ?? []).filter(row => `${row.party} ${row.kind} ${row.note}`.toLowerCase().includes(search.toLowerCase()));
  return <Screen title="Capital & transactions" refreshing={capital.isFetching || transactions.isFetching}
    onRefresh={() => { void capital.refetch(); void transactions.refetch(); }}
    action={canWrite ? <Button title="Record" onPress={() => setDraft({ ...newDocument(), kind: "investment", party: "" })} /> : undefined}>
    <Tabs value={book} options={options(["capital", "transactions"])} onChange={setBook} />
    <ResourceStatus queries={[capital, transactions]} />
    {ready([capital, transactions]) ? <>
      <KpiGrid>
        <KpiCard label="Owner investment" value={money(sum(capital.data ?? [], row => row.kind === "investment" ? row.amount : 0))} icon="arrow-down-outline" wash="cash" />
        <KpiCard label="Owner withdrawals" value={money(sum(capital.data ?? [], row => row.kind === "withdrawal" ? row.amount : 0))} icon="arrow-up-outline" wash="alert" />
        <KpiCard label="Loans" value={money(sum(capital.data ?? [], row => row.kind === "loan" ? row.amount : 0))} icon="business-outline" wash="upi" />
      </KpiGrid>
      <Field label="Search" value={search} onChangeText={setSearch} />
      {!rows.length ? <Empty /> : rows.map(row => <RecordCard key={row.id} title={row.party}
        subtitle={`${dateLabel(row.docDate)} · ${row.mode}`} badge={row.kind} onPress={() => setSelected(row)}><Label>{money(row.amount)}</Label></RecordCard>)}
    </> : null}
  </Screen>;
}
