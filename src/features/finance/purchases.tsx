import React, { useRef, useState } from "react";
import { useResource, useWrite } from "../../core/query";
import type { Equipment, Product } from "../../core/types";
import { money, numberInput, required, validDate } from "../../core/format";
import { messageOf } from "../../core/api";
import { Button, ErrorNotice, Field, KpiCard, KpiGrid, Label, Screen, Stat, Tabs } from "../../ui";
import { type Bank, type Draft, type FinanceDoc, type Vendor, DeleteAction, DocCard, DocDetail, Form, ResourceStatus, amountField,
  dateField, modeField, newDocument, noteField, options, ready, round2, sum, useDocs, useFinance } from "./shared";
import { klAsLitres } from "./fuel-stock";
import { postPurchaseBatch, purchaseDraftLines, purchasePayload, unpackPurchaseNote } from "./purchase-model";
export function PurchasesScreen() {
  const { path, outletId, dealer } = useFinance();
  const resource = useDocs("purchase,purchase_order,payment,receipt");
  const vendors = useResource<Vendor[]>(path("/api/vendors"));
  const products = useResource<Product[]>(path("/api/products"));
  const tanks = useResource<Equipment[]>(path("/api/equipment?kind=tank"));
  const banks = useResource<Bank[]>(path("/api/bank-accounts"));
  const queries = [resource, vendors, products, tanks, banks];
  const write = useWrite();
  const [tab, setTab] = useState("all"), [search, setSearch] = useState("");
  const [selected, setSelected] = useState<FinanceDoc | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [paymentDraft, setPaymentDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const postedLines = useRef(0);
  const [postedCount, setPostedCount] = useState(0);
  function edit(doc?: FinanceDoc) {
    postedLines.current = 0; setPostedCount(0);
    setSelected(doc ?? null);
    const line = [...(doc?.lines ?? [])].sort((a, b) => (a.id ?? "").localeCompare(b.id ?? ""))[0];
    const fuel = doc ? doc.kind !== "purchase_order" && doc.category !== "lube" : true;
    const qtyKl = line?.qty ?? 0;
    const receivedKl = line?.qtyReceived ?? line?.qty ?? 0;
    setDraft(doc ? { ...newDocument(), ...unpackPurchaseNote(doc.note), type: doc.kind === "purchase_order" ? "order" : doc.category === "lube" ? "shop" : "fuel",
      vendor: doc.reference || doc.partyName || "", docNo: doc.docNo || "", docDate: doc.docDate.slice(0, 10), dueDate: doc.dueDate?.slice(0, 10) || "",
      product: line?.productName || line?.description || "",
      qty: String(fuel ? klAsLitres(qtyKl) : qtyKl),
      received: String(fuel ? klAsLitres(receivedKl) : receivedKl),
      rate: String(line?.rate ?? 0), amount: String(doc.net), pay: doc.mode || "credit" }
      : { ...newDocument(), type: "fuel", vendor: "", docNo: "", dueDate: "", product: "", qty: "", received: "", rate: "", sellingPrice: "", gst: "", pay: "credit", bank: "", lineCount: "1" });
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
      setPaymentDraft(null); setSelected(null); setTab("payments");
    }}>{() => <Label muted>This records a separate vendor transaction. It does not mark a purchase invoice paid or allocate a payment across invoices.</Label>}</Form>;
  if (draft) {
    const listed = (products.data ?? []).filter(product => selected || product.active !== false);
    const productOptions = listed.map(product => ({ label: `${product.name} (${product.kind === "fuel" ? "fuel" : product.unit || product.kind})`, value: product.name }));
    const vendorOptions = (vendors.data ?? []).map(vendor => ({ label: vendor.name, value: vendor.name }));
    return <Form title={selected ? "Edit purchase" : "Create purchase / order"} initial={draft} busy={write.busy} onCancel={() => setDraft(null)}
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
        ...(!selected ? [{ key: "type", label: "Purchase type", options: [{ label: "Fuel purchase (litres)", value: "fuel" }, { label: "Lube / shop purchase", value: "shop" }, { label: "Purchase order", value: "order" }] }] : []),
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
        setDraft(null); setSelected(null);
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
  if (selected) return <DocDetail doc={selected} onBack={() => { setSelected(null); setError(null); }}>
    <ErrorNotice message={error} />
    {dealer ? <>
      {["purchase", "purchase_order"].includes(selected.kind) ? <Button title="Edit" onPress={() => edit(selected)} /> : null}
      {selected.kind === "purchase" ? <Button title="Record vendor payment / refund" variant="secondary" onPress={() => payment(selected)} /> : null}
      {selected.kind === "purchase_order" && selected.status === "draft" ? <Button title="Mark order sent" busy={write.busy} onPress={() => { void markSent(); }} /> : null}
      <DeleteAction busy={write.busy} onDelete={async reason => { await write.save(`/api/documents/${selected.id}`, { reason }, "DELETE"); setSelected(null); }} />
    </> : null}
  </DocDetail>;
  const purchaseBooks = (resource.data ?? []).filter(doc => ["purchase", "purchase_order"].includes(doc.kind)
    || (doc.kind === "payment" && doc.category === "supplier") || (doc.kind === "receipt" && doc.category === "vendor_refund"));
  const rows = purchaseBooks.filter(doc => (tab === "payments" ? ["payment", "receipt"].includes(doc.kind)
    : ["purchase", "purchase_order"].includes(doc.kind) && (tab === "all" || (tab === "orders" ? doc.kind === "purchase_order" : tab === "shop" ? doc.category === "lube" : doc.kind === "purchase" && doc.category !== "lube")))
    && `${doc.docNo} ${doc.reference} ${doc.partyName} ${doc.lines.map(line => line.productName).join(" ")}`.toLowerCase().includes(search.toLowerCase()));
  return <Screen title="Purchases" subtitle="Receipts, purchase orders and server-managed FIFO stock" refreshing={resource.isFetching}
    onRefresh={() => queries.forEach(query => { void query.refetch(); })}
    action={dealer && ready(queries) ? <Button title={tab === "payments" ? "Record" : "Create"} onPress={() => tab === "payments" ? payment() : edit()} /> : undefined}>
    <ResourceStatus queries={queries} />
    {ready(queries) ? <><KpiGrid>
      <KpiCard featured label="Total purchases" value={money(sum(resource.data ?? [], doc => doc.kind === "purchase" ? doc.net : 0))} icon="truck" />
      <KpiCard label="Fuel purchases" value={money(sum(resource.data ?? [], doc => doc.kind === "purchase" && doc.category !== "lube" ? doc.net : 0))} icon="fuel" wash="fuel" />
      <KpiCard label="Lube / product" value={money(sum(resource.data ?? [], doc => doc.kind === "purchase" && doc.category === "lube" ? doc.net : 0))} icon="oil" wash="shop" />
      <KpiCard label="Unpaid bills" value={String((resource.data ?? []).filter(doc => doc.kind === "purchase" && doc.status !== "paid").length)} icon="bill" wash="alert" />
    </KpiGrid>
      <Tabs value={tab} options={options(["all", "fuel", "shop", "orders", "payments"])} onChange={setTab} />
      <Field label="Search invoices / vendors / products" value={search} onChangeText={setSearch} />
      {!rows.length ? <Label muted>No matching purchases.</Label> : rows.map(doc => <DocCard key={doc.id} doc={doc} onPress={() => setSelected(doc)} />)}
    </> : null}
  </Screen>;
}
