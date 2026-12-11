import React, { useRef, useState } from "react";
import { Alert, Dimensions, Modal, Pressable, Share, StyleSheet, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { api, scoped } from "../../core/api";
import { invalidateWriteEffects, useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { money, quantity, today, validDate, required, numberInput, dateLabel } from "../../core/format";
import type { Product, Document, Party, Shift } from "../../core/types";
import {
  DateField, DateRangeBar, DeskCard, DeskRow, DeskSearch, Empty, ErrorNotice, Field, FilterChips, TimeField,
  InfoRows, KpiCard, KpiGrid, Label, Picker, Button, Row, Screen, Section, Stamp, Stat, SummaryList, useDateRange,
} from "../../ui";
import { Icon, type IconName } from "../../ui/icon";
import { Text } from "../../ui/typography";
import { colors, surface } from "../../ui/theme";
import { FormActions, Numeric, QueryState, managers, permitted, useClock, useFeedback, useFormBack } from "./common";
import { isShopSale, LubeProductCard, LubeSaleDetail, LubeSalesPanel, LubeSectionTabs, LubeStockDetail, LubeStockPanel, LubeTopSellers, ProductMark, type LubeTab, type StockView } from "./lube-sections";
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
  const [status, setStatus] = useState("all");
  const write = useWrite();
  const feedback = useFeedback();
  const [sharing, setSharing] = useState(false);
  const canWrite = permitted(user, "invoice_generation");
  useFormBack(() => setSelected(null), false, write.busy || sharing, !!selected);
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
    return <Screen title={selected.billNo}>
    <ErrorNotice message={feedback.error ?? write.error} />{feedback.notice && <Label>{feedback.notice}</Label>}
    <DeskCard title={selected.cancelledAt ? "Cancelled" : "Issued"} hint={new Date(selected.billedAt).toLocaleString()}>
      <InfoRows rows={[
        { label: "Customer", value: selected.customerName || "Walk-in customer" },
        { label: "Vehicle", value: selected.vehicleNo || "No vehicle" },
        { label: "Mobile", value: selected.mobile || "No mobile" },
        { label: "Payment", value: selected.paymentMode },
        { label: "Nozzle", value: selected.pumpNozzle || "—" },
        { label: "Attendant", value: selected.attendant || "—" },
      ]} />
    </DeskCard>
    {selected.lines.map((l, i) => <DeskRow key={i} title={l.fuel} subtitle={`${l.kind === "product" ? "Product" : "Fuel"} · ${quantity(l.qty)} × ${money(l.rate)}`}
      meta={`Discount ${money(l.discount)}`} amount={money(l.amount)} />)}
    {tax.showBreakup ? <DeskCard title="GST breakup"><SummaryList rows={[
      { label: "Subtotal", value: money(tax.subtotal) },
      { label: "Taxable (products only)", value: money(tax.taxable) },
      { label: `CGST @ ${tax.rate / 2}%`, value: money(tax.cgst) },
      { label: `SGST @ ${tax.rate / 2}%`, value: money(tax.sgst) },
    ]} footer={{ label: "Bill total", value: money(tax.grand) }} /></DeskCard> : <Stat label="Bill total" value={money(tax.grand)} />}
    <Button title="Share PDF bill" busy={sharing} onPress={() => { void shareBill(selected); }} />
    {!selected.cancelledAt && <Button title="Share public bill link" variant="secondary" busy={sharing} onPress={() => { void shareLink(selected); }} />}
    {!selected.cancelledAt && canWrite && <Button title="Cancel bill" variant="danger" busy={write.busy} onPress={() => Alert.alert("Cancel bill?", "The saved bill will remain in history marked cancelled. Public links stop working.", [{ text: "Keep bill", style: "cancel" }, { text: "Cancel bill", style: "destructive", onPress: () => { void cancel(selected); } }])} />}
  </Screen>;
  }
  const rows = (query.data?.bills ?? []).filter(b => {
    if (status === "issued" && b.cancelledAt) return false;
    if (status === "cancelled" && !b.cancelledAt) return false;
    if (status !== "all" && status !== "issued" && status !== "cancelled" && b.paymentMode !== status) return false;
    return `${b.billNo} ${b.customerName ?? ""} ${b.vehicleNo ?? ""} ${b.mobile ?? ""}`.toLowerCase().includes(search.toLowerCase());
  });
  const modes = [...new Set((query.data?.bills ?? []).map(b => b.paymentMode).filter(Boolean))];
  return <Screen title="Billing" subtitle="Latest 200 server bills. Customer bills are separate from sales accounting and do not post a sale."
    action={canWrite ? <Button title="New bill" disabled={!query.data} onPress={() => setForm(true)} /> : undefined}
    refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }}>
    <QueryState query={query} />
    <KpiGrid>
      <KpiCard featured label="Bills" value={String(rows.length)} icon="receipt-outline" />
      <KpiCard label="Issued value" value={money(rows.filter(b => !b.cancelledAt).reduce((n, b) => n + b.total, 0))} icon="banknote" wash="cash" />
    </KpiGrid>
    <DeskSearch value={search} onChangeText={setSearch} placeholder="Search bill, vehicle or mobile" />
    <FilterChips value={status} onChange={setStatus} options={[
      { value: "all", label: "All" }, { value: "issued", label: "Issued" }, { value: "cancelled", label: "Cancelled" },
      ...modes.map(mode => ({ value: mode, label: mode })),
    ]} />
    {query.data ? <Label muted>Next bill: {query.data.nextBillNo}</Label> : null}
    {rows.map(b => <DeskRow key={b.id} title={b.billNo} subtitle={`${dateLabel(b.billedAt)} · ${b.customerName || "Walk-in"} · ${b.vehicleNo ?? ""}`}
      amount={money(b.total)} badge={b.cancelledAt ? "Cancelled" : b.paymentMode} onPress={() => { feedback.setError(null); feedback.setNotice(null); setSelected(b); }} />)}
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
  return <Screen title={`New bill · ${book.nextBillNo}`}>
    <QueryState query={products} /><QueryState query={modes} /><ErrorNotice message={feedback.error ?? write.error} />
    <Section><DateField label="Date" value={date} onChange={change(setDate)} /><TimeField label="Time (IST)" value={time} onChange={change(setTime)} />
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
  const period = useDateRange("today");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(false);
  const [selected, setSelected] = useState<Document | null>(null);
  const feedback = useFeedback();
  const query = useResource<Document[]>(outletId ? scoped(`/api/documents?kind=sale&from=${period.from}&to=${period.to}`, outletId) : null);
  useFormBack(() => setSelected(null), false, false, !!selected);
  const canSell = ["fuel_sales", "lubricant_sales", "fmcg_sales"].some(p => permitted(user, p));
  if (form) return <SaleForm onBack={() => setForm(false)} onSaved={() => { setForm(false); feedback.setNotice("Sale posted."); }} />;
  if (selected) return <Screen title={selected.docNo || "Sale"}>
    <ErrorNotice message={feedback.error} />
    <DeskCard title={selected.status} hint={`${dateLabel(selected.docDate)} · ${selected.mode || "No mode"}`}>
      <InfoRows rows={[
        { label: "Customer", value: selected.partyName || "Walk-in" },
        { label: "Vehicle", value: selected.vehicle || "No vehicle" },
        { label: "Category", value: selected.category || "Manual sale" },
        { label: "Reference", value: selected.reference || "—" },
        { label: "Note", value: selected.note || "No note" },
      ]} />
    </DeskCard>
    {selected.lines.map((l, i) => <DeskRow key={l.id ?? i} title={l.productName || l.description || "Product"} subtitle={`${quantity(l.qty)} × ${money(l.rate)}`}
      meta={l.testQty ? `Testing ${quantity(l.testQty)}` : undefined} amount={money(l.amount)} />)}
    <Stat label="Net amount" value={money(selected.net)} />
    {selected.category?.startsWith("shift_") && <Label muted>Edit this generated sale through its shift entry, not as a separate document.</Label>}
  </Screen>;
  const rows = (query.data ?? []).filter(d => (filter === "all" || d.mode === filter)
    && `${d.docNo} ${d.partyName} ${d.vehicle} ${d.lines.map(l => l.productName).join(" ")}`.toLowerCase().includes(search.toLowerCase()));
  const posted = rows.filter(d => !["cancelled", "draft", "rejected", "reversed"].includes(d.status));
  return <Screen title="Sales" subtitle="Saved sales ledger; draft shift entries are not posted sales."
    action={canSell ? <Button title="New sale" onPress={() => setForm(true)} /> : undefined} refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }}>
    <DateRangeBar range={period.range} from={period.from} to={period.to} onRange={period.setRange} onFrom={period.setCustomFrom} onTo={period.setCustomTo} />
    <FilterChips value={filter} onChange={setFilter} options={[{ value: "all", label: "All tenders" }, ...modeOptions]} />
    <DeskSearch value={search} onChangeText={setSearch} placeholder="Search invoice, customer or product" />
    <ErrorNotice message={feedback.error} />{feedback.notice && <Label>{feedback.notice}</Label>}<QueryState query={query} />
    <KpiGrid>
      <KpiCard featured label="Posted value" value={money(posted.reduce((sum, d) => sum + d.net, 0))} icon="banknote" />
      <KpiCard label="Sales" value={String(posted.length)} icon="fuel" wash="fuel" />
    </KpiGrid>
    {rows.map(d => <DeskRow key={d.id} title={d.docNo || d.partyName || "Walk-in sale"} subtitle={`${dateLabel(d.docDate)} · ${d.mode || "No mode"} · ${d.lines.map(l => l.productName).filter(Boolean).join(", ")}`}
      amount={money(d.net)} badge={d.status} onPress={() => setSelected(d)} />)}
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
  return <Screen title="New sale">
    <QueryState query={products} /><QueryState query={shifts} /><QueryState query={modes} /><QueryState query={shift} /><QueryState query={entry} /><QueryState query={attendance} /><ErrorNotice message={feedback.error ?? write.error} />
    <Section><Picker label="Open shift (required)" value={shiftId} options={(shifts.data ?? []).map(s => ({ value: s.id, label: `${s.label} · ${dateLabel(s.startsAt)}` }))} onChange={change(setShiftId)} />
      <DateField label="Date" value={date} onChange={change(setDate)} />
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
  const documents = useResource<Document[]>(outletId ? scoped("/api/documents?kind=sale,purchase,adjustment", outletId) : null);
  const [selected, setSelected] = useState<Product | null>(null);
  const [stockView, setStockView] = useState<StockView | null>(null);
  const [sale, setSale] = useState<Document | null>(null);
  const [newSale, setNewSale] = useState(false);
  const [tab, setTab] = useState<LubeTab>("overview");
  const [form, setForm] = useState<"new" | "edit" | "stock" | "sale" | null>(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const [stock, setStock] = useState("all");
  useFormBack(() => { if (selected) setSelected(null); else { setSale(null); setStockView(null); } }, false, false, !!selected || !!sale || !!stockView);
  const canSell = permitted(user, "lubricant_sales") || permitted(user, "fmcg_sales");
  if (form === "new" || form === "edit") return <ProductForm product={form === "edit" ? selected ?? undefined : undefined} onBack={() => setForm(null)} onSaved={() => { setForm(null); setSelected(null); }} />;
  if (form === "stock" && selected) return <StockAdjustment product={selected} onBack={() => setForm(null)} onSaved={() => { setForm(null); setSelected(null); }} />;
  if (form === "sale" && selected) return <SaleForm preset={selected} onBack={() => setForm(null)} onSaved={() => { setForm(null); setSelected(null); }} />;
  if (newSale) return <SaleForm onBack={() => setNewSale(false)} onSaved={() => setNewSale(false)} />;
  if (sale) return <LubeSaleDetail sale={sale} products={query.data ?? []} />;
  if (selected) {
    const live = (query.data ?? []).find(item => item.id === selected.id) ?? selected;
    return <ProductDetail
      product={live}
      canManage={managers(user)}
      canSell={live.active !== false && permitted(user, live.kind === "fmcg" ? "fmcg_sales" : "lubricant_sales")}
      onEdit={() => setForm("edit")}
      onStock={() => setForm("stock")}
      onSell={() => setForm("sale")}
    />;
  }
  if (stockView) return <LubeStockDetail view={stockView} products={query.data ?? []} documents={documents.data ?? []}
    onOpenProduct={product => setSelected(product)} />;
  const catalog = (query.data ?? []).filter(p => p.kind !== "fuel");
  const rows = catalog.filter(p => (kind === "all" || p.kind === kind) && p.name.toLowerCase().includes(search.toLowerCase())
    && (stock === "all" || (stock === "low" ? (p.onHand ?? 0) <= (p.minQty ?? 0) : p.active === false)));
  const action = tab === "overview" && managers(user) ? <Button title="Add new" onPress={() => setForm("new")} />
    : tab === "sales" && canSell ? <Button title="New sale" onPress={() => setNewSale(true)} />
    : <View style={{ height: 44 }} />;
  const day = today();
  const monthStart = `${day.slice(0, 7)}-01`;
  const shopSales = (documents.data ?? []).filter(doc => isShopSale(doc, catalog));
  const stockValue = catalog.reduce((sum, product) => {
    const batches = product.stockBatches ?? [];
    if (batches.length) return sum + batches.reduce((total, batch) => total + Number(batch.quantity ?? 0) * Number(batch.sellingPrice ?? 0), 0);
    return sum + (product.onHand ?? 0) * (product.sellingPrice ?? 0);
  }, 0);
  const lowStock = catalog.filter(product => (product.onHand ?? 0) <= (product.minQty ?? 0));
  const todaySales = shopSales.reduce((sum, sale) => String(sale.docDate || "").slice(0, 10) === day ? sum + sale.net : sum, 0);
  const monthSales = shopSales.reduce((sum, sale) => {
    const saleDay = String(sale.docDate || "").slice(0, 10);
    return saleDay >= monthStart && saleDay <= day ? sum + sale.net : sum;
  }, 0);
  return <Screen title="Lube & products" action={action} refreshing={query.isRefetching || documents.isRefetching} onRefresh={() => { void query.refetch(); void documents.refetch(); }}>
    <LubeSectionTabs value={tab} onChange={setTab} />
    <QueryState query={query} />
    {tab === "overview" ? <>
      <QueryState query={documents} />
      <KpiGrid>
        <KpiCard featured label="Total products" value={String(catalog.length)} icon="oil" />
        <KpiCard label="Stock value" value={money(stockValue)} icon="package" wash="cash" />
        <KpiCard label="Low stock" value={String(lowStock.length)} icon="warning-outline" wash="alert" trend={{ tone: lowStock.length ? "warn" : "ok", label: lowStock.length ? "Alert" : "Clear" }} />
        <KpiCard label="Today's sales" value={money(todaySales)} icon="banknote" wash="fuel" />
        <KpiCard label="This month" value={money(monthSales)} icon="shopping-cart" wash="shop" />
      </KpiGrid>
      <LubeTopSellers products={catalog} documents={documents.data ?? []} onOpen={setSelected} />
      <DeskSearch value={search} onChangeText={setSearch} placeholder="Search products" />
      <FilterChips label="Category" value={kind} onChange={setKind} options={[{ value: "all", label: "All categories" }, { value: "lube", label: "Lubricants" }, { value: "fmcg", label: "FMCG" }]} />
      <FilterChips label="Stock" value={stock} onChange={setStock} options={[{ value: "all", label: "All stock" }, { value: "low", label: "Low stock" }, { value: "inactive", label: "Inactive" }]} />
      {rows.map(p => <LubeProductCard key={p.id} product={p} onPress={() => setSelected(p)} />)}
      {!query.isLoading && !rows.length && <Empty text="No products found." />}
    </> : null}
    {tab === "stock" ? <>
      <QueryState query={documents} />
      <LubeStockPanel products={query.data ?? []} documents={documents.data ?? []} loading={documents.isLoading || query.isLoading} onOpen={setSelected} onOpenStock={setStockView} />
    </> : null}
    {tab === "sales" ? <>
      <QueryState query={documents} />
      <LubeSalesPanel products={query.data ?? []} documents={documents.data ?? []} loading={documents.isLoading || query.isLoading} onOpen={setSale} />
    </> : null}
  </Screen>;
}
function productKindLabel(kind: string) {
  if (kind === "lube") return "Lubricant";
  if (kind === "fmcg") return "FMCG";
  return kind.replace(/_/g, " ");
}

function ProductActions({ actions }: { actions: { label: string; icon: IconName; onPress: () => void }[] }) {
  const anchor = useRef<{ measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void } | null>(null);
  const closedAt = useRef(0);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, left: 0 });
  if (!actions.length) return null;

  function close() {
    closedAt.current = Date.now();
    setOpen(false);
  }

  function toggle() {
    if (Date.now() - closedAt.current < 350) return;
    if (open) {
      close();
      return;
    }
    anchor.current?.measureInWindow((x, y, width, height) => {
      const window = Dimensions.get("window");
      const menuWidth = 196;
      const menuHeight = actions.length * 46 + 8;
      const left = Math.max(12, Math.min(x + width - menuWidth, window.width - menuWidth - 12));
      const below = y + height + 6;
      const top = below + menuHeight > window.height - 12 ? Math.max(12, y - menuHeight - 6) : below;
      setPlace({ top, left });
      setOpen(true);
    });
  }

  return <>
    <View ref={node => { anchor.current = node as typeof anchor.current; }} collapsable={false}>
      <Pressable accessibilityRole="button" accessibilityLabel="Actions" accessibilityState={{ expanded: open }} onPress={toggle}
        style={({ pressed }) => [productStyles.actionsButton, pressed && productStyles.pressed]}>
        <Text style={productStyles.actionsLabel}>Actions</Text>
        <Icon name="chevron-down" size={16} color={colors.ink} />
      </Pressable>
    </View>
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <View style={productStyles.menuRoot} pointerEvents="box-none">
        <Pressable accessibilityRole="button" accessibilityLabel="Close actions" pointerEvents="auto" onPress={close} onPressIn={close} style={productStyles.backdrop} />
        <View style={[productStyles.menu, { top: place.top, left: place.left }]}>
          {actions.map((action, index) => <Pressable key={action.label} accessibilityRole="button" onPress={() => { close(); action.onPress(); }}
            style={({ pressed }) => [productStyles.menuItem, index > 0 && productStyles.menuSplit, pressed && productStyles.pressed]}>
            <Icon name={action.icon} size={16} color={colors.primary} />
            <Text style={productStyles.menuLabel}>{action.label}</Text>
          </Pressable>)}
        </View>
      </View>
    </Modal>
  </>;
}

type PickedImage = { uri: string; name: string; mimeType: string; base64: string };

function imageMime(asset: { mimeType?: string | null; name?: string | null }) {
  const mime = (asset.mimeType || "").toLowerCase();
  if (mime === "image/jpg") return "image/jpeg";
  if (mime === "image/png" || mime === "image/jpeg" || mime === "image/webp") return mime;
  const name = (asset.name || "").toLowerCase();
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (!mime || mime === "image/*") return "image/jpeg";
  throw new Error("Choose a PNG, JPEG or WebP image.");
}

async function assetBase64(asset: DocumentPicker.DocumentPickerAsset) {
  if (asset.base64) return asset.base64.includes(",") ? asset.base64.slice(asset.base64.indexOf(",") + 1) : asset.base64;
  if (asset.uri.startsWith("data:")) return asset.uri.slice(asset.uri.indexOf(",") + 1);
  const file = new File(asset.uri);
  if (file.size > 8 * 1024 * 1024) throw new Error("Choose an image under 8 MB.");
  return file.base64();
}

async function pickProductImage(): Promise<PickedImage | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ["image/png", "image/jpeg", "image/webp"],
    copyToCacheDirectory: true,
    multiple: false,
    base64: true,
  });
  if (picked.canceled || !picked.assets[0]) return null;
  const asset = picked.assets[0];
  if ((asset.size ?? 0) > 8 * 1024 * 1024) throw new Error("Choose an image under 8 MB.");
  const mimeType = imageMime(asset);
  const base64 = await assetBase64(asset);
  if (!base64) throw new Error("The selected image could not be read.");
  const uri = asset.uri.startsWith("data:") || asset.uri.startsWith("blob:") || asset.uri.startsWith("file:") || asset.uri.startsWith("http")
    ? asset.uri
    : `data:${mimeType};base64,${base64}`;
  return { uri: asset.uri.startsWith("content:") ? `data:${mimeType};base64,${base64}` : uri, name: asset.name || "product.jpg", mimeType, base64 };
}

async function saveProductImage(outletId: string, productId: string, image: PickedImage | null, clear: boolean) {
  if (image) {
    const uploaded = await api<{ id: string; key: string }>("/api/files", {
      method: "POST",
      body: { outletId, kind: "product", name: image.name, contentType: image.mimeType, data: image.base64 },
    });
    await api(`/api/products/${productId}`, { method: "PATCH", body: { outletId, imageKey: uploaded.key } });
    return;
  }
  if (clear) await api(`/api/products/${productId}`, { method: "PATCH", body: { outletId, imageKey: "" } });
}

function ProductDetail({ product, canManage, canSell, onEdit, onStock, onSell }: {
  product: Product; canManage: boolean; canSell: boolean;
  onEdit: () => void; onStock: () => void; onSell: () => void;
}) {
  const inactive = product.active === false;
  const onHand = product.onHand ?? 0;
  const minQty = product.minQty ?? 0;
  const low = onHand <= minQty;
  const unit = product.unit?.trim() || "units";
  const purchase = product.purchasePrice ?? 0;
  const selling = product.sellingPrice ?? 0;
  const margin = selling - purchase;
  const stockValue = onHand * purchase;
  const ceiling = Math.max(minQty * 2, minQty, onHand, 1);
  const fill = Math.max(0, Math.min(1, onHand / ceiling));
  const batches = product.stockBatches ?? [];
  const history = product.priceHistory ?? [];
  const actions = [
    ...(canSell ? [{ label: "Sell product", icon: "shopping-cart" as IconName, onPress: onSell }] : []),
    ...(canManage ? [
      { label: "Edit prices", icon: "pricetag-outline" as IconName, onPress: onEdit },
      { label: "Adjust stock", icon: "package" as IconName, onPress: onStock },
    ] : []),
  ];
  const { outletId, user } = useSession();
  const feedback = useFeedback();
  const [imageBusy, setImageBusy] = useState(false);
  const metrics: { label: string; value: string; icon: IconName; hint?: string; wash: string; tint: string }[] = [
    { label: "Purchase price", value: money(purchase), icon: "cash", wash: "#ecfdf5", tint: "#047857" },
    { label: "Margin", value: money(margin), icon: "pricetag-outline", wash: "#eff6ff", tint: "#1d4ed8", hint: selling ? `${Math.round((margin / selling) * 100)}% of sell price` : undefined },
    { label: "Minimum stock", value: `${quantity(minQty)} ${unit}`, icon: "alert-circle", wash: "#fffbeb", tint: "#a16207" },
    { label: "Stock value", value: money(stockValue), icon: "package", wash: "#f5f3ff", tint: "#6d28d9" },
  ];

  async function changeImage(clear = false) {
    if (!outletId || imageBusy) return;
    setImageBusy(true);
    feedback.setError(null);
    try {
      if (clear) {
        await saveProductImage(outletId, product.id, null, true);
      } else {
        const image = await pickProductImage();
        if (!image) return;
        await saveProductImage(outletId, product.id, image, false);
      }
      await invalidateWriteEffects(user?.id, ["products"]);
      feedback.setNotice(clear ? "Product image removed." : "Product image saved.");
    } catch (error) { feedback.fail(error); }
    finally { setImageBusy(false); }
  }

  return <Screen title={product.name} showHeading={false}>
    <ErrorNotice message={feedback.error} />{feedback.notice ? <Label>{feedback.notice}</Label> : null}
    <View style={productStyles.hero}>
      <View style={productStyles.heroTop}>
        <ProductMark uri={product.imageUrl} name={product.name} size={64} muted={inactive} />
        <View style={productStyles.flex}>
          <Text style={productStyles.name} numberOfLines={2}>{product.name}</Text>
          <Text style={productStyles.kind}>{productKindLabel(product.kind)} · {unit}</Text>
        </View>
        <ProductActions actions={actions} />
      </View>
      <View style={productStyles.stamps}>
        <Stamp label={inactive ? "Inactive" : "Active"} tone={inactive ? "ink" : "ok"} />
        {low && !inactive ? <Stamp label="Low stock" tone="warn" /> : <Stamp label="In stock" tone={inactive ? "ink" : "ok"} />}
        <Stamp label={productKindLabel(product.kind)} tone="ink" />
      </View>
      <View style={productStyles.heroStats}>
        <View style={productStyles.flex}>
          <Text style={productStyles.caption}>Selling price</Text>
          <Text style={productStyles.price}>{money(selling)}</Text>
        </View>
        <View style={productStyles.hand}>
          <Text style={productStyles.caption}>On hand</Text>
          <Text style={[productStyles.handValue, low && !inactive && productStyles.handLow]} numberOfLines={1}>
            {quantity(onHand)} <Text style={productStyles.unit}>{unit}</Text>
          </Text>
        </View>
      </View>
      <View style={productStyles.track} accessibilityLabel={`Stock ${quantity(onHand)} of minimum ${quantity(minQty)}`}>
        <View style={[productStyles.fill, { width: `${Math.round(fill * 100)}%` }, low && !inactive && productStyles.fillLow]} />
      </View>
      <Text style={productStyles.stockHint}>
        {low && !inactive
          ? `Below the minimum of ${quantity(minQty)} ${unit}`
          : `Minimum stock: ${quantity(minQty)} ${unit}`}
      </Text>
      {canManage ? <View style={productStyles.imageActions}>
        <Button title={product.imageUrl ? "Change image" : "Upload image"} variant="secondary" busy={imageBusy} onPress={() => { void changeImage(); }} />
        {product.imageUrl ? <Button title="Remove image" variant="secondary" disabled={imageBusy} onPress={() => { void changeImage(true); }} /> : null}
      </View> : null}
    </View>

    <View style={productStyles.metrics}>
      {metrics.map(metric => <View key={metric.label} style={[productStyles.metric, { backgroundColor: metric.wash }]}>
        <View style={[productStyles.metricIcon, { backgroundColor: "#ffffff" }]}><Icon name={metric.icon} size={16} color={metric.tint} /></View>
        <Text style={productStyles.caption}>{metric.label}</Text>
        <Text style={productStyles.metricValue} numberOfLines={1}>{metric.value}</Text>
        {metric.hint ? <Text style={productStyles.metricHint} numberOfLines={1}>{metric.hint}</Text> : null}
      </View>)}
    </View>

    <View style={productStyles.card}>
      <View style={productStyles.cardHead}>
        <Text style={productStyles.cardTitle}>Stock batches</Text>
        <Text style={productStyles.cardHint}>{batches.length ? `${batches.length} batch${batches.length === 1 ? "" : "es"}` : "None recorded"}</Text>
      </View>
      {batches.length ? batches.map((batch, index) => {
        const label = batch.batchNo != null ? String(batch.batchNo) : `Batch ${String(batch.id ?? index + 1)}`;
        return <View key={String(batch.id ?? index)} style={[productStyles.line, index > 0 && productStyles.lineSplit]}>
          <View style={productStyles.batchMark}><Icon name="package" size={16} color={colors.primary} /></View>
          <View style={productStyles.flex}>
            <Text style={productStyles.lineTitle}>{label}</Text>
            <Text style={productStyles.lineSub}>Cost {money(Number(batch.purchasePrice))} · Sell {money(Number(batch.sellingPrice))}</Text>
          </View>
          <Text style={productStyles.lineAmount}>{quantity(Number(batch.quantity))} {unit}</Text>
        </View>;
      }) : <Text style={productStyles.empty}>No stock batches are recorded for this product.</Text>}
    </View>

    <View style={productStyles.card}>
      <View style={productStyles.cardHead}>
        <Text style={productStyles.cardTitle}>Price history</Text>
        <Text style={productStyles.cardHint}>{history.length ? "Cost and selling price by day" : "No saved changes"}</Text>
      </View>
      {history.length ? history.map((entry, index) => <View key={`${String(entry.day)}-${index}`} style={[productStyles.line, index > 0 && productStyles.lineSplit]}>
        <View style={productStyles.flex}>
          <Text style={productStyles.lineTitle}>{dateLabel(String(entry.day))}</Text>
          <Text style={productStyles.lineSub}>Cost {money(Number(entry.purchasePrice))}</Text>
        </View>
        <Text style={productStyles.lineAmount}>{money(Number(entry.sellingPrice))}</Text>
      </View>) : <Text style={productStyles.empty}>No saved price history.</Text>}
    </View>
  </Screen>;
}

const productStyles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  hero: { ...surface, padding: 16, gap: 14 },
  heroTop: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  actionsButton: { minHeight: 36, borderRadius: 10, backgroundColor: colors.subtle, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 4 },
  actionsLabel: { fontSize: 13, fontWeight: "700", color: colors.ink },
  pressed: { opacity: 0.75 },
  menuRoot: { flex: 1, width: "100%", height: "100%" },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  menu: { position: "absolute", width: 196, backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 4, shadowColor: "#333333", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.14, shadowRadius: 18, elevation: 8, borderWidth: 1, borderColor: colors.border },
  menuItem: { minHeight: 46, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  menuSplit: { borderTopWidth: 1, borderTopColor: colors.border },
  menuLabel: { fontSize: 14, fontWeight: "600", color: colors.ink },
  mark: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  markMuted: { backgroundColor: colors.subtle },
  name: { fontSize: 20, fontWeight: "700", color: colors.ink },
  kind: { fontSize: 13, color: colors.muted, marginTop: 2 },
  stamps: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  heroStats: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  caption: { fontSize: 12, fontWeight: "600", color: colors.muted },
  price: { fontSize: 22, fontWeight: "700", color: colors.ink, marginTop: 2 },
  hand: { alignItems: "flex-end", flexShrink: 0, maxWidth: "46%" },
  handValue: { fontSize: 22, fontWeight: "700", color: colors.ink, marginTop: 2, textAlign: "right" },
  handLow: { color: colors.warning },
  unit: { fontSize: 13, fontWeight: "600", color: colors.muted },
  track: { height: 8, borderRadius: 999, backgroundColor: colors.subtle, overflow: "hidden" },
  fill: { height: 8, borderRadius: 999, backgroundColor: colors.success },
  fillLow: { backgroundColor: colors.orange },
  stockHint: { fontSize: 12, color: colors.muted, marginTop: -6 },
  imageActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  imagePick: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.primaryLight, borderRadius: 14, padding: 12 },
  imagePickBody: { flex: 1, minWidth: 0, gap: 8 },
  imagePickTitle: { fontSize: 14, fontWeight: "700", color: colors.ink },
  imagePickHint: { fontSize: 12, color: colors.muted },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { ...surface, width: "48%", flexGrow: 1, padding: 14, gap: 4 },
  metricIcon: { width: 28, height: 28, borderRadius: 9, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  metricValue: { fontSize: 14, fontWeight: "600", color: colors.ink },
  metricHint: { fontSize: 11, color: colors.muted },
  card: { ...surface, padding: 16, gap: 4 },
  cardHead: { gap: 2, marginBottom: 6 },
  cardTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  cardHint: { fontSize: 12, color: colors.muted },
  line: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  lineSplit: { borderTopWidth: 1, borderTopColor: colors.border },
  batchMark: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  lineTitle: { fontSize: 15, fontWeight: "600", color: colors.ink },
  lineSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  lineAmount: { fontSize: 14, fontWeight: "700", color: colors.ink },
  empty: { fontSize: 13, lineHeight: 18, color: colors.muted, paddingVertical: 6 },
});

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
  const [image, setImage] = useState<PickedImage | null>(null);
  const [clearImage, setClearImage] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [dirty, setDirty] = useState(false);
  const write = useWrite();
  const feedback = useFeedback();
  const close = useFormBack(onBack, dirty, write.busy || picking);
  const change = (set: (value: string) => void) => (value: string) => { set(value); setDirty(true); };
  const preview = image?.uri ?? (clearImage ? null : product?.imageUrl);
  async function chooseImage() {
    setPicking(true);
    feedback.setError(null);
    try {
      const next = await pickProductImage();
      if (!next) return;
      setImage(next);
      setClearImage(false);
      setDirty(true);
    } catch (error) { feedback.fail(error); }
    finally { setPicking(false); }
  }
  async function save() {
    try {
      if (!managers(user)) throw new Error("Only management can change the product catalogue.");
      if (!outletId) throw new Error("Choose an outlet before saving this product.");
      const gstValue = numberInput(gst, "GST");
      if (gstValue > 100) throw new Error("GST cannot exceed 100%.");
      const existingId = product?.id ?? createdId;
      const payload = {
        outletId, name: required(name, "Product name"), ...(existingId ? {} : { kind }), unit: required(unit, "Unit"),
        purchasePrice: numberInput(purchase, "Purchase price"), sellingPrice: numberInput(selling, "Selling price"), gst: gstValue,
        ...(!existingId ? { minQty: numberInput(min, "Minimum quantity") } : {}), active: active === "yes",
      };
      let id = existingId;
      if (existingId) await write.save(`/api/products/${existingId}`, payload, "PATCH");
      else {
        const created = await write.save<{ id: string }>("/api/products", payload, "POST");
        id = created.id;
        setCreatedId(created.id);
      }
      if (!id) throw new Error("The product was saved without an id, so the image could not be attached.");
      if (image || clearImage) {
        await saveProductImage(outletId, id, image, clearImage && !image);
        await invalidateWriteEffects(user?.id, ["products"]);
      }
      onSaved();
    } catch (error) { feedback.fail(error); }
  }
  return <Screen title={product ? "Edit product" : "New product"}><ErrorNotice message={feedback.error ?? write.error} />
    <Section>
      <View style={productStyles.imagePick}>
        <ProductMark uri={preview} name={name || "Product"} size={72} />
        <View style={productStyles.imagePickBody}>
          <Text style={productStyles.imagePickTitle}>Product image</Text>
          <Text style={productStyles.imagePickHint}>{preview ? "This image shows on the product." : "No image yet. The lube icon is used until you upload one."}</Text>
          <Button title={preview ? "Change image" : "Upload image"} variant="secondary" busy={picking} onPress={() => { void chooseImage(); }} />
          {preview ? <Button title="Remove image" variant="secondary" disabled={picking} onPress={() => { setImage(null); setClearImage(true); setDirty(true); }} /> : null}
        </View>
      </View>
      <Field label="Name" value={name} onChangeText={change(setName)} /><Picker label="Category" value={kind} disabled={!!product} options={[{ value: "lube", label: "Lubricant" }, { value: "fmcg", label: "FMCG" }]} onChange={change(setKind)} />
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
