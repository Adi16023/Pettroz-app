import React, { useState } from "react";
import { Pressable } from "react-native";
import { useResource, useWrite } from "../../core/query";
import type { Shift } from "../../core/types";
import { money, today } from "../../core/format";
import { Button, colors, DeskSearch, Empty, FilterChips, FilterDate, KpiCard, KpiGrid, Label, QuickActions, Screen, Stat } from "../../ui";
import { messageOf } from "../../core/api";
import { Text } from "../../ui/typography";
import { DirectoryScreen } from "./directories";
import { type Bank, type Capital, type Draft, type FinanceDoc, Form, ResourceStatus, amountField, dateField,
  modeField, newDocument, noteField, options, ready, round2, sum, useDocs, useFinance, useLocalBack } from "./shared";
import { bankingPayload } from "./banking-model";
import { drawerSummary } from "./cash-model";
import {
  BankingCard, BankingDetail, BankingSectionTabs, bankingBank, bankingDay, bankingParty,
  type BankingTab,
} from "./banking-sections";

export function BankingScreen() {
  const [accounts, setAccounts] = useState(false);
  return accounts ? <DirectoryScreen banking onBack={() => setAccounts(false)} /> : <BankBooks onAccounts={() => setAccounts(true)} />;
}

function BankBooks({ onAccounts }: { onAccounts: () => void }) {
  const { path, outletId, dealer, user } = useFinance();
  const resource = useDocs("receipt,transfer,settlement");
  const accounts = useResource<Bank[]>(path("/api/bank-accounts"));
  const purchases = useDocs("purchase");
  const cashDocs = useDocs("sale,receipt,adjustment");
  const shifts = useResource<Shift[]>(path("/api/shifts"));
  const capital = useResource<Capital[]>(path("/api/capital"));
  const settings = useResource<{ desk?: { businessDayEnd?: string } }>(path("/api/dealer"));
  const queries = [resource, accounts, purchases, cashDocs, shifts, capital, settings];
  const write = useWrite();
  const [tab, setTab] = useState<BankingTab>("overview");
  const [showAll, setShowAll] = useState(false);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [bankFilter, setBankFilter] = useState("all");
  const [status, setStatus] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selected, setSelected] = useState<FinanceDoc | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [lockType, setLockType] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLocalBack(selected && !draft ? () => { setSelected(null); setError(null); } : showAll ? () => setShowAll(false) : null);

  const edit = (doc?: FinanceDoc, type = "deposit", lock = false) => {
    setSelected(doc ?? null);
    setLockType(!doc && lock);
    setDraft(doc ? { ...newDocument(), type: doc.category === "cash_deposit" ? "deposit" : doc.kind === "transfer" ? "transfer" : doc.category ?? "pos",
      docDate: doc.docDate.slice(0, 10), amount: String(doc.amount), net: String(doc.net), charges: String(doc.charges ?? 0),
      mode: doc.mode ?? "cash", party: doc.docNo || doc.partyName || "", reference: doc.reference ?? "", note: doc.note ?? "", status: doc.status }
      : { ...newDocument(), type, party: "", reference: "", charges: "0", net: "", mode: "neft", status: "" });
  };

  if (draft) {
    const formTitle = selected ? "Edit banking entry" : draft.type === "transfer" ? "Add B2B transfer" : draft.type === "pos" ? "Add POS settlement" : draft.type === "wallet" ? "Add wallet settlement" : "Add cash deposit";
    return <Form title={formTitle} initial={draft} busy={write.busy} onCancel={() => { setDraft(null); setLockType(false); }}
      fields={[
        ...(!selected && !lockType ? [{ key: "type", label: "Entry type", options: options(["deposit", "transfer", "pos", "wallet"]) }] : []),
        ...(!selected ? [dateField] : []), amountField,
        { key: "reference", label: "Bank account", options: (() => {
          const bankOptions = (accounts.data ?? []).map(bank => ({ label: `${bank.bankName} · ${bank.accountNumber}`, value: `${bank.bankName} · ${bank.accountNumber}` }));
          return bankOptions.some(option => option.value === draft.reference) || !draft.reference ? bankOptions : [{ label: draft.reference, value: draft.reference }, ...bankOptions];
        })(), hidden: d => d.type !== "deposit" },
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
        setDraft(null); setSelected(null); setLockType(false);
        if (!selected) {
          if (values.type === "pos") setTab("pos");
          else if (values.type === "wallet") setTab("wallet");
          else setTab("overview");
        }
      }}>{values => values.type === "deposit" ? <Label muted>Bank choice is saved as the deposit reference. Cash deposits reduce the drawer.</Label>
        : ["pos", "wallet"].includes(values.type) ? <Stat label="Unsettled difference (gross − net − charges)" value={money(round2((Number(values.amount) || 0) - (Number(values.net) || 0) - (Number(values.charges) || 0)))} /> : null}</Form>;
  }

  async function settle(doc: FinanceDoc) {
    try { await write.save(`/api/documents/${doc.id}`, { status: "settled" }, "PATCH"); setSelected(null); }
    catch (failure) { setError(messageOf(failure)); }
  }

  const live = selected ? [...(resource.data ?? []), ...(purchases.data ?? [])].find(doc => doc.id === selected.id) ?? selected : null;
  if (live) return <BankingDetail doc={live} dealer={dealer} error={error} busy={write.busy}
    onEdit={() => edit(live)} onSettle={() => { void settle(live); }}
    onDelete={async reason => { await write.save(`/api/documents/${live.id}`, { reason }, "DELETE"); setSelected(null); }} />;

  const all = (resource.data ?? []).filter(doc => doc.kind !== "receipt" || doc.category === "cash_deposit");
  const deposits = all.filter(doc => doc.category === "cash_deposit");
  const transfers = all.filter(doc => doc.kind === "transfer");
  const pos = all.filter(doc => doc.kind === "settlement" && doc.category === "pos");
  const wallets = all.filter(doc => doc.kind === "settlement" && doc.category === "wallet");
  const bankFuel = (purchases.data ?? []).filter(doc => {
    const pay = (doc.mode || "").toLowerCase();
    const notePay = /Paid:\s*bank/i.test(doc.note ?? "");
    return pay === "bank" || notePay;
  });
  const deposited = sum(deposits, doc => doc.net);
  const transferred = sum(transfers, doc => doc.net);
  const fuelPaidFromBank = sum(bankFuel, doc => doc.net);
  const bankBalance = round2(deposited - transferred - fuelPaidFromBank);
  const day = today();
  const cashPending = drawerSummary(shifts.data ?? [], cashDocs.data ?? [], capital.data ?? [], day, day, settings.data?.desk?.businessDayEnd ?? "00:00").systemCash;
  const overviewSource = typeFilter === "deposit" ? deposits
    : typeFilter === "transfer" ? transfers
    : typeFilter === "fuel" ? bankFuel
    : [...deposits, ...transfers, ...bankFuel];
  const source = tab === "pos" ? pos : tab === "wallet" ? wallets : overviewSource;
  const query = search.trim().toLowerCase();
  const bankNames = Array.from(new Set(source.map(bankingBank).filter(name => name && name !== "—"))).sort((a, b) => a.localeCompare(b));
  const rows = source.filter(doc => {
    if (query && !`${bankingParty(doc)} ${bankingBank(doc)} ${doc.docNo ?? ""} ${doc.partyName ?? ""} ${doc.reference ?? ""} ${doc.note ?? ""} ${doc.mode ?? ""}`.toLowerCase().includes(query)) return false;
    if (status !== "all" && doc.status.toLowerCase() !== status) return false;
    if (bankFilter !== "all" && bankingBank(doc) !== bankFilter) return false;
    const date = bankingDay(doc);
    if (fromDate && date < fromDate) return false;
    if (toDate && date > toDate) return false;
    return true;
  }).sort((a, b) => bankingDay(b).localeCompare(bankingDay(a)) || String(b.docNo ?? "").localeCompare(String(a.docNo ?? "")));

  const settlementRows = tab === "wallet" ? wallets : pos;
  const statusOptions = tab === "overview"
    ? [{ value: "all", label: "All statuses" }, { value: "completed", label: "Completed" }, { value: "pending", label: "Pending" }, { value: "settled", label: "Settled" }]
    : [{ value: "all", label: "All statuses" }, { value: "pending", label: "Pending" }, { value: "settled", label: "Settled" }, { value: "difference", label: "Difference" }];

  if (showAll) return <Screen title="All banking entries" subtitle={`${rows.length} entries`}
    action={<Button title="Back" variant="secondary" onPress={() => setShowAll(false)} />}
    refreshing={queries.some(item => item.isFetching)} onRefresh={() => queries.forEach(item => { void item.refetch(); })}>
    <ResourceStatus queries={queries} />
    {ready(queries) ? rows.length ? rows.map(doc => <BankingCard key={doc.id} doc={doc} neutral={tab === "overview"}
      onPress={() => { setSelected(doc); setError(null); }} />) : <Empty text="No matching banking entries." /> : null}
  </Screen>;

  return <Screen title="Banking" subtitle="Cash to bank, vendor transfers, and POS / wallet settlements."
    action={dealer ? <Button title="View accounts" onPress={onAccounts} /> : undefined}
    refreshing={queries.some(item => item.isFetching)}
    onRefresh={() => queries.forEach(item => { void item.refetch(); })}>
    <ResourceStatus queries={queries} />
    {ready(queries) ? <>
      <BankingSectionTabs value={tab} onChange={value => { setTab(value); setShowAll(false); setSearch(""); setTypeFilter("all"); setBankFilter("all"); setStatus("all"); setFromDate(""); setToDate(""); }} />
      {tab === "overview" ? <KpiGrid>
        <KpiCard featured label="Bank balance" value={money(bankBalance)} hint="Deposits − B2B − fuel paid from bank" icon="landmark" wash="credit" />
        <KpiCard label="Cash pending deposit" value={money(cashPending)} icon="wallet" wash="cash" />
        <KpiCard label="Cash deposited" value={money(deposited)} icon="banknote" wash="net" />
        <KpiCard label="Bank outflows" value={money(transferred + fuelPaidFromBank)} hint="B2B transfers and fuel paid from bank" icon="arrow-up-outline" wash="expense" />
        <KpiCard label="POS pending" value={money(sum(pos, doc => doc.status === "pending" ? doc.amount : 0))} icon="card-outline" wash="pos" />
        <KpiCard label="Wallet pending" value={money(sum(wallets, doc => doc.status === "pending" ? doc.amount : 0))} icon="wallet" wash="upi" />
      </KpiGrid> : null}
      {tab !== "overview" ? <KpiGrid>
        <KpiCard featured label={tab === "wallet" ? "Wallet collection" : "POS collection"} value={money(sum(settlementRows, doc => doc.amount))} icon={tab === "wallet" ? "wallet" : "card-outline"} />
        <KpiCard label="Settled" value={money(sum(settlementRows, doc => doc.net))} icon="checkmark-circle" wash="cash" />
        <KpiCard label="Pending" value={money(sum(settlementRows, doc => doc.status === "pending" ? doc.amount : 0))} icon="timer-outline" wash="alert" />
        <KpiCard label="Difference" hint="Gross − net − charges" value={money(sum(settlementRows, doc => doc.amount - doc.net - (doc.charges ?? 0)))} icon="scale" wash="alert" />
      </KpiGrid> : null}
      {dealer && tab === "overview" ? <QuickActions items={[
        { label: "Cash deposit", icon: "banknote", onPress: () => edit(undefined, "deposit", true) },
        { label: "B2B transfer", icon: "landmark", onPress: () => edit(undefined, "transfer", true) },
        { label: "POS settlement", icon: "card-outline", onPress: () => edit(undefined, "pos", true) },
        { label: "Wallet settlement", icon: "wallet", onPress: () => edit(undefined, "wallet", true) },
      ]} /> : null}
      <DeskSearch value={search} onChangeText={setSearch} placeholder="Search banking entries" />
      <FilterDate label="From" value={fromDate} onChange={setFromDate} />
      <FilterDate label="To" value={toDate} onChange={setToDate} />
      <FilterChips label="Status" value={status} onChange={setStatus} options={statusOptions} />
      {tab === "overview" ? <FilterChips label="Type" value={typeFilter} onChange={setTypeFilter} options={[
        { value: "all", label: "All types" }, { value: "deposit", label: "Cash deposit" }, { value: "transfer", label: "B2B transfer" }, { value: "fuel", label: "Fuel (bank)" },
      ]} /> : null}
      <FilterChips label="Bank" value={bankFilter} onChange={setBankFilter} options={[{ value: "all", label: "All banks" }, ...bankNames.map(name => ({ value: name, label: name }))]} />
      {tab === "overview" && rows.length > 5 && !showAll ? <Pressable accessibilityRole="link" accessibilityLabel="View all bank entries"
        onPress={() => setShowAll(true)} hitSlop={8} style={{ alignSelf: "flex-end", paddingVertical: 8 }}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: colors.primary }}>View all</Text>
      </Pressable> : null}
      {(tab === "overview" ? rows.slice(0, 5) : rows).map(doc => <BankingCard key={doc.id} doc={doc} neutral={tab === "overview"} onPress={() => { setSelected(doc); setError(null); }} />)}
      {!rows.length ? <Empty text={tab === "overview" ? "No matching banking entries." : tab === "pos" ? "No POS settlements match these filters." : "No wallet settlements match these filters."} /> : null}
    </> : null}
  </Screen>;
}
