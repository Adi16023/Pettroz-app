import React, { useState } from "react";
import { Alert, Share } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { money, quantity, today, validDate, required, numberInput, dateLabel } from "../../core/format";
import type { Product, Document, Party, Shift } from "../../core/types";
import { Screen, Section, Row, Label, Field, KpiCard, KpiGrid, Picker, Button, ErrorNotice, Empty, RecordCard, Stat, Badge } from "../../ui";
import { FormActions, Numeric, QueryState, managers, permitted, useClock, useFeedback, useFormBack } from "./common";
import { modeOptions, useModes, type ShiftDetail } from "./shifts";
import { publicBillLink } from "./public-bill";

import { billTax } from "../../core/bill-tax";
import { mobileError } from "../../core/validation";
type BillLine = { fuel: string; qty: number; rate: number; discount: number; amount: number; kind?: "fuel" | "product" };
type Bill = { id: string; billNo: string; billedAt: string; customerName: string | null; vehicleNo: string | null; mobile: string | null; paymentMode: string; pumpNozzle: string | null; attendant: string | null; lines: BillLine[]; total: number; publicToken?: string; cancelledAt: string | null; gstRate?: number | null };
type BillingBook = { stationName: string; address?: string; gstin?: string; nextBillNo: string; bills: Bill[]; gstRate?: number | null; pricesIncludeGst?: boolean };
type DraftLine = { productId: string; qty: string; rate: string; discount: string; kind: "fuel" | "product" };
const blankLine = (kind: "fuel" | "product" = "fuel"): DraftLine => ({ productId: "", qty: "", rate: "", discount: "0", kind });
const escape = (text: unknown) => String(text ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function BillingScreen() {
  const { outletId, user } = useSession();
  const query = useResource<BillingBook>(outletId ? scoped("/api/billing", outletId) : null);
  const [form, setForm] = useState(false);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [search, setSearch] = useState("");
  const write = useWrite();
  const feedback = useFeedback();
  const [sharing, setSharing] = useState(false);
  const canWrite = permitted(user, "invoice_generation");
  const back = useFormBack(() => setSelected(null), false, write.busy || sharing, !!selected);
  async function cancel(bill: Bill) {
    try {
      const saved = await write.save<Bill>(`/api/billing/${bill.id}/cancel`, { outletId }, "PATCH");
      setSelected(saved); feedback.setNotice("Bill cancelled.");
    } catch (error) { feedback.fail(error); }
  }
  async function shareBill(bill: Bill) {
    setSharing(true);
    try {
      const link = bill.cancelledAt ? null : publicBillLink(bill.publicToken);
      const tax = billTax({
        lines: bill.lines.map(line => ({ ...line, kind: line.kind ?? "fuel", amount: line.amount })),
        total: bill.total,
        gstin: query.data?.gstin,
        gstRate: bill.gstRate ?? query.data?.gstRate,
        pricesIncludeGst: query.data?.pricesIncludeGst,
      });
      const taxRows = tax.showBreakup
        ? `<p>Subtotal ${escape(money(tax.subtotal))}<br/>Taxable (products) ${escape(money(tax.taxable))}<br/>CGST ${escape(money(tax.cgst))} · SGST ${escape(money(tax.sgst))}</p>`
        : "";
      const html = `<html><head><meta charset="utf-8"/><style>body{font-family:Arial;padding:28px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ccc;padding:10px;text-align:left}</style></head><body>
        <h1>${escape(query.data?.stationName)}</h1><p>${escape(query.data?.address)}<br/>GSTIN ${escape(query.data?.gstin)}</p>
        <h2>${bill.cancelledAt ? "CANCELLED · " : ""}Bill ${escape(bill.billNo)}</h2><p>${escape(new Date(bill.billedAt).toLocaleString())}<br/>Customer ${escape(bill.customerName)}<br/>Vehicle ${escape(bill.vehicleNo)}<br/>Mode ${escape(bill.paymentMode)}</p>
        <table><tr><th>Product</th><th>Qty</th><th>Rate</th><th>Discount</th><th>Amount</th></tr>${bill.lines.map(l => `<tr><td>${escape(l.fuel)}</td><td>${quantity(l.qty)}</td><td>${money(l.rate)}</td><td>${money(l.discount)}</td><td>${money(l.amount)}</td></tr>`).join("")}</table>${taxRows}<h2>Total ${money(tax.grand)}</h2>${link ? `<p>View / download bill: <a href="${escape(link)}">${escape(link)}</a></p>` : ""}</body></html>`;
      const file = await Print.printToFileAsync({ html });
      if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: bill.billNo, UTI: "com.adobe.pdf" });
    } catch (error) { feedback.fail(error); }
    finally { setSharing(false); }
  }
  async function shareLink(bill: Bill) {
    setSharing(true);
    try {
      if (bill.cancelledAt) throw new Error("Cancelled bills cannot be shared publicly.");
      const link = publicBillLink(bill.publicToken);
      await Share.share({ title: `Bill ${bill.billNo}`, message: `Bill ${bill.billNo}\nView / download bill: ${link}` });
    } catch (error) { feedback.fail(error); }
    finally { setSharing(false); }
  }
  if (form && query.data) return <BillForm book={query.data} onBack={() => setForm(false)} onSaved={bill => { setForm(false); setSelected(bill); }} />;
  if (selected) {
    const tax = billTax({
      lines: selected.lines.map(line => ({ ...line, kind: line.kind ?? "fuel", amount: line.amount })),
      total: selected.total,
      gstin: query.data?.gstin,
      gstRate: selected.gstRate ?? query.data?.gstRate,
      pricesIncludeGst: query.data?.pricesIncludeGst,
    });
    return <Screen title={selected.billNo} action={<Button title="Back" variant="secondary" onPress={back} />}>
    <ErrorNotice message={feedback.error ?? write.error} />{feedback.notice && <Label>{feedback.notice}</Label>}
    <Section><Badge label={selected.cancelledAt ? "Cancelled" : "Issued"} /><Label>{new Date(selected.billedAt).toLocaleString()}</Label><Label>{selected.customerName || "Walk-in customer"} · {selected.vehicleNo || "No vehicle"}</Label><Label>{selected.mobile || "No mobile"} · {selected.paymentMode}</Label><Label>Nozzle: {selected.pumpNozzle || "—"} · Attendant: {selected.attendant || "—"}</Label></Section>
    {selected.lines.map((l, i) => <RecordCard key={i} title={l.fuel} subtitle={`${l.kind === "product" ? "Product" : "Fuel"} · ${quantity(l.qty)} × ${money(l.rate)}`}><Label>Discount {money(l.discount)} · {money(l.amount)}</Label></RecordCard>)}
    {tax.showBreakup ? <Section title="GST breakup"><Stat label="Subtotal" value={money(tax.subtotal)} /><Stat label="Taxable (products only)" value={money(tax.taxable)} /><Stat label={`CGST @ ${tax.rate / 2}%`} value={money(tax.cgst)} /><Stat label={`SGST @ ${tax.rate / 2}%`} value={money(tax.sgst)} /></Section> : null}
    <Stat label="Bill total" value={money(tax.grand)} />
    <Button title="Share PDF bill" busy={sharing} onPress={() => { void shareBill(selected); }} />
    {!selected.cancelledAt && <Button title="Share public bill link" variant="secondary" busy={sharing} onPress={() => { void shareLink(selected); }} />}
    {!selected.cancelledAt && canWrite && <Button title="Cancel bill" variant="danger" busy={write.busy} onPress={() => Alert.alert("Cancel bill?", "The saved bill will remain in history marked cancelled. Public links stop working.", [{ text: "Keep bill", style: "cancel" }, { text: "Cancel bill", style: "destructive", onPress: () => { void cancel(selected); } }])} />}
  </Screen>;
  }
  const rows = (query.data?.bills ?? []).filter(b => `${b.billNo} ${b.customerName ?? ""} ${b.vehicleNo ?? ""} ${b.mobile ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  return <Screen title="Billing" subtitle="Latest 200 server bills. Customer bills are separate from sales accounting and do not post a sale."
    action={canWrite ? <Button title="New bill" disabled={!query.data} onPress={() => setForm(true)} /> : undefined}
    refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }}>
    <QueryState query={query} /><Field label="Search bills / vehicle / mobile" value={search} onChangeText={setSearch} />
    {query.data && <Label>Next bill: {query.data.nextBillNo}</Label>}
    {rows.map(b => <RecordCard key={b.id} title={`${b.billNo} · ${money(b.total)}`} subtitle={`${dateLabel(b.billedAt)} · ${b.customerName || "Walk-in"} · ${b.vehicleNo ?? ""}`} badge={b.cancelledAt ? "Cancelled" : b.paymentMode} onPress={() => { feedback.setError(null); feedback.setNotice(null); setSelected(b); }} />)}
    {!query.isLoading && !rows.length && <Empty text="No matching bills." />}
  </Screen>;
}
function BillForm({ book, onBack, onSaved }: { book: BillingBook; onBack: () => void; onSaved: (bill: Bill) => void }) {
  const { outletId, user } = useSession();
  const products = useResource<Product[]>(outletId ? scoped("/api/products", outletId) : null);
  const modes = useModes();
  const [date, setDate] = useState(today());
  const [time, setTime] = useState(new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }));
  const [customer, setCustomer] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [mobile, setMobile] = useState("");
  const [payment, setPayment] = useState("cash");
  const [nozzle, setNozzle] = useState("");
  const [attendant, setAttendant] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([blankLine("fuel")]);
  const [dirty, setDirty] = useState(false);
  const write = useWrite();
  const feedback = useFeedback();
  const close = useFormBack(onBack, dirty, write.busy);
  const change = (set: (value: string) => void) => (value: string) => { set(value); setDirty(true); };
  function patch(index: number, next: Partial<DraftLine>) { setLines(lines.map((line, i) => i === index ? { ...line, ...next } : line)); setDirty(true); }
  const fuels = (products.data ?? []).filter(p => p.kind === "fuel" && p.active !== false);
  const shop = (products.data ?? []).filter(p => p.kind !== "fuel" && p.active !== false);
  const previewLines = lines.map(l => {
    const catalog = l.kind === "product" ? shop : fuels;
    const product = catalog.find(p => p.id === l.productId);
    const amount = Math.max(0, Number(l.qty) * Number(l.rate) - Number(l.discount));
    return { kind: l.kind, amount, fuel: product?.name ?? "" };
  });
  const tax = billTax({
    lines: previewLines,
    gstin: book.gstin,
    gstRate: book.gstRate,
    pricesIncludeGst: book.pricesIncludeGst,
  });
  async function save() {
    try {
      if (!permitted(user, "invoice_generation")) throw new Error("Billing is not on your permissions.");
      if (!lines.length) throw new Error("Add at least one bill line.");
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("Use HH:mm for bill time.");
      const phoneError = mobileError(mobile);
      if (phoneError) throw new Error(phoneError);
      const savedLines = lines.map(l => {
        const catalog = l.kind === "product" ? shop : fuels;
        const product = catalog.find(p => p.id === l.productId);
        if (!product) throw new Error(`Choose a ${l.kind === "product" ? "product" : "fuel"} for every bill line.`);
        const qty = numberInput(l.qty, "Quantity", false), rate = numberInput(l.rate, "Rate"), discount = numberInput(l.discount, "Discount");
        if (discount > qty * rate) throw new Error("Discount cannot exceed the line value.");
        return { fuel: product.name, qty, rate, discount, kind: l.kind, amount: Math.max(0, qty * rate - discount) };
      });
      const result = await write.save<{ bill: Bill }>("/api/billing", {
        outletId,
        billedAt: new Date(`${validDate(date)}T${time}:00+05:30`).toISOString(),
        customerName: customer.trim(), vehicleNo: vehicle.trim(), mobile: mobile.trim(),
        paymentMode: payment, pumpNozzle: nozzle.trim(), attendant: attendant.trim(),
        lines: savedLines, gstRate: book.gstRate ?? null, total: tax.grand,
      }, "POST", ["documents", "notifications"]);
      onSaved(result.bill);
    } catch (error) { feedback.fail(error); }
  }
  return <Screen title={`New bill · ${book.nextBillNo}`} action={<Button title="Cancel" variant="secondary" onPress={close} />}>
    <QueryState query={products} /><QueryState query={modes} /><ErrorNotice message={feedback.error ?? write.error} />
    <Section><Field label="Date (YYYY-MM-DD)" value={date} onChangeText={change(setDate)} /><Field label="Time (HH:mm, IST)" value={time} onChangeText={change(setTime)} />
      <Field label="Customer name" value={customer} onChangeText={change(setCustomer)} /><Field label="Vehicle number" value={vehicle} autoCapitalize="characters" onChangeText={change(setVehicle)} /><Field label="Mobile" value={mobile} keyboardType="phone-pad" onChangeText={change(setMobile)} />
      <Picker label="Payment mode" value={payment} options={(modes.data ?? []).filter(m => m.active).map(m => ({ value: m.code, label: m.name }))} onChange={change(setPayment)} />
      <Field label="Pump / nozzle" value={nozzle} onChangeText={change(setNozzle)} /><Field label="Attendant" value={attendant} onChangeText={change(setAttendant)} />
      <Label muted>GST rate {book.gstRate ? `${book.gstRate}%` : "off"} · charged on product lines only, not fuel.</Label>
    </Section>
    {lines.map((l, i) => <Section key={i} title={`${l.kind === "product" ? "Product" : "Fuel"} line ${i + 1}`}>
      <Picker label="Line type" value={l.kind} options={[{ value: "fuel", label: "Fuel" }, { value: "product", label: "Product / lube" }]} onChange={kind => patch(i, { kind: kind as "fuel" | "product", productId: "", rate: "0" })} />
      <Picker label={l.kind === "product" ? "Product" : "Fuel"} value={l.productId}
        options={(l.kind === "product" ? shop : fuels).map(p => ({ value: p.id, label: p.name }))}
        onChange={id => {
          const catalog = l.kind === "product" ? shop : fuels;
          patch(i, { productId: id, rate: String(catalog.find(p => p.id === id)?.sellingPrice ?? 0) });
        }} />
      <Numeric label={l.kind === "product" ? "Quantity" : "Litres"} value={l.qty} onChange={v => patch(i, { qty: v })} /><Numeric label="Rate" value={l.rate} onChange={v => patch(i, { rate: v })} /><Numeric label="Discount amount" value={l.discount} onChange={v => patch(i, { discount: v })} />
      <Label>Amount {money(Math.max(0, Number(l.qty) * Number(l.rate) - Number(l.discount)))}</Label>
      <Button title="Remove line" variant="danger" disabled={lines.length === 1} onPress={() => { setLines(lines.filter((_, n) => n !== i)); setDirty(true); }} />
    </Section>)}
    <Row>
      <Button title="Add fuel line" variant="secondary" onPress={() => { setLines([...lines, blankLine("fuel")]); setDirty(true); }} />
      <Button title="Add product line" variant="secondary" onPress={() => { setLines([...lines, blankLine("product")]); setDirty(true); }} />
    </Row>
    {tax.showBreakup ? <Section title="GST preview"><Stat label="Subtotal" value={money(tax.subtotal)} /><Stat label="Taxable products" value={money(tax.taxable)} /><Stat label="CGST" value={money(tax.cgst)} /><Stat label="SGST" value={money(tax.sgst)} /></Section> : null}
    <Stat label="Total" value={money(tax.grand)} />
    <FormActions busy={write.busy} close={close} save={() => { void save(); }} title="Issue bill" />
  </Screen>;
}

export function SalesScreen() {
  const { outletId, user } = useSession();
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [range, setRange] = useState({ from: today(), to: today() });
  const [filter, setFilter] = useState("all");
  const [form, setForm] = useState(false);
  const [selected, setSelected] = useState<Document | null>(null);
  const feedback = useFeedback();
  const query = useResource<Document[]>(outletId ? scoped(`/api/documents?kind=sale&from=${range.from}&to=${range.to}`, outletId) : null);
  const close = useFormBack(() => setSelected(null), false, false, !!selected);
  const canSell = ["fuel_sales", "lubricant_sales", "fmcg_sales"].some(p => permitted(user, p));
  if (form) return <SaleForm onBack={() => setForm(false)} onSaved={() => { setForm(false); feedback.setNotice("Sale posted."); }} />;
  if (selected) return <Screen title={selected.docNo || "Sale"} action={<Button title="Back" variant="secondary" onPress={close} />}>
    <ErrorNotice message={feedback.error} />
    <Section><Badge label={selected.status} /><Label>{dateLabel(selected.docDate)} · {selected.mode}</Label><Label>{selected.partyName || "Walk-in"} · {selected.vehicle || "No vehicle"}</Label><Label>Category: {selected.category || "Manual sale"}</Label></Section>
    {selected.lines.map((l, i) => <RecordCard key={l.id ?? i} title={l.productName || l.description || "Product"} subtitle={`${quantity(l.qty)} × ${money(l.rate)}`}><Label>{money(l.amount)}{l.testQty ? ` · Testing ${quantity(l.testQty)}` : ""}</Label></RecordCard>)}
    <Section><Label>Reference: {selected.reference || "—"}</Label><Label>{selected.note || "No note"}</Label><Stat label="Net amount" value={money(selected.net)} /></Section>
    {selected.category?.startsWith("shift_") && <Label muted>Edit this generated sale through its shift entry, not as a separate document.</Label>}
  </Screen>;
  const rows = (query.data ?? []).filter(d => filter === "all" || d.mode === filter);
  const posted = rows.filter(d => !["cancelled", "draft", "rejected", "reversed"].includes(d.status));
  return <Screen title="Sales" subtitle="Saved sales ledger; draft shift entries are not posted sales."
    action={canSell ? <Button title="New sale" onPress={() => setForm(true)} /> : undefined} refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }}>
    <Section><Field label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} /><Field label="To (YYYY-MM-DD)" value={to} onChangeText={setTo} />
      <Button title="Apply dates" variant="secondary" onPress={() => { try { validDate(from); validDate(to); if (from > to) throw new Error("From date must not follow to date."); setRange({ from, to }); feedback.setError(null); } catch (error) { feedback.fail(error); } }} />
      <Picker label="Tender filter" value={filter} options={[{ value: "all", label: "All" }, ...modeOptions]} onChange={setFilter} /></Section>
    <ErrorNotice message={feedback.error} />{feedback.notice && <Label>{feedback.notice}</Label>}<QueryState query={query} />
    <KpiGrid>
      <KpiCard featured label="Posted value" value={money(posted.reduce((sum, d) => sum + d.net, 0))} icon="banknote" />
      <KpiCard label="Sales" value={String(posted.length)} icon="fuel" wash="fuel" />
    </KpiGrid>
    {rows.map(d => <RecordCard key={d.id} title={`${d.docNo || d.partyName || "Walk-in sale"} · ${money(d.net)}`} subtitle={`${dateLabel(d.docDate)} · ${d.mode || "No mode"} · ${d.lines.map(l => l.productName).filter(Boolean).join(", ")}`} badge={d.status} onPress={() => setSelected(d)} />)}
    {!query.isLoading && !rows.length && <Empty text="No saved sales for these filters." />}
  </Screen>;
}

function SaleForm({ onBack, onSaved, preset }: { onBack: () => void; onSaved: () => void; preset?: Product }) {
  const { outletId, user } = useSession();
  const now = useClock();
  const products = useResource<Product[]>(outletId ? scoped("/api/products", outletId) : null);
  const people = useResource<Party[]>(outletId ? scoped("/api/parties?role=credit_customer", outletId) : null);
  const shifts = useResource<Shift[]>(outletId ? scoped("/api/shifts?status=open", outletId) : null);
  const modes = useModes();
  const [shiftId, setShiftId] = useState("");
  const shift = useResource<ShiftDetail>(shiftId ? `/api/shifts/${shiftId}` : null);
  const entry = useResource<{ shift: { dsrLocked: boolean; cashierIds: string[] } }>(shiftId ? `/api/shifts/${shiftId}/entry` : null);
  const attendance = useResource<{ partyId: string; checkOut: string | null }[]>(user?.role === "staff" && outletId ? scoped(`/api/attendance?partyId=${user.id}`, outletId) : null);
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState("cash");
  const [party, setParty] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([{ ...blankLine(), productId: preset?.id ?? "", rate: preset ? String(preset.sellingPrice ?? 0) : "" }]);
  const [dirty, setDirty] = useState(false);
  const write = useWrite();
  const feedback = useFeedback();
  const close = useFormBack(onBack, dirty, write.busy);
  const eligible = (products.data ?? []).filter(p => p.active !== false && permitted(user, p.kind === "fuel" ? "fuel_sales" : p.kind === "fmcg" ? "fmcg_sales" : "lubricant_sales"));
  const change = (set: (value: string) => void) => (value: string) => { set(value); setDirty(true); };
  const patch = (i: number, value: Partial<DraftLine>) => { setLines(lines.map((l, n) => i === n ? { ...l, ...value } : l)); setDirty(true); };
  async function save() {
    try {
      const selectedShift = shift.data;
      if (!selectedShift || !entry.data) throw new Error("Choose an open shift and wait for its assignment check.");
      if (selectedShift.status !== "open" || entry.data.shift.dsrLocked) throw new Error("This shift is not open for sales or its DSR is locked.");
      if (!entry.data.shift.cashierIds.length) throw new Error("Assign a cashier to this shift first.");
      if (user?.role === "staff") {
        if (!selectedShift.duties.some(d => d.partyId === user.id && !d.checkedOutAt && Date.parse(d.windowStart) <= now && now < Date.parse(d.windowEnd))) throw new Error("You are not on active duty for this shift.");
        if (!attendance.data?.some(a => a.partyId === user.id && !a.checkOut)) throw new Error("Check in through Attendance before posting a sale.");
      }
      if (mode === "credit" && (!party || !permitted(user, "credit_sale"))) throw new Error("Choose an authorised credit customer.");
      const savedLines = lines.map(l => {
        const product = eligible.find(p => p.id === l.productId);
        if (!product) throw new Error("Choose an authorised product for every line.");
        const qty = numberInput(l.qty, "Quantity", false), rate = numberInput(l.rate, "Rate", false);
        return { productName: product.name, description: product.name, qty, rate, amount: Math.round(qty * rate * 100) / 100 };
      });
      if (!savedLines.length) throw new Error("Add a sale line.");
      const amount = savedLines.reduce((sum, l) => sum + l.amount, 0);
      await write.save("/api/documents", { outletId, kind: "sale", status: mode === "credit" ? "open" : "paid", shiftId, docDate: validDate(date), mode, partyId: party || undefined, vehicle: vehicle.trim(), reference: reference.trim(), note: note.trim(), amount, net: amount, lines: savedLines });
      onSaved();
    } catch (error) { feedback.fail(error); }
  }
  return <Screen title="New sale" action={<Button title="Cancel" variant="secondary" onPress={close} />}>
    <QueryState query={products} /><QueryState query={shifts} /><QueryState query={modes} /><QueryState query={shift} /><QueryState query={entry} /><QueryState query={attendance} /><ErrorNotice message={feedback.error ?? write.error} />
    <Section><Picker label="Open shift (required)" value={shiftId} options={(shifts.data ?? []).map(s => ({ value: s.id, label: `${s.label} · ${dateLabel(s.startsAt)}` }))} onChange={change(setShiftId)} />
      <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={change(setDate)} />
      <Picker label="Payment mode" value={mode} options={(modes.data ?? []).filter(m => m.active && (m.code !== "credit" || permitted(user, "credit_sale"))).map(m => ({ value: m.code, label: m.name }))} onChange={change(setMode)} />
      <Picker label={mode === "credit" ? "Credit customer (required)" : "Customer (optional)"} value={party} options={[{ value: "", label: "Walk-in" }, ...(people.data ?? []).filter(p => p.active !== false).map(p => ({ value: p.id, label: p.name }))]} onChange={change(setParty)} />
      <Field label="Vehicle" value={vehicle} onChangeText={change(setVehicle)} /><Field label="Reference" value={reference} onChangeText={change(setReference)} /><Field label="Note" value={note} onChangeText={change(setNote)} /></Section>
    {lines.map((l, i) => <Section key={i} title={`Sale line ${i + 1}`}><Picker label="Product" value={l.productId} options={eligible.map(p => ({ value: p.id, label: `${p.name} · ${p.kind}` }))} onChange={id => patch(i, { productId: id, rate: String(eligible.find(p => p.id === id)?.sellingPrice ?? 0) })} />
      <Numeric label="Quantity" value={l.qty} onChange={v => patch(i, { qty: v })} /><Numeric label="Unit rate" value={l.rate} onChange={v => patch(i, { rate: v })} /><Label>{money(Number(l.qty) * Number(l.rate))}</Label>
      <Button title="Remove line" variant="danger" disabled={lines.length === 1} onPress={() => { setLines(lines.filter((_, n) => n !== i)); setDirty(true); }} /></Section>)}
    <Button title="Add product" variant="secondary" onPress={() => { setLines([...lines, blankLine()]); setDirty(true); }} />
    <Stat label="Sale total" value={money(lines.reduce((sum, l) => sum + Number(l.qty) * Number(l.rate), 0))} />
    <FormActions busy={write.busy} close={close} save={() => { void save(); }} title="Post sale" />
  </Screen>;
}

export function ProductsScreen() {
  const { user, outletId } = useSession();
  const query = useResource<Product[]>(outletId ? scoped("/api/products", outletId) : null);
  const [selected, setSelected] = useState<Product | null>(null);
  const [form, setForm] = useState<"new" | "edit" | "stock" | "sale" | null>(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const close = useFormBack(() => setSelected(null), false, false, !!selected);
  if (form === "new" || form === "edit") return <ProductForm product={form === "edit" ? selected ?? undefined : undefined} onBack={() => setForm(null)} onSaved={() => { setForm(null); setSelected(null); }} />;
  if (form === "stock" && selected) return <StockAdjustment product={selected} onBack={() => setForm(null)} onSaved={() => { setForm(null); setSelected(null); }} />;
  if (form === "sale" && selected) return <SaleForm preset={selected} onBack={() => setForm(null)} onSaved={() => { setForm(null); setSelected(null); }} />;
  if (selected) return <Screen title={selected.name} action={<Button title="Back" variant="secondary" onPress={close} />}>
    <Section><Badge label={selected.kind} /><Stat label="On hand" value={`${quantity(selected.onHand)} ${selected.unit ?? ""}`} /><Row><Stat label="Purchase price" value={money(selected.purchasePrice)} /><Stat label="Selling price" value={money(selected.sellingPrice)} /></Row><Label>Minimum stock {quantity(selected.minQty)} · {selected.active === false ? "Inactive" : "Active"}</Label></Section>
    {selected.stockBatches?.map((b, i) => <RecordCard key={i} title={`Batch ${String(b.id ?? i + 1)}`} subtitle={`Quantity ${quantity(Number(b.quantity))}`}><Label>Cost {money(Number(b.purchasePrice))} · Price {money(Number(b.sellingPrice))}</Label></RecordCard>)}
    <Section title="Price history">{selected.priceHistory?.map((p, i) => <Label key={i}>{dateLabel(String(p.day))} · Cost {money(Number(p.purchasePrice))} · Selling {money(Number(p.sellingPrice))}</Label>)}{!selected.priceHistory?.length && <Empty text="No saved price history." />}</Section>
    {managers(user) && <Row><Button title="Edit product / prices" variant="secondary" onPress={() => setForm("edit")} /><Button title="Adjust stock" variant="secondary" onPress={() => setForm("stock")} /></Row>}
    {selected.active !== false && permitted(user, selected.kind === "fmcg" ? "fmcg_sales" : "lubricant_sales") && <Button title="Sell product" onPress={() => setForm("sale")} />}
  </Screen>;
  const rows = (query.data ?? []).filter(p => p.kind !== "fuel" && (kind === "all" || p.kind === kind) && p.name.toLowerCase().includes(search.toLowerCase()));
  return <Screen title="Lube & products" action={managers(user) ? <Button title="New product" onPress={() => setForm("new")} /> : undefined} refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }}>
    <QueryState query={query} /><Field label="Search products" value={search} onChangeText={setSearch} />
    <Picker label="Category" value={kind} options={[{ value: "all", label: "All" }, { value: "lube", label: "Lubricants" }, { value: "fmcg", label: "FMCG" }]} onChange={setKind} />
    {rows.map(p => <RecordCard key={p.id} title={p.name} subtitle={`${quantity(p.onHand)} ${p.unit ?? ""} · ${money(p.sellingPrice)}`} badge={p.active === false ? "Inactive" : (p.onHand ?? 0) <= (p.minQty ?? 0) ? "Low stock" : p.kind} onPress={() => setSelected(p)} />)}
    {!query.isLoading && !rows.length && <Empty text="No products found." />}
  </Screen>;
}
function ProductForm({ product, onBack, onSaved }: { product?: Product; onBack: () => void; onSaved: () => void }) {
  const { outletId, user } = useSession();
  const [name, setName] = useState(product?.name ?? "");
  const [kind, setKind] = useState(product?.kind ?? "lube");
  const [unit, setUnit] = useState(product?.unit ?? "Nos");
  const [purchase, setPurchase] = useState(String(product?.purchasePrice ?? 0));
  const [selling, setSelling] = useState(String(product?.sellingPrice ?? 0));
  const [min, setMin] = useState(String(product?.minQty ?? 0));
  const [gst, setGst] = useState(String((product as (Product & { gst?: number }) | undefined)?.gst ?? 0));
  const [active, setActive] = useState(product?.active !== false ? "yes" : "no");
  const [dirty, setDirty] = useState(false);
  const write = useWrite();
  const feedback = useFeedback();
  const close = useFormBack(onBack, dirty, write.busy);
  const change = (set: (value: string) => void) => (value: string) => { set(value); setDirty(true); };
  async function save() {
    try {
      if (!managers(user)) throw new Error("Only management can change the product catalogue.");
      const gstValue = numberInput(gst, "GST");
      if (gstValue > 100) throw new Error("GST cannot exceed 100%.");
      await write.save(product ? `/api/products/${product.id}` : "/api/products", {
        outletId, name: required(name, "Product name"), ...(product ? {} : { kind }), unit: required(unit, "Unit"),
        purchasePrice: numberInput(purchase, "Purchase price"), sellingPrice: numberInput(selling, "Selling price"), gst: gstValue, ...(!product ? { minQty: numberInput(min, "Minimum quantity") } : {}), active: active === "yes",
      }, product ? "PATCH" : "POST");
      onSaved();
    } catch (error) { feedback.fail(error); }
  }
  return <Screen title={product ? "Edit product" : "New product"}><ErrorNotice message={feedback.error ?? write.error} />
    <Section><Field label="Name" value={name} onChangeText={change(setName)} /><Picker label="Category" value={kind} disabled={!!product} options={[{ value: "lube", label: "Lubricant" }, { value: "fmcg", label: "FMCG" }]} onChange={change(setKind)} />
      <Field label="Unit" value={unit} onChangeText={change(setUnit)} /><Numeric label="Purchase price" value={purchase} onChange={change(setPurchase)} /><Numeric label="Selling price" value={selling} onChange={change(setSelling)} /><Numeric label="GST %" value={gst} onChange={change(setGst)} />{!product && <Numeric label="Minimum stock" value={min} onChange={change(setMin)} />}
      {product && <Picker label="Active" value={active} options={[{ value: "yes", label: "Active" }, { value: "no", label: "Inactive" }]} onChange={change(setActive)} />}
      <Label muted>Use stock adjustment or purchases for stock movements. Saving prices does not change quantity.</Label></Section>
    <FormActions busy={write.busy} close={close} save={() => { void save(); }} />
  </Screen>;
}
function StockAdjustment({ product, onBack, onSaved }: { product: Product; onBack: () => void; onSaved: () => void }) {
  const { outletId, user } = useSession();
  const [direction, setDirection] = useState("add");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const write = useWrite();
  const feedback = useFeedback();
  const close = useFormBack(onBack, !!qty || !!reason, write.busy);
  async function save() {
    try {
      if (!managers(user)) throw new Error("You cannot adjust product stock.");
      const amount = numberInput(qty, "Quantity", false);
      if (direction === "remove" && amount > (product.onHand ?? 0)) throw new Error("Cannot remove more stock than is on hand.");
      const signed = direction === "remove" ? -amount : amount;
      const note = required(reason, "Reason");
      await write.save("/api/documents", { outletId, kind: "adjustment", category: "stock", amount: 0, net: 0, note,
        lines: [{ productName: product.name, description: note, qty: signed, rate: 0, amount: 0, stockQty: signed }] });
      onSaved();
    } catch (error) { feedback.fail(error); }
  }
  return <Screen title={`Adjust ${product.name}`}><ErrorNotice message={feedback.error ?? write.error} />
    <Section><Label>On hand {quantity(product.onHand)}</Label><Picker label="Direction" value={direction} options={[{ value: "add", label: "Add stock" }, { value: "remove", label: "Remove stock" }]} onChange={setDirection} />
      <Numeric label="Quantity" value={qty} onChange={setQty} /><Field label="Reason (required)" value={reason} onChangeText={setReason} multiline /></Section>
    <FormActions busy={write.busy} close={close} save={() => { void save(); }} title="Post adjustment" />
  </Screen>;
}
