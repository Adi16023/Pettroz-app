import { numberInput, required, validDate } from "../../core/format";
import type { Draft, FinanceDoc } from "./shared";

export function bankingPayload(values: Draft, outletId: string, role: string, selected?: FinanceDoc | null) {
  const amount = numberInput(values.amount, "Amount", false);
  const settlement = ["pos", "wallet"].includes(values.type);
  const charges = settlement ? numberInput(values.charges, "Charges") : 0;
  const net = settlement ? numberInput(values.net, "Net settlement") : amount;
  const party = values.type === "deposit" ? "" : required(values.party, "Vendor / provider");
  const reference = values.type === "deposit" ? required(values.reference, "Bank account") : values.reference.trim();
  const body = { amount, net, charges, note: values.note.trim(), reference, docNo: party || null,
    mode: values.type === "deposit" ? "cash" : values.type === "transfer" ? values.mode : selected?.mode ?? "cash",
    ...(settlement && values.status ? { status: values.status } : {}) };
  if (selected) {
    if (values.type === "deposit") return { amount, net, note: body.note, reference };
    if (values.type === "transfer") return { amount, net, note: body.note, reference, docNo: party, mode: values.mode };
    return body;
  }
  return { ...body, outletId, docDate: validDate(values.docDate), partyName: party || null,
    kind: values.type === "deposit" ? "receipt" : values.type === "transfer" ? "transfer" : "settlement",
    category: values.type === "deposit" ? "cash_deposit" : values.type === "transfer" ? null : values.type,
    status: values.status && settlement ? values.status : settlement ? values.type === "pos" && role === "owner" ? "settled" : "pending" : "completed" };
}
