import type { Equipment, Party, Product, Shift } from "../../core/types";
import type { Customer, FinanceDoc } from "./shared";
import { creditBooks } from "./credit-model";
import type { Cell, Report } from "./workbook";

export const reportCatalog: Record<string, string[]> = {
  sales: ["Today's sales", "Fuel sales", "Product sales", "Payment collection", "Staff sales"],
  stock: ["Fuel stock", "Tank dip", "Stock difference", "Product stock", "Low stock"],
  purchases: ["Fuel purchases", "Product purchases", "Vendor-wise purchases", "Purchase history", "Pending orders"],
  credit: ["Customer outstanding", "Customers who haven't paid", "Collections report", "Customer ledger", "Credit limit usage"],
  expenses: ["Expense summary", "Category-wise expense", "Vendor expenses", "Shift-wise expense", "Pending approvals"],
  staff: ["Attendance summary", "Staff-wise attendance", "Shift performance", "Sales by staff", "Overtime & salary"],
  banking: ["Daily collection", "Bank deposits", "Cash & payments", "Vendor payments", "Wallet / card settlement"],
};
export interface Dip { equipmentId: string; mm?: number; qty?: number; bookQty?: number; partyName?: string; shiftLabel?: string; status?: string }
export interface Punch { partyId: string; partyName?: string; checkIn: string; checkOut?: string }
export interface CatalogSource {
  from: string; to: string; documents: FinanceDoc[]; shifts: Shift[]; customers: Customer[];
  people: Party[]; products: Product[]; tanks: Equipment[]; dips: Dip[]; attendance: Punch[];
}
function sums(pairs: [string, number][]): Cell[][] {
  const amounts = new Map<string, number>();
  pairs.forEach(([label, amount]) => amounts.set(label, (amounts.get(label) ?? 0) + amount));
  return [...amounts.entries()].sort((a, b) => b[1] - a[1]);
}
export function catalogReport(title: string, source: CatalogSource): Report {
  const dated = (value: string) => value.slice(0, 10) >= source.from && value.slice(0, 10) <= source.to;
  const who = (id?: string | null) => source.people.find(person => person.id === id)?.name || "";
  const staff = (doc: FinanceDoc) => {
    const shift = source.shifts.find(shift => shift.id === doc.shiftId);
    const cashierIds = shift?.entry.cashierIds;
    return Array.isArray(cashierIds) && cashierIds.length ? cashierIds.map(id => who(String(id))).filter(Boolean).join(", ")
      : who(doc.createdBy || doc.partyId);
  };
  const sales = source.documents.filter(doc => doc.kind === "sale" && !["other_income", "shift_credit"].includes(doc.category ?? ""));
  const selectedSales = sales.filter(doc => dated(doc.createdAt || doc.docDate));
  const purchaseDocs = source.documents.filter(doc => doc.kind === "purchase");
  const purchases = purchaseDocs.filter(doc => dated(doc.docDate));
  const expenses = source.documents.filter(doc => doc.kind === "expense");
  const datedExpenses = expenses.filter(doc => dated(doc.createdAt || doc.docDate));
  const expenseStatus = (doc: FinanceDoc) => doc.status === "rejected" ? "rejected" : ["paid", "approved"].includes(doc.status)
    || ["owner", "manager", "super_admin"].includes(source.people.find(person => person.id === doc.createdBy || person.id === doc.partyId)?.role ?? "") ? "approved" : "pending";
  const books = creditBooks(source.customers, source.documents, source.shifts);
  const fuel = (doc: FinanceDoc) => {
    if (["lube", "shift_lube"].includes(doc.category ?? "")) return false;
    const product = source.products.find(product => product.id === doc.lines[0]?.productId || product.name === doc.lines[0]?.productName);
    if (product) return product.kind === "fuel";
    return !/lube|servo|castrol|\boil\b|fmcg|kinley/i.test(doc.lines[0]?.productName || doc.lines[0]?.description || "");
  };
  const sheet = (columns: string[], rows: Cell[][], note = ""): Report => ({
    title, subtitle: `${source.from} to ${source.to}${note ? ` · ${note}` : ""}`, columns, rows,
  });
  const saleRows = (rows: FinanceDoc[]) => rows.map(doc => [doc.createdAt || doc.docDate, doc.docNo || "",
    doc.lines[0]?.productName || doc.lines[0]?.description || "", doc.lines[0]?.qty ?? 0, doc.net, doc.mode || "", staff(doc)]);
  const saleColumns = ["Date", "Invoice", "Product", "Litres / units", "Amount", "Payment", "Staff"];
  switch (title) {
    case "Today's sales": return sheet(saleColumns, saleRows(selectedSales), "Selected date range, as on web; cancelled rows retained");
    case "Fuel sales": return sheet(saleColumns, saleRows(selectedSales.filter(doc => fuel(doc))), "Cancelled rows retained as on web");
    case "Product sales": return sheet(saleColumns, saleRows(selectedSales.filter(doc => !fuel(doc))), "Cancelled rows retained as on web");
    case "Payment collection":
    case "Cash & payments":
      return sheet(["Payment", "Bills", "Amount"], sums(selectedSales.map(doc => [doc.mode || "cash", doc.net])).map(([mode, amount]) =>
        [mode, selectedSales.filter(doc => (doc.mode || "cash") === mode).length, amount]), "Sale-mode register, not shift-booked cash");
    case "Staff sales":
    case "Sales by staff": return sheet(["Staff", "Bills", "Amount"], sums(selectedSales.map(doc => [staff(doc), doc.net])).map(([name, amount]) =>
      [name, selectedSales.filter(doc => staff(doc) === name).length, amount]));
    case "Fuel stock": return sheet(["Tank", "Product", "Capacity KL", "Live KL"], source.tanks.map(tank =>
      [tank.label, tank.productName || "", tank.capacity ?? 0, tank.liveQty ?? 0]), "Current reconstructed stock: latest dip plus subsequent receipts less sales; server fallback when no dip exists");
    case "Tank dip":
    case "Stock difference": return sheet(["Tank", "Dip mm", "Physical KL", "System KL", "Difference KL", "Staff", "Shift", "Status"],
      source.dips.map(dip => [source.tanks.find(tank => tank.id === dip.equipmentId)?.label || dip.equipmentId, dip.mm ?? 0, dip.qty ?? 0,
        dip.bookQty ?? 0, Number(((dip.qty ?? 0) - (dip.bookQty ?? 0)).toFixed(2)), dip.partyName || "", dip.shiftLabel || "", dip.status || "normal"]),
      "All dip records as on web");
    case "Product stock": return sheet(["Product", "Category", "Stock", "Min", "Selling price"],
      source.products.filter(product => product.kind !== "fuel").map(product => [product.name, product.kind, product.onHand ?? 0, product.minQty ?? 0, product.sellingPrice ?? 0]), "Current stock snapshot");
    case "Low stock": return sheet(["Product", "Stock", "Min"], source.products.filter(product => product.kind !== "fuel" && (product.onHand ?? 0) <= (product.minQty ?? 0))
      .map(product => [product.name, product.onHand ?? 0, product.minQty ?? 0]), "Current stock snapshot");
    case "Fuel purchases":
    case "Product purchases": return sheet(["Date", "Vendor", "Product", title === "Fuel purchases" ? "KL" : "Quantity", "Invoice", "Amount", "Status"],
      purchases.filter(doc => title === "Fuel purchases" ? fuel(doc) : !fuel(doc)).map(doc => [doc.docDate, doc.reference || doc.partyName || "",
        doc.lines[0]?.productName || doc.lines[0]?.description || "", doc.lines[0]?.qty ?? 0, doc.docNo || "", doc.net, doc.status]));
    case "Vendor-wise purchases":
    case "Vendor payments": return sheet(["Vendor", "Amount"], sums(purchases.map(doc => [doc.reference || doc.partyName || "Vendor", doc.net])),
      title === "Vendor payments" ? "Web report groups purchase amounts; this is not supplier payment receipts" : "");
    case "Purchase history": return sheet(["Date", "Type", "Vendor", "Invoice", "Amount", "Status"],
      purchases.map(doc => [doc.docDate, fuel(doc) ? "Fuel" : "Lube", doc.reference || doc.partyName || "", doc.docNo || "", doc.net, doc.status]));
    case "Pending orders": return sheet(["Vendor", "Product", "Ordered", "Received", "Pending", "Amount", "Status"],
      source.documents.filter(doc => doc.kind === "purchase_order").filter(doc => doc.status !== "received" || (doc.lines[0]?.qty ?? 0) > (doc.lines[0]?.qtyReceived ?? 0))
        .map(doc => [doc.reference || doc.partyName || "", doc.lines[0]?.productName || "", doc.lines[0]?.qty ?? 0, doc.lines[0]?.qtyReceived ?? 0,
          Math.max(0, (doc.lines[0]?.qty ?? 0) - (doc.lines[0]?.qtyReceived ?? 0)), doc.net, doc.status]), "All outstanding orders as on web");
    case "Customer outstanding":
    case "Customers who haven't paid": return sheet(["Customer", "Mobile", "Limit", "Outstanding"],
      books.accounts.filter(person => title === "Customer outstanding" || (person.outstanding ?? 0) > 0)
        .map(person => [person.name, person.phone || "", person.creditLimit ?? 0, person.outstanding ?? 0]), "Current balances including unposted shift credit; not historical as-of");
    case "Credit limit usage": return sheet(["Customer", "Limit", "Outstanding", "Used %"], books.accounts.map(person =>
      [person.name, person.creditLimit ?? 0, person.outstanding ?? 0, (person.creditLimit ?? 0) > 0 ? `${Math.round((person.outstanding ?? 0) / person.creditLimit! * 100)}%` : "—"]), "Current balance snapshot");
    case "Collections report":
    case "Customer ledger": {
      const rows = books.movements.filter(txn => dated(txn.at) && (title === "Customer ledger" || txn.kind === "payment"));
      return title === "Collections report" ? sheet(["Date", "Customer", "Note", "Amount"], rows.map(txn => [txn.at,
        books.accounts.find(person => person.id === txn.accountId)?.name || "", txn.note, txn.amount]))
        : sheet(["Date", "Customer", "Kind", "Note", "Amount"], rows.map(txn => [txn.at, books.accounts.find(person => person.id === txn.accountId)?.name || "", txn.kind, txn.note, txn.amount]));
    }
    case "Expense summary":
    case "Vendor expenses": return sheet(["Date", "Category", "Description", "Paid by", "Amount", "Status"], datedExpenses.map(doc =>
      [doc.createdAt || doc.docDate, doc.category || "", doc.note || "", staff(doc), doc.net, expenseStatus(doc)]),
      title === "Vendor expenses" ? "Same all-expense detail register as web" : "");
    case "Category-wise expense": return sheet(["Category", "Amount"], sums(datedExpenses.map(doc => [doc.category || "Uncategorised", doc.net])));
    case "Shift-wise expense": return sheet(["Shift", "Amount"], sums(datedExpenses.map(doc => [source.shifts.find(shift => shift.id === doc.shiftId)?.label || "No shift", doc.net])));
    case "Pending approvals": return sheet(["Date", "Description", "Paid by", "Amount"], expenses.filter(doc => expenseStatus(doc) === "pending")
      .map(doc => [doc.createdAt || doc.docDate, doc.note || "", staff(doc), doc.net]), "All pending expenses as on web");
    case "Attendance summary": return sheet(["Staff", "Check in", "Check out"], source.attendance.filter(punch => dated(punch.checkIn))
      .map(punch => [who(punch.partyId) || punch.partyName || "", punch.checkIn, punch.checkOut || "Still in"]));
    case "Staff-wise attendance": return sheet(["Staff", "Punches"], sums(source.attendance.filter(punch => dated(punch.checkIn)).map(punch => [who(punch.partyId) || punch.partyName || "Staff", 1])));
    case "Shift performance": return sheet(["Shift", "Status", "Expected cash", "Declared cash"], source.shifts.map(shift =>
      [shift.label, shift.status, shift.expectedCash, shift.declaredCash]), "All shifts as on web");
    case "Overtime & salary": return sheet(["Staff", "Month", "Net", "Status"], source.documents.filter(doc => doc.kind === "salary")
      .map(doc => [who(doc.partyId), doc.note || "", doc.net, doc.status]), "All payroll records; net pay, not invented overtime hours");
    case "Daily collection": return sheet(["Date", "Amount"], sums(selectedSales.map(doc => [(doc.createdAt || doc.docDate).slice(0, 10), doc.net])), "Sale register totals, not shift cash");
    case "Bank deposits": return sheet(["Date", "Bank", "Note", "Amount"], source.documents.filter(doc => doc.kind === "receipt" && doc.category === "cash_deposit" && dated(doc.createdAt || doc.docDate))
      .map(doc => [doc.createdAt || doc.docDate, doc.reference || "", doc.note || "", doc.net]));
    case "Wallet / card settlement": return sheet(["Date", "Invoice", "Payment", "Amount"], selectedSales.filter(doc => ["upi", "card"].includes(doc.mode || ""))
      .map(doc => [doc.createdAt || doc.docDate, doc.docNo || "", doc.mode || "", doc.net]), "Web report lists card/UPI sales, not bank settlement documents");
    default: throw new Error(`Unknown report: ${title}`);
  }
}
