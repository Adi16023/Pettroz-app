import { numberInput, required, validDate } from "../../core/format";
import type { Draft } from "./shared";
import { litresAsKl } from "./fuel-stock";

const noteKeys: [string, string][] = [["Driver", "driver"], ["Contact", "contact"], ["Vehicle", "vehicle"], ["Delivery", "delivery"],
  ["Tank", "tank"], ["GST", "gst"], ["Batch", "batch"], ["File", "fileName"], ["File id", "fileId"], ["Remarks", "remarks"], ["Paid", "pay"], ["Bank", "bank"]];
export function packPurchaseNote(draft: Draft) {
  return noteKeys.filter(([, key]) => draft[key]?.trim()).map(([label, key]) => `${label}: ${draft[key].trim()}`).join("\n");
}
export function unpackPurchaseNote(note?: string | null): Draft {
  const result: Draft = {};
  const rest: string[] = [];
  (note ?? "").split(/\r?\n/).forEach(line => {
    const pair = noteKeys.find(([label]) => line.startsWith(`${label}:`));
    if (pair) result[pair[1]] = line.slice(pair[0].length + 1).trim();
    else if (line.trim()) rest.push(line.trim());
  });
  if (rest.length) result.remarks = [result.remarks, ...rest].filter(Boolean).join("\n");
  return result;
}
/** Fuel form fields are litres; API / tank books store KL. */
function fuelQtyToKl(value: string, label: string) {
  return litresAsKl(numberInput(value, label, false));
}
export function purchasePayload(draft: Draft, outletId: string, editing = false) {
  const amount = numberInput(draft.amount, "Invoice amount", false);
  const rate = numberInput(draft.rate, "Purchase rate");
  const qty = draft.type === "fuel"
    ? fuelQtyToKl(draft.qty, "Invoice quantity (L)")
    : numberInput(draft.qty, "Invoice quantity", false);
  const received = draft.type === "order" ? undefined : draft.type === "fuel"
    ? fuelQtyToKl(draft.received || draft.qty, "Received quantity (L)") || qty
    : numberInput(draft.received, "Received quantity");
  const product = required(draft.product, "Product");
  const vendor = required(draft.vendor, "Vendor");
  const line = { description: product, productName: product, qty, rate, amount, ...(received === undefined ? {} : { qtyReceived: received }) };
  if (editing) return { reference: vendor, docNo: draft.docNo.trim(), amount, dueDate: draft.dueDate ? validDate(draft.dueDate) : null,
    docDate: validDate(draft.docDate), note: packPurchaseNote(draft), line };
  return { outletId, kind: draft.type === "order" ? "purchase_order" : "purchase",
    category: draft.type === "shop" ? "lube" : null, status: draft.type === "order" ? "draft" : "received",
    docNo: draft.docNo.trim() || null, docDate: validDate(draft.docDate), dueDate: draft.dueDate ? validDate(draft.dueDate) : null,
    partyName: vendor, reference: vendor, amount, net: amount, ...(draft.type === "shop" ? {} : { mode: draft.type === "fuel" ? draft.pay : "cash" }),
    note: packPurchaseNote({ ...draft, bank: draft.type === "fuel" && draft.pay === "bank" ? draft.bank : "", pay: draft.type === "fuel" ? draft.pay : "" }),
    lines: [{ ...line, ...(draft.type === "order" ? {} : { sellingPrice: numberInput(draft.sellingPrice, "Selling price") }) }] };
}
export function purchaseDraftLines(draft: Draft): Draft[] {
  const count = Number(draft.lineCount);
  if (!Number.isInteger(count) || count < 1 || count > 50) throw new Error("Add between 1 and 50 products.");
  return Array.from({ length: count }, (_, index) => {
    const line: Draft = { ...draft };
    for (const key of ["product", "qty", "received", "rate", "sellingPrice", "gst", "amount", "tank", "batch"]) line[key] = draft[`line${index}.${key}`] ?? "";
    if (draft.type === "shop") line.received = line.qty;
    return line;
  });
}
export function purchasePayloads(draft: Draft, outletId: string) {
  return purchaseDraftLines(draft).map(line => purchasePayload(line, outletId));
}
export async function postPurchaseBatch(draft: Draft, outletId: string, cursor: { current: number },
  save: (payload: ReturnType<typeof purchasePayload>) => Promise<unknown>, onProgress: (posted: number) => void) {
  const payloads = purchasePayloads(draft, outletId);
  for (let index = cursor.current; index < payloads.length; index++) {
    await save(payloads[index]);
    cursor.current = index + 1;
    onProgress(index + 1);
  }
}
