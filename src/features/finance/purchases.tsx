import React, { useRef, useState } from "react";
import { useResource, useWrite } from "../../core/query";
import type { Equipment, Product } from "../../core/types";
import { money, numberInput, required, validDate } from "../../core/format";
import { messageOf } from "../../core/api";
import { DeskSearch, Empty, FilterChips, FilterDate, KpiCard, KpiGrid, Label, QuickActions, Screen, Stat } from "../../ui";
import { type Bank, type Draft, type FinanceDoc, type Vendor, Form, ResourceStatus, amountField,
  dateField, modeField, newDocument, noteField, options, ready, round2, sum, useDocs, useFinance, useLocalBack } from "./shared";
import { klAsLitres } from "./fuel-stock";
import { postPurchaseBatch, purchaseDraftLines, purchasePayload, unpackPurchaseNote } from "./purchase-model";
import {
  PurchaseCard, PurchaseDetail, PurchaseSectionTabs,
  orderOpen, purchaseDay, purchasePartial, purchaseProducts, purchaseUnpaid,
  type PurchaseTab,
} from "./purchase-sections";

export function PurchasesScreen() {
  const { path, outletId, dealer } = useFinance();
  const resource = useDocs("purchase,purchase_order,payment,receipt");
  const vendors = useResource<Vendor[]>(path("/api/vendors"));
  const products = useResource<Product[]>(path("/api/products"));
  const tanks = useResource<Equipment[]>(path("/api/equipment?kind=tank"));
  const banks = useResource<Bank[]>(path("/api/bank-accounts"));
  const queries = [resource, vendors, products, tanks, banks];
  const write = useWrite();
  const [tab, setTab] = useState<PurchaseTab>("overview"), [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [vendorFilter, setVendorFilter] = useState("all");
  const [productFilter, setProductFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selected, setSelected] = useState<FinanceDoc | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [lockType, setLockType] = useState(false);
  const [paymentDraft, setPaymentDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const postedLines = useRef(0);
  const [postedCount, setPostedCount] = useState(0);
  useLocalBack(selected && !draft && !paymentDraft ? () => { setSelected(null); setError(null); } : null);
  function edit(doc?: FinanceDoc, type: "fuel" | "shop" | "order" = "fuel", lock = false) {
    postedLines.current = 0; setPostedCount(0);
    setSelected(doc ?? null);
    setLockType(!doc && lock);
    const line = [...(doc?.lines ?? [])].sort((a, b) => (a.id ?? "").localeCompare(b.id ?? ""))[0];
    const fuel = doc ? doc.kind !== "purchase_order" && doc.category !== "lube" : type === "fuel";
    const qtyKl = line?.qty ?? 0;
    const receivedKl = line?.qtyReceived ?? line?.qty ?? 0;
    setDraft(doc ? { ...newDocument(), ...unpackPurchaseNote(doc.note), type: doc.kind === "purchase_order" ? "order" : doc.category === "lube" ? "shop" : "fuel",
      vendor: doc.reference || doc.partyName || "", docNo: doc.docNo || "", docDate: doc.docDate.slice(0, 10), dueDate: doc.dueDate?.slice(0, 10) || "",
      product: line?.productName || line?.description || "",
      qty: String(fuel ? klAsLitres(qtyKl) : qtyKl),
      received: String(fuel ? klAsLitres(receivedKl) : receivedKl),
      rate: String(line?.rate ?? 0), amount: String(doc.net), pay: doc.mode || "credit" }
      : { ...newDocument(), type, vendor: "", docNo: "", dueDate: "", product: "", qty: "", received: "", rate: "", sellingPrice: "", gst: "", pay: "credit", bank: "", lineCount: "1" });
  }
  function payment(doc?: FinanceDoc) {
    setPaymentDraft({ ...newDocument(), entry: "payment", vendor: doc?.reference || doc?.partyName || "", reference: "",
      note: doc?.docNo ? `For invoice ${doc.docNo}` : "" });
  }
  if (paymentDraft) return <Form title="Vendor payment / refund" initial={paymentDraft} busy={write.busy} onCancel={() => setPaymentDraft(null)}
    fields={[{ key: "entry", label: "Entry type", options: [{ label: "Payment to vendor", value: "payment" }, { label: "Refund from vendor", value: "refund" }] },
      dateField, { key: "vendor", label: "Vendor", options: (vendors.data ?? []).map(vendor => ({ label: vendor.name, value: vendor.name })) },
      amountField, modeField, { key: "reference", label: "UTR / payment reference" }, noteField]}
    onSave={async values => {
      const amount = numberInput(values.amount, "Amount", false);
      await write.save("/api/documents", { outletId, kind: values.entry === "refund" ? "receipt" : "payment",
        category: values.entry === "refund" ? "vendor_refund" : "supplier", status: values.entry === "refund" ? "completed" : "paid",
        docDate: validDate(values.docDate), partyName: required(values.vendor, "Vendor"), amount, net: amount, mode: values.mode,
        reference: values.reference.trim() || null, note: values.note.trim() });
      setPaymentDraft(null); setSelected(null); setTab("overview"); setTypeFilter("payments");
    }}>{() => <Label muted>This records a separate vendor transaction. It does not mark a purchase invoice paid or allocate a payment across invoices.</Label>}</Form>;
  if (draft) {
    const listed = (products.data ?? []).filter(product => selected || product.active !== false);
    const productOptions = listed
      .filter(product => !lockType || (draft.type === "fuel" ? product.kind === "fuel" : draft.type === "shop" ? product.kind !== "fuel" : true))
      .map(product => ({ label: `${product.name} (${product.kind === "fuel" ? "fuel" : product.unit || product.kind})`, value: product.name }));
    const vendorOptions = (vendors.data ?? []).map(vendor => ({ label: vendor.name, value: vendor.name }));
    const formTitle = selected ? "Edit purchase" : draft.type === "shop" ? "Add lube / product purchase" : draft.type === "order" ? "Add purchase order" : "Add fuel purchase";
    return <Form title={formTitle} initial={draft} busy={write.busy} onCancel={() => { setDraft(null); setLockType(false); }}
      editLocked={postedCount > 0}
      repeat={!selected ? { countKey: "lineCount", fields: [
        { key: "product", label: "Existing product", options: productOptions },
        { key: "qty", label: "Invoice quantity (fuel L / shop units)", numeric: true },
        { key: "received", label: "Received quantity (fuel L)", numeric: true, hidden: d => d.type !== "fuel" },
        { key: "rate", label: "Purchase rate (per litre / unit)", numeric: true },
        { key: "sellingPrice", label: "Selling price", numeric: true, hidden: d => d.type === "order" },
        { key: "gst", label: "GST %" }, { key: "amount", label: "Final invoice line amount", numeric: true },
        { key: "tank", label: "Tank (purchase note)", options: [{ label: "Not specified", value: "" }, ...(tanks.data ?? []).map(tank => ({ label: tank.label, value: tank.label }))], hidden: d => d.type !== "fuel" },
        { key: "batch", label: "Batch", hidden: d => d.type !== "shop" },
      ] } : undefined}
      attachment={{ outletId, kind: "purchase", idKey: "fileId", nameKey: "fileName" }}
      fields={[
        ...(!selected && !lockType ? [{ key: "type", label: "Purchase type", options: [{ label: "Fuel purchase (litres)", value: "fuel" }, { label: "Lube / shop purchase", value: "shop" }, { label: "Purchase order", value: "order" }] }] : []),
        dateField, { key: "vendor", label: "Vendor", options: vendorOptions.some(option => option.value === draft.vendor) || !draft.vendor ? vendorOptions : [{ label: draft.vendor, value: draft.vendor }, ...vendorOptions] },
        { key: "docNo", label: "Invoice / order number" }, { key: "dueDate", label: "Expected delivery / due date (optional YYYY-MM-DD)" },
        { key: "product", label: "Existing product", options: productOptions.some(option => option.value === draft.product) || !draft.product ? productOptions : [{ label: draft.product, value: draft.product }, ...productOptions] },
        { key: "qty", label: "Invoice qty (fuel: litres; shop: units)", numeric: true },
        { key: "received", label: "Received qty (fuel: litres; shop: units)", numeric: true, hidden: (d: Draft) => d.type === "order" },
        { key: "rate", label: "Purchase rate (fuel: per litre; shop: per unit)", numeric: true },
        ...(!selected ? [{ key: "sellingPrice", label: "Selling price (per litre / unit)", numeric: true, hidden: (d: Draft) => d.type === "order" }] : []),
        { key: "gst", label: "GST %" }, amountField,
        ...(!selected ? [{ key: "pay", label: "Fuel payment", options: options(["bank", "credit"]), hidden: (d: Draft) => d.type !== "fuel" },
          { key: "bank", label: "Bank", options: (banks.data ?? []).map(bank => ({ label: bank.bankName, value: bank.bankName })), hidden: (d: Draft) => d.type !== "fuel" || d.pay !== "bank" }] : []),
        { key: "tank", label: "Tank (recorded in purchase note)", options: [{ label: "Not specified", value: "" }, ...(tanks.data ?? []).map(tank => ({ label: tank.label, value: tank.label }))], hidden: (d: Draft) => d.type !== "fuel" },
        { key: "delivery", label: "Delivery challan" }, { key: "driver", label: "Driver" }, { key: "contact", label: "Contact" },
        { key: "vehicle", label: "Vehicle" }, { key: "batch", label: "Batch", hidden: (d: Draft) => d.type !== "shop" },
        { key: "remarks", label: "Remarks", multiline: true },
      ].filter(field => Boolean(selected) || !["product", "qty", "received", "rate", "sellingPrice", "gst", "amount", "tank", "batch"].includes(field.key))} validateDraft={values => {
        for (const line of selected ? [values] : purchaseDraftLines(values)) {
          const product = listed.find(product => product.name === line.product);
          if (!selected && !product) throw new Error("Choose an existing active product for every line.");
          if (values.type === "fuel" && product && product.kind !== "fuel") throw new Error("Choose a fuel product.");
          if (values.type === "shop" && product?.kind === "fuel") throw new Error("Choose a lube or shop product.");
        }
        if (!selected && values.type === "fuel" && values.pay === "bank") required(values.bank, "Bank");
      }} onSave={async values => {
        if (selected) await write.save(`/api/documents/${selected.id}`, purchasePayload(values, outletId, true), "PATCH");
        else {
          try {
            await postPurchaseBatch(values, outletId, postedLines, payload => write.save("/api/documents", payload), setPostedCount);
          } catch (failure) {
            throw new Error(`${postedLines.current} of ${values.lineCount} products saved. ${messageOf(failure)} Retry Save to continue only the remaining products; saved products will not be posted again. An interrupted network response can be ambiguous—check the purchase register before retrying.`);
          }
        }
        setDraft(null); setSelected(null); setLockType(false);
      }}>{values => <><Stat label={selected ? "Suggested base (before GST)" : "Invoice total (all products)"}
        value={money(selected ? round2((Number(values.qty) || 0) * (Number(values.rate) || 0))
          : Array.from({ length: Number(values.lineCount) || 1 }, (_, index) => Number(values[`line${index}.amount`]) || 0).reduce((a, b) => a + b, 0))} />
        <Label muted>Fuel quantities are entered in litres and saved as KL for tank books. Enter each final line amount including tax. Blank fuel received quantity defaults to invoice quantity.</Label>
        {postedCount ? <Label>{postedCount} products saved. Inputs are locked to avoid changing already-posted lines; Save retries remaining lines only.</Label> : null}
        {selected ? <Label muted>The API edits the first line only. Selling-price updates are supported on new receipts, not on edits.</Label> : null}
      </>}</Form>;
  }
  async function markSent() {
    if (!selected) return;
    try { await write.save(`/api/documents/${selected.id}`, { status: "sent" }, "PATCH"); setSelected(null); }
    catch (failure) { setError(messageOf(failure)); }
  }
  const live = selected ? (resource.data ?? []).find(doc => doc.id === selected.id) ?? selected : null;
  if (live) return <PurchaseDetail doc={live} dealer={dealer} error={error} busy={write.busy}
    onEdit={() => edit(live)} onPay={() => payment(live)} onSent={() => { void markSent(); }}
    onDelete={async reason => { await write.save(`/api/documents/${live.id}`, { reason }, "DELETE"); setSelected(null); }} />;

  const docs = resource.data ?? [];
  const purchases = docs.filter(doc => doc.kind === "purchase");
  const fuelDocs = purchases.filter(doc => doc.category !== "lube");
  const shopDocs = purchases.filter(doc => doc.category === "lube");
  const orders = docs.filter(doc => doc.kind === "purchase_order");
  const payments = docs.filter(doc => (doc.kind === "payment" && doc.category === "supplier") || (doc.kind === "receipt" && doc.category === "vendor_refund"));
  const recent = [...fuelDocs, ...shopDocs];
  const query = search.trim().toLowerCase();
  const matchesSearch = (doc: FinanceDoc) => `${doc.docNo} ${doc.reference} ${doc.partyName} ${purchaseProducts(doc).join(" ")} ${doc.note ?? ""}`.toLowerCase().includes(query);
  const matchesStatus = (doc: FinanceDoc) => {
    if (status === "all") return true;
    if (status === "unpaid") return doc.kind === "purchase" && purchaseUnpaid(doc.status);
    if (status === "partial") return purchasePartial(doc.status);
    if (status === "paid") return !purchaseUnpaid(doc.status) && !purchasePartial(doc.status);
    return doc.status === status;
  };
  const byDate = (a: FinanceDoc, b: FinanceDoc) => purchaseDay(b).localeCompare(purchaseDay(a)) || String(b.docNo ?? "").localeCompare(String(a.docNo ?? ""));
  const vendorNames = Array.from(new Set([...recent, ...orders, ...payments].map(doc => doc.reference || doc.partyName || "").filter(Boolean))).sort((a, b) => a.localeCompare(b));
  const productNames = Array.from(new Set(recent.flatMap(purchaseProducts))).sort((a, b) => a.localeCompare(b));
  const overviewSource = typeFilter === "payments" ? payments
    : typeFilter === "fuel" ? fuelDocs
    : typeFilter === "shop" ? shopDocs
    : typeFilter === "orders" ? orders
    : [...recent, ...orders, ...payments];
  const rows = (tab === "overview" ? overviewSource : orders).filter(doc => {
      if (!matchesSearch(doc)) return false;
      if (tab !== "orders" && !matchesStatus(doc)) return false;
      if (tab === "orders" && status !== "all" && doc.status !== status) return false;
      if (tab !== "overview") return true;
      const day = purchaseDay(doc);
      if (fromDate && day < fromDate) return false;
      if (toDate && day > toDate) return false;
      if (vendorFilter !== "all" && (doc.reference || doc.partyName) !== vendorFilter) return false;
      if (productFilter !== "all" && !purchaseProducts(doc).includes(productFilter)) return false;
      return true;
    }).sort(byDate);

  const fuelAmt = sum(fuelDocs, doc => doc.net);
  const shopAmt = sum(shopDocs, doc => doc.net);
  const unpaidCount = recent.filter(doc => purchaseUnpaid(doc.status)).length;
  const openOrders = orders.filter(doc => orderOpen(doc.status)).length;

  return <Screen title="Purchases" subtitle="Fuel and shop purchases. Received quantity updates stock."
    refreshing={resource.isFetching}
    onRefresh={() => queries.forEach(item => { void item.refetch(); })}>
    <ResourceStatus queries={queries} />
    {ready(queries) ? <>
      <PurchaseSectionTabs value={tab} onChange={value => { setTab(value); setSearch(""); setStatus("all"); }} />
      {tab === "overview" ? <KpiGrid>
        <KpiCard featured label="Total purchases" value={money(fuelAmt + shopAmt)} icon="truck" />
        <KpiCard label="Fuel purchases" value={money(fuelAmt)} icon="fuel" wash="fuel" />
        <KpiCard label="Lube / product" value={money(shopAmt)} icon="oil" wash="shop" />
        <KpiCard label="POS" value={String(openOrders)} icon="clipboard-list" wash="pos" hint="Open purchase orders" />
        <KpiCard label="Unpaid bills" value={String(unpaidCount)} icon="bill" wash="alert" trend={{ tone: unpaidCount ? "warn" : "ok", label: unpaidCount ? "Due" : "Clear" }} />
      </KpiGrid> : null}
      {tab === "orders" ? <KpiGrid>
        <KpiCard featured label="Purchase orders" value={String(orders.length)} icon="clipboard-list" />
        <KpiCard label="POS" value={String(openOrders)} icon="truck" wash="pos" hint="Open purchase orders" />
        <KpiCard label="Order value" value={money(sum(orders, doc => doc.net))} icon="cash" wash="credit" />
      </KpiGrid> : null}
      {dealer && tab === "overview" ? <QuickActions items={[
        { label: "Fuel purchase", icon: "fuel", onPress: () => edit(undefined, "fuel", true) },
        { label: "Lube / product", icon: "oil", onPress: () => edit(undefined, "shop", true) },
        { label: "Purchase order", icon: "clipboard-list", onPress: () => edit(undefined, "order", true) },
        { label: "Vendor payment", icon: "cash", onPress: () => payment() },
      ]} /> : null}
      {dealer && tab === "orders" ? <QuickActions items={[
        { label: "Purchase order", icon: "clipboard-list", onPress: () => edit(undefined, "order", true) },
      ]} /> : null}
      <DeskSearch value={search} onChangeText={setSearch} placeholder="Search invoices, vendors or products" />
      {tab === "overview" ? <>
        <FilterDate label="From" value={fromDate} onChange={setFromDate} />
        <FilterDate label="To" value={toDate} onChange={setToDate} />
      </> : null}
      {tab !== "orders" ? <FilterChips label="Payment" value={status} onChange={setStatus} options={[
        { value: "all", label: "All payment status" }, { value: "unpaid", label: "Unpaid" }, { value: "partial", label: "Partially paid" }, { value: "paid", label: "Paid" },
      ]} /> : null}
      {tab === "orders" ? <FilterChips label="Status" value={status} onChange={setStatus} options={[
        { value: "all", label: "Any status" }, { value: "draft", label: "Draft" }, { value: "sent", label: "Sent" }, { value: "received", label: "Received" }, { value: "cancelled", label: "Cancelled" },
      ]} /> : null}
      {tab === "overview" ? <>
        <FilterChips label="Type" value={typeFilter} onChange={setTypeFilter} options={[
          { value: "all", label: "All types" }, { value: "fuel", label: "Fuel" }, { value: "shop", label: "Lube / product" }, { value: "orders", label: "Purchase orders" }, { value: "payments", label: "Vendor payments" },
        ]} />
        <FilterChips label="Vendor" value={vendorFilter} onChange={setVendorFilter} options={[{ value: "all", label: "All vendors" }, ...vendorNames.map(name => ({ value: name, label: name }))]} />
        <FilterChips label="Product" value={productFilter} onChange={setProductFilter} options={[{ value: "all", label: "All products" }, ...productNames.map(name => ({ value: name, label: name }))]} />
      </> : null}
      {rows.map(doc => <PurchaseCard key={doc.id} doc={doc} onPress={() => { setSelected(doc); setError(null); }} />)}
      {!rows.length ? <Empty text={tab === "orders" ? "No purchase orders match these filters." : "No matching purchases."} /> : null}
    </> : null}
  </Screen>;
}
