import React, { useState } from "react";
import { Linking, Share, View } from "react-native";
import { useResource, useWrite } from "../../core/query";
import type { Product, Shift } from "../../core/types";
import { dateLabel, money, numberInput, required, validDate } from "../../core/format";
import {
  checkIndianMobile, checkOptionalEmail, checkOptionalGstin, checkOptionalIndianMobile, checkRequiredText, checkVehicleNumber,
  isEmail, isGstin, isIndianMobile, normalizeIndianMobile,
} from "../../core/validation";
import { useLiveError } from "../../core/live-validation";
import { messageOf } from "../../core/api";
import { Button, Detail, ErrorNotice, Field, KpiCard, KpiGrid, Label, RecordCard, Row, Screen, Section, Stat, Stamp, Tabs } from "../../ui";
import {
  creditBooks, creditHealthLabel, creditHealthOf, creditHealthTone, creditReminderBody, mergeVehicles, movementSign,
  ownCreditShifts, type CreditCustomer, type Movement, type TempCustomer,
} from "./credit-model";
import { type Customer, type Draft, type FinanceDoc, DeleteAction, DocDetail, Form, ResourceStatus, amountField, dateField, modeField,
  newDocument, noteField, options, ready, round2, sum, useFinance, useLocalBack } from "./shared";
import { shareReport } from "./export-files";

export function CreditScreen({ ledger = false }: { ledger?: boolean }) {
  const { path, user, outletId, dealer, owner, writable, can } = useFinance();
  const own = user?.role === "credit_customer";
  const people = useResource<Customer[] | Customer>(path(own ? `/api/parties/${user.id}` : "/api/parties?role=credit_customer"));
  const docs = useResource<FinanceDoc[]>(path(`/api/documents?kind=sale,receipt,adjustment${own ? `&partyId=${encodeURIComponent(user.id)}` : ""}`));
  const shifts = useResource<Shift[]>(path("/api/shifts"));
  const products = useResource<Product[]>(!own && !ledger && writable ? path("/api/products") : null);
  const temporary = useResource<TempCustomer[]>(!own && !ledger ? path("/api/temp-credit-customers") : null);
  const queries = [people, docs, shifts, ...(!own && !ledger ? [temporary, ...(writable ? [products] : [])] : [])];
  const write = useWrite();
  const [tab, setTab] = useState(ledger ? "movements" : "customers"), [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(own ? user.id : null);
  const [detailTab, setDetailTab] = useState("overview");
  const [movement, setMovement] = useState<Movement | null>(null);
  const [tempId, setTempId] = useState<string | null>(null);
  const [form, setForm] = useState<{ type: string; initial: Draft } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [draftVehicle, setDraftVehicle] = useState("");
  const [vehicleBusy, setVehicleBusy] = useState(false);
  const vehicleLive = useLiveError(draftVehicle, checkVehicleNumber);
  const rawCustomers = Array.isArray(people.data) ? people.data : people.data ? [people.data] : [];
  const customers = own ? rawCustomers.filter(account => account.id === user.id) : rawCustomers;
  const scopedDocs = own ? (docs.data ?? []).filter(doc => doc.partyId === user.id) : docs.data ?? [];
  const scopedShifts = own ? customers[0] ? ownCreditShifts(shifts.data ?? [], customers[0]) : [] : shifts.data ?? [];
  const books = creditBooks(customers, scopedDocs, scopedShifts, own ? [] : temporary.data ?? []);
  const selected = books.accounts.find(account => account.id === (own ? user.id : selectedId));
  const temp = books.temps.find(person => person.id === tempId);
  useLocalBack(!form && (movement || temp || (!own && selected)) ? () => {
    if (movement) setMovement(null);
    else if (temp) setTempId(null);
    else { setSelectedId(null); setDetailTab("overview"); setDraftVehicle(""); vehicleLive.reset(); }
  } : null);
  const customerFields = [
    { key: "name", label: "Customer name", check: (value: string) => checkRequiredText(value, "Customer name") },
    { key: "phone", label: "Mobile", check: (value: string) => checkIndianMobile(value, "mobile") },
    { key: "altPhone", label: "Alternate mobile", check: (value: string) => checkOptionalIndianMobile(value, "alternate mobile") },
    { key: "email", label: "Email", check: (value: string) => checkOptionalEmail(value) },
    { key: "address", label: "Address", multiline: true },
    { key: "designation", label: "Notes", multiline: true },
  ];
  function showForm(type: string, initial: Draft = {}) {
    write.clearError(); setError(null);
    setForm({ type, initial: { ...newDocument(), reference: "", ...initial } });
  }
  function editCustomer(account: CreditCustomer) {
    showForm("edit_customer", Object.fromEntries(customerFields.map(field => [field.key, String((account as unknown as Draft)[field.key] ?? "")])));
  }
  const selectedVehicles = (() => {
    if (!selected) return [] as string[];
    const fromMoves = books.movements.filter(txn => txn.accountId === selected.id).map(txn => {
      const match = txn.note.match(/·\s*([A-Z0-9-]+)\s*$/i);
      return match?.[1] ?? "";
    });
    return mergeVehicles(selected.vehicles, selected.vehicle, fromMoves);
  })();

  if (form) {
    const type = form.type;
    const editingCustomer = type === "edit_customer";
    const customerForm = editingCustomer || type === "new_customer";
    const tempForm = type === "new_temp" || type === "edit_temp";
    const vehicleOptions = selectedVehicles.map(value => ({ label: value, value }));
    const fields = customerForm ? [...customerFields, ...(!editingCustomer ? [
      { key: "customerType", label: "Customer type", options: options(["Retail", "Fleet", "Transport", "Corporate", "Government", "Other"]) },
      { key: "gstin", label: "GSTIN", check: (value: string) => checkOptionalGstin(value) },
      { key: "vehicle", label: "Vehicle", creatable: true, options: vehicleOptions },
      { key: "creditLimit", label: "Credit limit", numeric: true }, { key: "creditPeriodDays", label: "Credit period (days)", numeric: true },
    ] : [])] : tempForm ? [
      { key: "name", label: "Customer name", check: (value: string) => checkRequiredText(value, "Customer name") },
      { key: "phone", label: "Mobile" },
      { key: "vehicle", label: "Vehicle", creatable: true, options: [] },
    ] : type === "sale" ? [dateField, { key: "docNo", label: "Invoice number (optional)" },
      { key: "product", label: "Product", options: (products.data ?? []).filter(product => product.active !== false).map(product => ({ label: product.name, value: product.name })) },
      { key: "qty", label: "Quantity (fuel: litres; shop: units)", numeric: true }, { key: "rate", label: "Rate", numeric: true },
      { key: "vehicle", label: "Vehicle", creatable: true, options: vehicleOptions },
      { key: "dueDate", label: "Due date (optional YYYY-MM-DD)" }, noteField]
      : type === "invoice" ? [{ key: "docNo", label: "Invoice number" }]
        : [dateField, amountField, modeField, { key: "reference", label: "Payment reference" }, noteField];
    return <Form title={customerForm ? editingCustomer ? "Edit customer" : "Add credit customer" : tempForm ? "Temporary credit customer" : type === "sale" ? "Credit sale" : type === "invoice" ? "Edit invoice number" : `Collect from ${selected?.name ?? ""}`}
      initial={form.initial} fields={fields} busy={write.busy} onCancel={() => setForm(null)}
      onSave={async values => {
        if (customerForm) {
          const phone = normalizeIndianMobile(required(values.phone, "Mobile"));
          if (!isIndianMobile(phone)) throw new Error("Enter a 10-digit mobile starting with 6–9.");
          if (values.gstin?.trim() && !isGstin(values.gstin)) throw new Error("Enter a valid 15-character GSTIN.");
          if (values.email?.trim() && !isEmail(values.email)) throw new Error("Enter a valid email address.");
          const body: Record<string, unknown> = { name: required(values.name, "Name"), phone, altPhone: values.altPhone.trim() || null,
            email: values.email.trim() || null, address: values.address.trim() || null, designation: values.designation.trim() || null };
          if (!editingCustomer) Object.assign(body, { outletId, role: "credit_customer", customerType: values.customerType, gstin: values.gstin.trim() || null,
            vehicle: values.vehicle.trim() || null, creditLimit: numberInput(values.creditLimit || "0", "Credit limit"),
            creditPeriodDays: values.creditPeriodDays ? numberInput(values.creditPeriodDays, "Credit period") : null });
          if (!editingCustomer && values.creditPeriodDays && !Number.isInteger(Number(values.creditPeriodDays))) throw new Error("Credit period must be a whole number of days.");
          await write.save(editingCustomer ? `/api/parties/${selected!.id}` : "/api/parties", body, editingCustomer ? "PATCH" : "POST");
        } else if (tempForm) {
          await write.save(type === "edit_temp" ? `/api/temp-credit-customers/${temp!.id}` : "/api/temp-credit-customers",
            { outletId, name: required(values.name, "Name"), phone: values.phone.trim(), vehicle: values.vehicle.trim() }, type === "edit_temp" ? "PATCH" : "POST");
        } else if (type === "invoice") {
          await write.save(`/api/documents/${movement!.id}`, { docNo: required(values.docNo, "Invoice number") }, "PATCH");
          setMovement(null);
        } else {
          if (!selected || selected.virtual) throw new Error("Select a registered customer.");
          const amount = type === "sale" ? round2(numberInput(values.qty, "Quantity", false) * numberInput(values.rate, "Rate", false))
            : numberInput(values.amount, "Amount", false);
          if (type === "sale") {
            required(values.product, "Product");
            if (!dealer && ["restricted", "frozen", "blacklisted"].includes(selected.creditStatus ?? "")) throw new Error("This customer is restricted. Ask the dealer.");
            if (!dealer && amount + (selected.outstanding ?? 0) > (selected.creditLimit ?? 0)) throw new Error("This sale exceeds the customer's credit limit. Ask the dealer.");
          }
          await write.save("/api/documents", { outletId, partyId: selected.id, docDate: validDate(values.docDate),
            kind: type === "sale" ? "sale" : "receipt", category: type === "sale" ? null : "credit_collection",
            amount, net: amount, status: type === "sale" ? "open" : "completed", mode: type === "sale" ? "credit" : values.mode,
            note: values.note.trim() || (type === "sale" ? "" : values.reference.trim() || "Collection"), reference: values.reference.trim() || null,
            ...(type === "sale" ? { docNo: values.docNo.trim() || null, dueDate: values.dueDate ? validDate(values.dueDate) : null,
              vehicle: values.vehicle.trim() || null, lines: [{ productName: values.product, description: values.product,
                qty: numberInput(values.qty, "Quantity", false), rate: numberInput(values.rate, "Rate", false), amount }] } : {}) });
        }
        setForm(null);
      }}>{values => type === "sale" && selected ? <><Stat label="Sale amount" value={money(round2((Number(values.qty) || 0) * (Number(values.rate) || 0)))} />
        <Label>Limit {money(selected.creditLimit)} · outstanding {money(selected.outstanding)} · available {money((selected.creditLimit ?? 0) - (selected.outstanding ?? 0))}</Label>
        <Label muted>Credit sales are stock-moving sales. The server applies shop FIFO, or fuel tank movement, once.</Label></> : editingCustomer
        ? <Label muted>Only supported profile fields are editable. This backend does not persist credit limit, period, GSTIN or customer type changes on PATCH.</Label> : null}
    </Form>;
  }
  async function shareStatement(format: "xlsx" | "pdf") {
    if (!selected) return;
    setSharing(true); setError(null);
    try {
      const rows = books.movements.filter(txn => txn.accountId === selected.id).sort((a, b) => a.at.localeCompare(b.at));
      let balance = 0;
      await shareReport({ title: `${selected.name} — credit statement`, subtitle: `Outstanding ${money(selected.outstanding)}`,
        columns: ["Date", "Kind", "Invoice", "Mode", "Debit", "Credit", "Movement balance", "Status", "Note"],
        rows: rows.map(txn => { const signed = movementSign(txn); balance = round2(balance + signed);
          return [dateLabel(txn.at), txn.kind, txn.docNo || "", txn.mode || "", signed > 0 ? signed : 0, signed < 0 ? -signed : 0, balance, txn.status, txn.note]; }),
      }, format);
    } catch (failure) { setError(messageOf(failure)); }
    finally { setSharing(false); }
  }
  async function remindCustomer() {
    if (!selected) return;
    setError(null);
    const text = creditReminderBody(selected);
    const digits = normalizeIndianMobile(selected.phone ?? "");
    const withCountry = digits.length === 10 ? `91${digits}` : digits;
    try {
      if (withCountry.length >= 10) {
        await Linking.openURL(`https://wa.me/${withCountry}?text=${encodeURIComponent(text)}`);
        return;
      }
      await Share.share({ message: text, title: `${selected.name} reminder` });
    } catch (failure) { setError(messageOf(failure)); }
  }
  async function addVehicle() {
    if (!selected || selected.virtual) return;
    if (!vehicleLive.validateNow()) return;
    const vehicle = draftVehicle.trim().toUpperCase();
    if (selectedVehicles.some(item => item.toLowerCase() === vehicle.toLowerCase())) {
      setError("That vehicle number is already on this customer.");
      return;
    }
    setVehicleBusy(true); setError(null);
    try {
      await write.save(`/api/parties/${selected.id}/vehicles`, { vehicle }, "POST");
      setDraftVehicle("");
      vehicleLive.reset();
      await people.refetch();
    } catch (failure) { setError(messageOf(failure)); }
    finally { setVehicleBusy(false); }
  }
  const selectedMovement = movement && (docs.data ?? []).find(doc => doc.id === movement.id);
  if (movement) return selectedMovement ? <DocDetail doc={selectedMovement} onBack={() => setMovement(null)}>
    {!ledger && !own && writable && selectedMovement.kind === "sale" ? <Button title="Edit invoice number" onPress={() => showForm("invoice", { docNo: movement.docNo ?? "" })} /> : null}
  </DocDetail> : <Screen title="Shift credit movement" action={<Button title="Back" variant="secondary" onPress={() => setMovement(null)} />}>
    <Section><Detail data={{ date: dateLabel(movement.at), kind: movement.kind, amount: money(movement.amount), mode: movement.mode, note: movement.note }} /></Section>
    <Label muted>This movement is held in the shift credit book, not a separate editable document.</Label>
  </Screen>;
  if (temp) return <Screen title={temp.name} action={<Button title="Back" variant="secondary" onPress={() => setTempId(null)} />}>
    <Section><Detail data={{ phone: temp.phone, vehicle: temp.vehicle, outstanding: money(temp.outstanding) }} /></Section>
    {!temp.virtual && dealer ? <Button title="Edit temporary customer" onPress={() => showForm("edit_temp", { name: temp.name, phone: temp.phone, vehicle: temp.vehicle })} /> : null}
    {!temp.virtual && dealer && temp.outstanding <= 0 ? <DeleteAction title="Delete temporary customer" description="Delete this temporary customer from the directory."
      busy={write.busy} onDelete={async () => { await write.save(`/api/temp-credit-customers/${temp.id}`, undefined, "DELETE"); setTempId(null); }} /> : null}
    <Label muted>Temporary credit sales and receipts are recorded against shifts; this directory does not create a second collection.</Label>
  </Screen>;
  if (selected) {
    const movements = books.movements.filter(txn => txn.accountId === selected.id).sort((a, b) => b.at.localeCompare(a.at));
    const limit = selected.creditLimit ?? 0;
    const outstanding = selected.outstanding ?? 0;
    const available = round2(limit - outstanding);
    const usedPct = limit > 0 ? Math.min(100, Math.round((outstanding / limit) * 100)) : 0;
    const health = creditHealthOf(outstanding, limit);
    return <Screen title={own ? "My account" : selected.name} subtitle={own ? "Read-only customer statement" : selected.phone ?? ""}
      refreshing={queries.some(query => query.isFetching)} onRefresh={() => queries.forEach(query => { void query.refetch(); })}
      action={!own ? <Button title="Back" variant="secondary" onPress={() => { setSelectedId(null); setDetailTab("overview"); }} /> : undefined}>
      <ResourceStatus queries={queries} /><ErrorNotice message={error ?? write.error} />
      {ready(queries) ? <><Section>
        <Row>
          <View style={{ flex: 1, gap: 6 }}>
            <Label>{selected.customerType || "Credit customer"}</Label>
            <Stamp label={creditHealthLabel(health)} tone={creditHealthTone(health)} />
          </View>
          {!own && !ledger ? <Button title="Remind" variant="secondary" onPress={() => { void remindCustomer(); }} /> : null}
        </Row>
        <KpiGrid>
          <KpiCard featured label="Outstanding" value={money(outstanding)} hint={limit > 0 ? `${usedPct}% of ${money(limit)} limit` : "No limit set"} icon="book-open" />
          <KpiCard label="Available" value={money(available)} icon="wallet" wash="cash" />
          <KpiCard label="Overdue" value={money(selected.overdue)} icon="warning-outline" wash="alert" />
          <KpiCard label="Credit limit" value={money(limit)} icon="landmark" wash="upi" />
        </KpiGrid>
        <Detail data={{ phone: selected.phone, altPhone: selected.altPhone, email: selected.email, address: selected.address,
          vehicle: selected.vehicle, creditStatus: selected.creditStatus, creditPeriodDays: selected.creditPeriodDays, gstin: selected.gstin }} />
      </Section>
        {!own && !ledger && writable && !selected.virtual ? <Row>
          {can("payment_entry") ? <Button title="Collect payment" onPress={() => showForm("payment")} /> : null}
          {can("credit_sale") ? <Button title="Credit sale" variant="secondary" onPress={() => showForm("sale", {
            qty: "", rate: "", product: "", docNo: "", vehicle: selectedVehicles[0] ?? selected.vehicle ?? "", dueDate: "",
          })} /> : null}
        </Row> : null}
        {!own && !ledger && owner && !selected.virtual ? <Button title="Edit customer" variant="secondary" onPress={() => editCustomer(selected)} /> : null}
        {!own && !ledger && owner && !selected.virtual && outstanding <= 0 ? <DeleteAction title="Deactivate customer"
          description="Remove this customer from the active credit directory while preserving their historical documents." busy={write.busy}
          onDelete={async reason => { await write.save(`/api/parties/${selected.id}`, { active: false, detail: reason }, "PATCH"); setSelectedId(null); }} /> : null}
        <Row><Button title="Statement XLSX" variant="secondary" busy={sharing} onPress={() => { void shareStatement("xlsx"); }} />
          <Button title="Statement PDF" variant="secondary" disabled={sharing} onPress={() => { void shareStatement("pdf"); }} /></Row>
        <Tabs value={detailTab} options={options(["overview", "vehicles", "ledger"])} onChange={setDetailTab} />
        {detailTab === "overview" ? <>
          <Label muted>Outstanding includes unposted shift credit allocations.</Label>
          {!movements.length ? <Label muted>No ledger movements.</Label>
            : movements.slice(0, 8).map(txn => <MovementCard key={txn.id} txn={txn} onPress={() => setMovement(txn)} />)}
          {movements.length > 8 ? <Button title="View full ledger" variant="secondary" onPress={() => setDetailTab("ledger")} /> : null}
        </> : null}
        {detailTab === "vehicles" ? <Section title="Vehicles">
          {!selectedVehicles.length ? <Label muted>No vehicles on this customer yet.</Label>
            : selectedVehicles.map(vehicle => <RecordCard key={vehicle} title={vehicle} />)}
          {!own && !ledger && writable && !selected.virtual ? <>
            <Field label="Add vehicle number" value={draftVehicle} autoCapitalize="characters"
              error={vehicleLive.error} onBlur={vehicleLive.onBlur}
              onChangeText={value => { setDraftVehicle(value.toUpperCase()); setError(null); }} />
            <Button title="Save vehicle" busy={vehicleBusy || write.busy} onPress={() => { void addVehicle(); }} />
          </> : null}
        </Section> : null}
        {detailTab === "ledger" ? <>
          {!movements.length ? <Label muted>No ledger movements.</Label>
            : movements.map(txn => <MovementCard key={txn.id} txn={txn} onPress={() => setMovement(txn)} />)}
        </> : null}
      </> : null}
    </Screen>;
  }
  if (own) return <Screen title="My account" subtitle="Read-only customer statement"
    refreshing={queries.some(query => query.isFetching)} onRefresh={() => queries.forEach(query => { void query.refetch(); })}>
    <ResourceStatus queries={queries} />
    {ready(queries) ? <ErrorNotice message="Your customer account could not be found. Contact the outlet desk." /> : null}
  </Screen>;
  const accountRows = books.accounts.filter(account => `${account.name} ${account.phone}`.toLowerCase().includes(search.toLowerCase()));
  return <Screen title={ledger ? "Customer ledgers" : "Credit"}
    subtitle={ledger ? "Read-only customer balances and movements" : "Registered and temporary credit customers"} refreshing={queries.some(query => query.isFetching)}
    onRefresh={() => queries.forEach(query => { void query.refetch(); })}
    action={!ledger && dealer && ready(queries) ? <Button title="Add customer" onPress={() => showForm(tab === "temporary" ? "new_temp" : "new_customer",
      tab === "temporary" ? { name: "", phone: "", vehicle: "" } : { name: "", phone: "", altPhone: "", email: "", address: "", designation: "", customerType: "Retail", gstin: "", vehicle: "", creditLimit: "0", creditPeriodDays: "15" })} /> : undefined}>
    <ResourceStatus queries={queries} />
    {ready(queries) ? <>
      <KpiGrid>
        <KpiCard featured label="Total customers" value={String(books.accounts.length)} icon="users" />
        <KpiCard label="Total outstanding" value={money(sum(books.accounts, account => account.outstanding ?? 0))} icon="book-open" wash="credit" />
        {!ledger ? <KpiCard label="Temporary outstanding" value={money(sum(books.temps, account => account.outstanding))} icon="clipboard-list" wash="alert" /> : null}
      </KpiGrid>
      <Tabs value={tab} options={options(ledger ? ["customers", "movements"] : ["customers", "movements", "temporary"])} onChange={setTab} />
      <Field label="Search customers / notes" value={search} onChangeText={setSearch} />
      {tab === "customers" ? accountRows.map(account => {
        const health = creditHealthOf(account.outstanding ?? 0, account.creditLimit ?? 0);
        return <RecordCard key={account.id} title={account.name} subtitle={account.phone ?? ""}
          badge={account.virtual ? "shift book" : creditHealthLabel(health)}
          badgeTone={account.virtual ? undefined : creditHealthTone(health)}
          onPress={() => { setSelectedId(account.id); setDetailTab("overview"); }}>
          <Label>{money(account.outstanding)} outstanding</Label></RecordCard>;
      })
        : tab === "temporary" ? books.temps.filter(person => `${person.name} ${person.phone}`.toLowerCase().includes(search.toLowerCase())).map(person => <RecordCard key={person.id}
          title={person.name} subtitle={`${person.phone} · ${person.vehicle}`} onPress={() => setTempId(person.id)}><Label>{money(person.outstanding)}</Label></RecordCard>)
          : books.movements.filter(txn => `${txn.note} ${books.accounts.find(account => account.id === txn.accountId)?.name}`.toLowerCase().includes(search.toLowerCase()))
            .sort((a, b) => b.at.localeCompare(a.at)).map(txn => <MovementCard key={txn.id} txn={txn}
              onPress={() => { setSelectedId(txn.accountId); setMovement(txn); }} />)}
      {tab === "customers" && !accountRows.length ? <Label muted>No credit customers.</Label> : null}
    </> : null}
  </Screen>;
}
function MovementCard({ txn, onPress }: { txn: Movement; onPress: () => void }) {
  return <RecordCard title={txn.docNo || txn.kind.replace(/_/g, " ")} subtitle={`${dateLabel(txn.at)} · ${txn.mode || "—"}`}
    badge={txn.status} onPress={onPress}><Label>{movementSign(txn) < 0 ? "−" : movementSign(txn) > 0 ? "+" : ""}{money(txn.amount)}</Label>
    {txn.note ? <Label muted>{txn.note}</Label> : null}</RecordCard>;
}
