import React, { useState } from "react";
import { useResource, useWrite } from "../../core/query";
import type { Equipment, Party, Product, Shift } from "../../core/types";
import { dateLabel, today, validDate } from "../../core/format";
import { messageOf } from "../../core/api";
import { ActionPills, Button, DateField, DeskCard, DeskSearch, Empty, ErrorNotice, FilterChips, InfoRows, Label, Picker, Row, Screen, Section } from "../../ui";
import { type Capital, type Customer, type FinanceDoc, ResourceStatus, docParty, options, ready, useFinance, useLocalBack } from "./shared";
import { creditBooks, movementSign } from "./credit-model";
import { drawerSummary } from "./cash-model";
import { shareReport } from "./export-files";
import type { Cell, Report } from "./workbook";
import { catalogReport, reportCatalog, type Dip, type Punch } from "./catalog";
import { reconstructedFuelStock, type StockDip } from "./fuel-stock";

interface Activity { id: string; at: string; actorName: string; detail: string; status: string }
interface SavedReport { activity: Activity; report: Report; format: "xlsx" | "pdf"; range: string }
const reports = [...Object.values(reportCatalog).flat(), "Sales register", "Purchase register", "Expense register", "Banking register", "Credit balances", "Credit movements", "Capital register", "Transactions", "Cash drawer"];
const documentReports = ["Sales register", "Purchase register", "Expense register", "Banking register"];
export function savedReport(activity: Activity): SavedReport | null {
  try {
    const data = JSON.parse(activity.detail);
    if (!Array.isArray(data.columns) || !Array.isArray(data.rows) || !data.columns.every((column: unknown) => typeof column === "string")) return null;
    return { activity, report: { title: String(data.report ?? "Export"), subtitle: String(data.range ?? ""), columns: data.columns,
      rows: data.rows.filter(Array.isArray).map((row: unknown[]) => row.map(cell => typeof cell === "number" || typeof cell === "boolean" ? cell : String(cell ?? ""))) },
      format: data.format === "PDF" ? "pdf" : "xlsx", range: String(data.range ?? "") };
  } catch { return null; }
}
export function ExportsScreen() {
  const { path, outletId, outletName } = useFinance();
  const [report, setReport] = useState(reports[0]);
  const [format, setFormat] = useState("xlsx");
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`), [to, setTo] = useState(today());
  const [tab, setTab] = useState("generate");
  const [viewing, setViewing] = useState<Report | null>(null);
  const [previewLimit, setPreviewLimit] = useState(100), [previewSearch, setPreviewSearch] = useState("");
  const [error, setError] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const category = Object.entries(reportCatalog).find(([, titles]) => titles.includes(report))?.[0];
  const catalog = Boolean(category);
  const needDocs = catalog || documentReports.includes(report) || report.startsWith("Credit") || report === "Cash drawer";
  const needPeople = category === "credit" || report.startsWith("Credit");
  const needShifts = catalog || needPeople || report === "Cash drawer";
  const documents = useResource<FinanceDoc[]>(needDocs ? path("/api/documents") : null);
  const people = useResource<Customer[]>(needPeople ? path("/api/parties?role=credit_customer") : null);
  const shifts = useResource<Shift[]>(needShifts ? path("/api/shifts") : null);
  const capital = useResource<Capital[]>(["Capital register", "Cash drawer"].includes(report) ? path("/api/capital") : null);
  const transactions = useResource<Capital[]>(report === "Transactions" ? path("/api/transactions") : null);
  const dealer = useResource<{ desk?: { businessDayEnd?: string } }>(["Cash drawer", "Fuel stock"].includes(report) ? path("/api/dealer") : null);
  const history = useResource<Activity[]>(path("/api/activity?action=export"));
  const staff = useResource<Party[]>(catalog ? path("/api/parties") : null);
  const products = useResource<Product[]>(catalog ? path("/api/products") : null);
  const tanks = useResource<Equipment[]>(category === "stock" ? path("/api/equipment?kind=tank") : null);
  const dips = useResource<(Dip & StockDip)[]>(category === "stock" ? path("/api/readings?kind=dip") : null);
  const nozzles = useResource<Equipment[]>(report === "Fuel stock" ? path("/api/equipment?kind=nozzle") : null);
  const attendance = useResource<Punch[]>(category === "staff" ? path("/api/attendance") : null);
  const queries = [...(needDocs ? [documents] : []), ...(needPeople ? [people] : []), ...(needShifts ? [shifts] : []),
    ...(["Capital register", "Cash drawer"].includes(report) ? [capital] : []), ...(report === "Transactions" ? [transactions] : []),
    ...(["Cash drawer", "Fuel stock"].includes(report) ? [dealer] : []), ...(report === "Fuel stock" ? [nozzles] : []), ...(catalog ? [staff, products] : []),
    ...(category === "stock" ? [tanks, dips] : []), ...(category === "staff" ? [attendance] : [])];
  const write = useWrite();
  useLocalBack(viewing ? () => setViewing(null) : null);
  function build(): Report {
    validDate(from); validDate(to);
    if (from > to) throw new Error("From date must not be after To date.");
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > 3660) throw new Error("Select at most ten years.");
    const subtitle = `${outletName} · ${from} to ${to}${report === "Credit balances" ? " · current balance snapshot, not an as-of balance" : ""}`;
    const dated = (value: string) => value.slice(0, 10) >= from && value.slice(0, 10) <= to;
    if (catalog) {
      const built = catalogReport(report, { from, to, documents: documents.data ?? [], shifts: shifts.data ?? [],
        customers: people.data ?? [], people: staff.data ?? [], products: products.data ?? [],
        tanks: report === "Fuel stock" ? reconstructedFuelStock({ tanks: tanks.data ?? [], nozzles: nozzles.data ?? [],
          shifts: shifts.data ?? [], documents: documents.data ?? [], dips: dips.data ?? [], businessDayEnd: dealer.data?.desk?.businessDayEnd }) : tanks.data ?? [],
        dips: dips.data ?? [], attendance: attendance.data ?? [] });
      return { ...built, subtitle: `${outletName} · ${built.subtitle}` };
    }
    if (documentReports.includes(report)) {
      const rows = (documents.data ?? []).filter(doc => dated(doc.docDate) && (
        report === "Sales register" ? doc.kind === "sale"
          : report === "Purchase register" ? ["purchase", "purchase_order"].includes(doc.kind)
            : report === "Expense register" ? ["expense", "expense_schedule"].includes(doc.kind)
              : ["transfer", "settlement"].includes(doc.kind) || (doc.kind === "receipt" && doc.category === "cash_deposit")));
      return { title: report, subtitle: `${subtitle} · document dates`, columns: ["Date", "Kind", "Invoice", "Party / vendor", "Products", "Quantity", "Amount", "Charges", "Net", "Mode", "Category", "Status", "Reference", "Notes"],
        rows: rows.map(doc => [doc.docDate.slice(0, 10), doc.kind, doc.docNo || "", docParty(doc) || "",
          doc.lines.map(line => line.productName || line.description).join("; "), doc.lines.reduce((n, line) => n + line.qty, 0), doc.amount, doc.charges ?? 0,
          doc.net, doc.mode || "", doc.category || "", doc.status, doc.reference || "", doc.note || ""]) };
    }
    if (report === "Credit balances") {
      const books = creditBooks(people.data ?? [], documents.data ?? [], shifts.data ?? []);
      return { title: report, subtitle, columns: ["Customer", "Mobile", "Limit", "Outstanding", "Available", "Overdue", "Credit status"],
        rows: books.accounts.map(account => [account.name, account.phone || "", account.creditLimit ?? 0, account.outstanding ?? 0,
          (account.creditLimit ?? 0) - (account.outstanding ?? 0), account.overdue ?? 0, account.creditStatus || ""]) };
    }
    if (report === "Credit movements") {
      const books = creditBooks(people.data ?? [], documents.data ?? [], shifts.data ?? []);
      return { title: report, subtitle: `${subtitle} · movement timestamps`, columns: ["Date", "Customer", "Kind", "Invoice", "Debit", "Credit", "Mode", "Status", "Notes"],
        rows: books.movements.filter(txn => dated(txn.at)).map(txn => [dateLabel(txn.at), books.accounts.find(account => account.id === txn.accountId)?.name || "",
          txn.kind, txn.docNo || "", Math.max(0, movementSign(txn)), Math.max(0, -movementSign(txn)), txn.mode || "", txn.status, txn.note]) };
    }
    if (report === "Cash drawer") {
      const result = drawerSummary(shifts.data ?? [], documents.data ?? [], capital.data ?? [], from, to, dealer.data?.desk?.businessDayEnd ?? "00:00");
      return { title: report, subtitle, columns: ["Metric", "Amount (INR)"], rows: [
        ["Opening balance", result.cashOpening], ["Cash sales collected", result.cashSales], ["Bank deposits", result.deposited],
        ["Cash withdrawals", result.withdrawn], ["Expected drawer", result.systemCash],
        ...(result.latestCount ? [["End-date counted drawer", result.latestCount.net], ["Counted − system", result.latestCount.net - result.systemCash]] as Cell[][] : []),
      ] };
    }
    const entries = (report === "Transactions" ? transactions.data : capital.data) ?? [];
    return { title: report, subtitle, columns: ["Date", "Kind", "Party", "Amount", "Mode", "Status", "Notes"],
      rows: entries.filter(entry => dated(entry.docDate)).map(entry => [entry.docDate, entry.kind, entry.party, entry.amount, entry.mode, entry.status, entry.note]) };
  }
  async function generate() {
    setError(null); setNotice(null); setBusy(true);
    try {
      const built = build();
      await write.save("/api/activity", { outletId, action: "export", status: "Ready", detail: JSON.stringify({
        category: category || (report.startsWith("Credit") ? "credit" : report.toLowerCase().split(" ")[0]), report: built.title,
        format: format === "pdf" ? "PDF" : "Excel", range: `${from} to ${to}`, filename: built.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        columns: built.columns, rows: built.rows,
      }) });
      setNotice("Report snapshot saved to export history. Choose a destination in the share sheet.");
      await shareReport(built, format === "pdf" ? "pdf" : "xlsx");
    } catch (failure) { setError(messageOf(failure)); }
    finally { setBusy(false); }
  }
  async function share(saved: SavedReport) {
    setBusy(true); setError(null);
    try { await shareReport(saved.report, saved.format); }
    catch (failure) { setError(messageOf(failure)); }
    finally { setBusy(false); }
  }
  if (viewing) {
    const matches = viewing.rows.filter(row => row.join(" ").toLowerCase().includes(previewSearch.toLowerCase()));
    return <Screen title={viewing.title} subtitle={viewing.subtitle}>
      <DeskSearch value={previewSearch} onChangeText={value => { setPreviewSearch(value); setPreviewLimit(100); }} placeholder="Search report rows" />
      <Label>{matches.length} matching of {viewing.rows.length} rows. Showing {Math.min(previewLimit, matches.length)}; exports include every saved row.</Label>
      {matches.slice(0, previewLimit).map((row, i) => <DeskCard key={i} title={String(row[0] ?? `Row ${i + 1}`)}>
        <InfoRows rows={viewing.columns.map((column, j) => ({ label: column, value: row[j] == null ? "" : String(row[j]) }))} />
      </DeskCard>)}
      {!matches.length ? <Empty text="No rows match this search." /> : null}
      {matches.length > previewLimit ? <Button title="Load 100 more rows" variant="secondary" onPress={() => setPreviewLimit(limit => limit + 100)} /> : null}
    </Screen>;
  }
  const saved = (history.data ?? []).map(savedReport).filter((value): value is SavedReport => value !== null);
  return <Screen title="Financial exports" subtitle="Real XLSX workbooks and native PDF files" refreshing={history.isFetching}
    onRefresh={() => { void history.refetch(); queries.forEach(query => { void query.refetch(); }); }}>
    <FilterChips value={tab} onChange={setTab} options={[{ value: "generate", label: "Generate" }, { value: "history", label: "History" }]} />
    <ErrorNotice message={error} />{notice ? <Section><Label>{notice}</Label></Section> : null}
    {tab === "generate" ? <>
      <Section><Picker label="Report" value={report} options={options(reports)} disabled={busy} onChange={setReport} />
        <FilterChips value={format} onChange={value => { if (!busy) setFormat(value); }} options={[{ value: "xlsx", label: "Excel (.xlsx)" }, { value: "pdf", label: "PDF" }]} />
        <DateField label="From" value={from} onChange={setFrom} />
        <DateField label="To" value={to} onChange={setTo} />
        {report === "Credit balances" ? <Label muted>Balances are the current snapshot including unposted shift credit, not reconstructed historical balances.</Label>
          : <Label muted>Report semantics follow the web catalog. Snapshot and all-record reports ignore date filtering where the web does; previews explain this. Source registers are not net sales/profit summaries.</Label>}
        <Label muted>Financial reports use a native tabular workbook. Original stock-audit template exports are separate from these financial registers.</Label>
      </Section><ResourceStatus queries={queries} />
      <ActionPills actions={[
        { label: "Generate & share", disabled: busy || !ready(queries), onPress: () => { void generate(); } },
        { label: "Preview", tone: "secondary", disabled: busy || !ready(queries), onPress: () => {
          try { setViewing(build()); setError(null); } catch (failure) { setError(messageOf(failure)); }
        } },
      ]} />
    </> : <><ResourceStatus queries={[history]} /><Label muted>Export snapshots from the latest 200 server export events. Re-share uses saved rows, not refreshed books.</Label>
      {ready([history]) && !saved.length ? <Empty text="No saved export snapshots." /> : null}
      {saved.map(item => <DeskCard key={item.activity.id} title={item.report.title} hint={`${dateLabel(item.activity.at)} · ${item.activity.actorName} · ${item.range}`}>
        <Label muted>{item.format.toUpperCase()} · {item.report.rows.length} rows</Label>
        <Row><Button title="View" variant="secondary" disabled={busy} onPress={() => setViewing(item.report)} />
          <Button title="Share again" busy={busy} onPress={() => { void share(item); }} /></Row>
      </DeskCard>)}
    </>}
  </Screen>;
}
