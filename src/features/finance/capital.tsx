import React, { useState } from "react";
import { useResource, useWrite } from "../../core/query";
import { dateLabel, money, numberInput, required, validDate } from "../../core/format";
import { Button, DeskCard, DeskRow, DeskSearch, Empty, FilterChips, InfoRows, KpiCard, KpiGrid, Label, Screen } from "../../ui";
import { type Capital, type Draft, Form, ResourceStatus, amountField, dateField, newDocument, noteField, options, ready, round2, sum, useDocs, useFinance, useLocalBack } from "./shared";
import { unpackPurchaseNote } from "./purchase-model";

export function CapitalScreen() {
  const { path, user, outletId, dealer } = useFinance();
  const capital = useResource<Capital[]>(path("/api/capital"));
  const transactions = useResource<Capital[]>(path("/api/transactions"));
  const deposits = useDocs("receipt,transfer");
  const purchases = useDocs("purchase");
  const write = useWrite();
  const [book, setBook] = useState("capital"), [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Capital | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const canWrite = dealer || user?.role === "accounts_auditor";
  useLocalBack(selected && !draft ? () => setSelected(null) : null);
  const entries = capital.data ?? [];
  const invested = sum(entries, row => row.kind === "investment" ? row.amount : 0);
  const withdrawn = sum(entries, row => row.kind === "withdrawal" ? row.amount : 0);
  const loanBorrowed = sum(entries, row => row.kind === "loan" ? row.amount : 0);
  const loanRepaid = sum(entries, row => row.kind === "loan_repayment" ? row.amount : 0);
  const loansOutstanding = Math.max(0, round2(loanBorrowed - loanRepaid));
  const bankDeposits = (deposits.data ?? []).filter(doc => doc.category === "cash_deposit").reduce((n, doc) => n + doc.net, 0);
  const bankTransfers = (deposits.data ?? []).filter(doc => doc.kind === "transfer").reduce((n, doc) => n + doc.net, 0);
  const bankFuelPaid = (purchases.data ?? []).filter(doc => {
    const note = unpackPurchaseNote(doc.note);
    return (note.pay || doc.mode || "").toLowerCase() === "bank";
  }).reduce((n, doc) => n + doc.net, 0);
  const bankBalance = round2(bankDeposits - bankTransfers - bankFuelPaid);
  if (draft) return <Form title="Record capital" initial={draft} busy={write.busy} onCancel={() => setDraft(null)}
    fields={[{ key: "kind", label: "Entry type", options: [
      { label: "Investment", value: "investment" },
      { label: "Withdrawal", value: "withdrawal" },
      { label: "Loan borrowed", value: "loan" },
      { label: "Loan repayment", value: "loan_repayment" },
    ] },
      { key: "party", label: "Investor / owner / lender" }, dateField, amountField,
      { key: "mode", label: "Payment mode", options: options(["cash", "bank"]) }, noteField]}
    onSave={async values => {
      await write.save("/api/capital", { outletId, kind: values.kind, party: required(values.party, "Name"),
        docDate: validDate(values.docDate), amount: numberInput(values.amount, "Amount", false), mode: values.mode, note: values.note.trim() },
      "POST", ["capital", "documents"]);
      setDraft(null);
    }}>{values => <Label muted>{
      values.kind === "withdrawal" ? "Cash withdrawals reduce the drawer. Bank withdrawals do not."
        : values.kind === "loan_repayment" ? "Money paid back on a loan. This reduces what you still owe."
          : values.kind === "loan" ? "Money borrowed for the pump. This is a loan to repay, not income."
            : "This creates a posted capital entry and matching transaction together on the server."
    }</Label>}</Form>;
  if (selected) return <Screen title={selected.party}>
    <DeskCard><InfoRows rows={[
      { label: "Kind", value: selected.kind.replace(/_/g, " ") }, { label: "Date", value: dateLabel(selected.docDate) },
      { label: "Amount", value: money(selected.amount) }, { label: "Mode", value: selected.mode },
      { label: "Status", value: selected.status }, { label: "Note", value: selected.note },
    ]} /></DeskCard>
    <Label muted>Posted capital is immutable; the API does not expose edit or delete actions.</Label>
  </Screen>;
  const rows = ((book === "capital" ? capital.data : transactions.data) ?? []).filter(row => `${row.party} ${row.kind} ${row.note}`.toLowerCase().includes(search.toLowerCase()));
  return <Screen title="Capital & transactions" refreshing={capital.isFetching || transactions.isFetching || deposits.isFetching || purchases.isFetching}
    onRefresh={() => { void capital.refetch(); void transactions.refetch(); void deposits.refetch(); void purchases.refetch(); }}
    action={canWrite ? <Button title="Record" onPress={() => setDraft({ ...newDocument(), kind: "investment", party: "" })} /> : undefined}>
    <FilterChips value={book} onChange={setBook} options={[{ value: "capital", label: "Capital" }, { value: "transactions", label: "Transactions" }]} />
    <ResourceStatus queries={[capital, transactions, deposits, purchases]} />
    {ready([capital, transactions, deposits, purchases]) ? <>
      <KpiGrid>
        <KpiCard label="Owner investment" value={money(invested)} icon="arrow-down-outline" wash="cash" />
        <KpiCard label="Owner withdrawals" value={money(withdrawn)} icon="arrow-up-outline" wash="alert" />
        <KpiCard label="Loans outstanding" value={money(loansOutstanding)} hint={loanRepaid > 0 ? `Borrowed ${money(loanBorrowed)} · repaid ${money(loanRepaid)}` : undefined} icon="landmark" wash="upi" />
        <KpiCard label="Bank balance" value={money(bankBalance)} hint="Deposits minus B2B and fuel paid from bank" icon="building" wash="upi" />
      </KpiGrid>
      <DeskSearch value={search} onChangeText={setSearch} placeholder="Search party, kind or note" />
      {!rows.length ? <Empty /> : rows.map(row => <DeskRow key={row.id} title={row.party}
        subtitle={`${dateLabel(row.docDate)} · ${row.mode}`} badge={row.kind} amount={money(row.amount)} onPress={() => setSelected(row)} />)}
    </> : null}
  </Screen>;
}
