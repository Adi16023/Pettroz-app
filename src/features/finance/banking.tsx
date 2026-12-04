import React, { useState } from "react";
import { useResource, useWrite } from "../../core/query";
import { money } from "../../core/format";
import { Button, ErrorNotice, Field, KpiCard, KpiGrid, Label, Screen, Stat, Tabs } from "../../ui";
import { messageOf } from "../../core/api";
import { DirectoryScreen } from "./directories";
import { type Bank, type Draft, type FinanceDoc, DeleteAction, DocCard, DocDetail, Form, ResourceStatus, amountField, dateField,
  modeField, newDocument, noteField, options, ready, round2, sum, useDocs, useFinance } from "./shared";
import { bankingPayload } from "./banking-model";

export function BankingScreen() {
  const [tab, setTab] = useState("entries");
  return tab === "accounts" ? <DirectoryScreen banking onBack={() => setTab("entries")} /> : <BankBooks onAccounts={() => setTab("accounts")} />;
}
function BankBooks({ onAccounts }: { onAccounts: () => void }) {
  const { path, outletId, dealer, user } = useFinance();
  const resource = useDocs("receipt,transfer,settlement");
  const accounts = useResource<Bank[]>(path("/api/bank-accounts"));
  const write = useWrite();
  const [selected, setSelected] = useState<FinanceDoc | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [filter, setFilter] = useState("all"), [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const purchases = useDocs("purchase");
  const all = (resource.data ?? []).filter(doc => doc.kind !== "receipt" || doc.category === "cash_deposit");
  const bankFuel = (purchases.data ?? []).filter(doc => {
    const pay = (doc.mode || "").toLowerCase();
    const notePay = /Paid:\s*bank/i.test(doc.note ?? "");
    return pay === "bank" || notePay;
  });
  const deposited = sum(all, doc => doc.category === "cash_deposit" ? doc.net : 0);
  const transferred = sum(all, doc => doc.kind === "transfer" ? doc.net : 0);
  const fuelPaidFromBank = sum(bankFuel, doc => doc.net);
  const bankBalance = round2(deposited - transferred - fuelPaidFromBank);
  const bankOptions = (accounts.data ?? []).map(bank => ({ label: `${bank.bankName} · ${bank.accountNumber}`, value: `${bank.bankName} · ${bank.accountNumber}` }));
  const edit = (doc?: FinanceDoc) => {
    setSelected(doc ?? null);
    setDraft(doc ? { ...newDocument(), type: doc.category === "cash_deposit" ? "deposit" : doc.kind === "transfer" ? "transfer" : doc.category ?? "pos",
      docDate: doc.docDate.slice(0, 10), amount: String(doc.amount), net: String(doc.net), charges: String(doc.charges ?? 0),
      mode: doc.mode ?? "cash", party: doc.docNo || doc.partyName || "", reference: doc.reference ?? "", note: doc.note ?? "", status: doc.status }
      : { ...newDocument(), type: "deposit", party: "", reference: "", charges: "0", net: "", mode: "neft", status: "" });
  };
  if (draft) return <Form title={selected ? "Edit banking entry" : "Record banking entry"} initial={draft} busy={write.busy} onCancel={() => setDraft(null)}
    fields={[
      ...(!selected ? [{ key: "type", label: "Entry type", options: options(["deposit", "transfer", "pos", "wallet"]) }] : []),
      ...(!selected ? [dateField] : []), amountField,
      { key: "reference", label: "Bank account", options: bankOptions.some(option => option.value === draft.reference) || !draft.reference ? bankOptions : [{ label: draft.reference, value: draft.reference }, ...bankOptions], hidden: d => d.type !== "deposit" },
      { key: "party", label: "Vendor / provider", hidden: d => d.type === "deposit" },
      { ...modeField, options: options(["neft", "rtgs", "imps", "cheque", "upi", "bank"]), hidden: d => d.type !== "transfer" },
      { key: "charges", label: "MDR / charges", numeric: true, hidden: d => !["pos", "wallet"].includes(d.type) },
      { key: "net", label: "Net settlement", numeric: true, hidden: d => !["pos", "wallet"].includes(d.type),
        hint: "Enter the actual net received, including zero while pending. Differences are retained, not forced to gross minus charges." },
      { key: "status", label: "Settlement status", options: [{ label: "Default (owner POS settled; otherwise pending)", value: "" }, ...options(["pending", "settled", "difference"])],
        hidden: d => !["pos", "wallet"].includes(d.type) },
      { key: "reference", label: "UTR / settlement reference", hidden: d => d.type === "deposit" }, noteField,
    ]} onSave={async values => {
      const body = bankingPayload(values, outletId, user?.role ?? "", selected);
      if (selected) await write.save(`/api/documents/${selected.id}`, body, "PATCH");
      else await write.save("/api/documents", body);
      setDraft(null); setSelected(null);
    }}>{values => values.type === "deposit" ? <Label muted>Bank choice is saved as the deposit reference. Cash deposits reduce the drawer.</Label>
      : ["pos", "wallet"].includes(values.type) ? <Stat label="Unsettled difference (gross − net − charges)" value={money(round2((Number(values.amount) || 0) - (Number(values.net) || 0) - (Number(values.charges) || 0)))} /> : null}</Form>;
  async function settle(doc: FinanceDoc) {
    try { await write.save(`/api/documents/${doc.id}`, { status: "settled" }, "PATCH"); setSelected(null); }
    catch (failure) { setError(messageOf(failure)); }
  }
  if (selected) return <DocDetail doc={selected} onBack={() => { setSelected(null); setError(null); }}>
    <ErrorNotice message={error} />{dealer ? <>
      <Button title="Edit" onPress={() => edit(selected)} />
      {selected.kind === "settlement" && selected.status !== "settled" ? <Button title="Mark settled" busy={write.busy} onPress={() => { void settle(selected); }} /> : null}
      <DeleteAction busy={write.busy} onDelete={async reason => { await write.save(`/api/documents/${selected.id}`, { reason }, "DELETE"); setSelected(null); }} />
    </> : null}
  </DocDetail>;
  const rows = all.filter(doc => (filter === "all" || (filter === "deposit" ? doc.category === "cash_deposit" : filter === "transfer" ? doc.kind === "transfer" : doc.category === filter))
    && `${doc.docNo} ${doc.partyName} ${doc.reference} ${doc.note}`.toLowerCase().includes(search.toLowerCase()));
  const fuelRows = filter === "all" || filter === "fuel"
    ? bankFuel.filter(doc => `${doc.docNo} ${doc.partyName} ${doc.reference} ${doc.note}`.toLowerCase().includes(search.toLowerCase()))
    : [];
  return <Screen title="Banking" refreshing={resource.isFetching || accounts.isFetching || purchases.isFetching}
    onRefresh={() => { void resource.refetch(); void accounts.refetch(); void purchases.refetch(); }}
    action={dealer && ready([resource, accounts, purchases]) ? <Button title="Record" onPress={() => edit()} /> : undefined}>
    <Button title="Manage bank accounts" variant="secondary" onPress={onAccounts} />
    <ResourceStatus queries={[resource, accounts, purchases]} />
    {ready([resource, accounts, purchases]) ? <>
      <KpiGrid>
        <KpiCard featured label="Bank balance" value={money(bankBalance)} hint="Deposits − B2B − fuel paid from bank" icon="landmark" />
        <KpiCard label="Cash deposited" value={money(deposited)} icon="banknote" wash="cash" />
        <KpiCard label="Bank outflows" value={money(transferred + fuelPaidFromBank)} hint="B2B transfers and fuel paid from bank" icon="arrow-up-outline" wash="expense" />
        <KpiCard label="POS pending" value={money(sum(all, doc => doc.kind === "settlement" && doc.category === "pos" && doc.status === "pending" ? doc.amount : 0))} icon="card-outline" wash="pos" />
        <KpiCard label="Wallet pending" value={money(sum(all, doc => doc.kind === "settlement" && doc.category === "wallet" && doc.status === "pending" ? doc.amount : 0))} icon="wallet" wash="upi" />
        <KpiCard label="Difference" hint="Gross − net − charges" value={money(sum(all, doc => doc.kind === "settlement" ? doc.amount - doc.net - (doc.charges ?? 0) : 0))} icon="scale" wash="alert" />
      </KpiGrid>
      <Tabs value={filter} options={[...options(["all", "deposit", "transfer", "pos", "wallet"]), { label: "Fuel (bank)", value: "fuel" }]} onChange={setFilter} />
      <Field label="Search" value={search} onChangeText={setSearch} />
      {filter !== "fuel" && (!rows.length ? <Label muted>No matching banking entries.</Label> : rows.map(doc => <DocCard key={doc.id} doc={doc} onPress={() => setSelected(doc)} />))}
      {(filter === "all" || filter === "fuel") && fuelRows.map(doc => <DocCard key={`fuel-${doc.id}`} doc={{ ...doc, category: "fuel_purchase_bank", amount: -doc.amount, net: -doc.net }} onPress={() => setSelected(doc)} />)}
      {filter === "fuel" && !fuelRows.length ? <Label muted>No bank-paid fuel purchases in this view.</Label> : null}
    </> : null}
  </Screen>;
}
