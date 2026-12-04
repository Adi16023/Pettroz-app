import React, { useState } from "react";
import { useResource, useWrite } from "../../core/query";
import type { Party } from "../../core/types";
import { money, numberInput, required, validDate } from "../../core/format";
import { messageOf } from "../../core/api";
import { Button, ErrorNotice, Field, KpiCard, KpiGrid, Label, Row, Screen, Section, Tabs } from "../../ui";
import { useExpenseCategories } from "../../core/expense-categories";
import { type Draft, type FinanceDoc, DeleteAction, DocCard, DocDetail, Form, ResourceStatus, amountField, dateField, modeField,
  newDocument, noteField, options, ready, sum, useDocs, useFinance, yesNo } from "./shared";

export function ExpensesScreen() {
  const { path, outletId, dealer, can, user } = useFinance();
  const resource = useDocs("expense,expense_schedule");
  const people = useResource<Party[]>(path("/api/parties?role=staff"));
  const expenseCategories = useExpenseCategories();
  const categories = expenseCategories.names;
  const write = useWrite();
  const [selected, setSelected] = useState<FinanceDoc | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tab, setTab] = useState("expenses"), [filter, setFilter] = useState("all"), [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  function edit(doc?: FinanceDoc, recurring = false) {
    setSelected(doc ?? null);
    setDraft(doc ? { ...newDocument(), kind: doc.kind, amount: String(doc.net), category: doc.category || categories[0] || "Miscellaneous",
      mode: doc.mode || "cash", note: doc.note || "", attachment: doc.attachment || "" } : { ...newDocument(), kind: recurring ? "expense_schedule" : "expense",
      category: categories[0] || "Miscellaneous", reimbursable: "No", deductFromShiftCash: "Yes", partyId: user?.role === "staff" ? user.id : "",
      frequency: "Monthly", nextDue: "", vendor: "" });
  }
  if (draft) return <Form title={selected ? "Edit expense" : draft.kind === "expense_schedule" ? "Recurring expense" : "Add expense"}
    initial={draft} busy={write.busy} onCancel={() => setDraft(null)}
    attachment={draft.kind === "expense" ? { outletId, kind: "expense", idKey: "attachment", nameKey: "fileName" } : undefined}
    fields={[
      ...(!selected ? [dateField] : []),
      { key: "category", label: "Category", options: options(categories.includes(draft.category) ? categories : [draft.category, ...categories]) },
      amountField, modeField, noteField,
      ...(!selected ? [
        { key: "partyId", label: "Staff (optional)", options: [{ label: "No staff", value: "" }, ...(people.data ?? []).map(person => ({ label: person.name, value: person.id }))], hidden: (d: Draft) => d.kind === "expense_schedule" },
        { key: "vendor", label: "Vendor (optional)" },
        { key: "reimbursable", label: "Reimbursable", options: yesNo, hidden: (d: Draft) => d.kind === "expense_schedule" },
        { key: "deductFromShiftCash", label: "Deduct from shift cash", options: yesNo, hidden: (d: Draft) => d.kind === "expense_schedule" },
        { key: "frequency", label: "Frequency", options: options(["Daily", "Weekly", "Monthly", "Quarterly", "Yearly"]), hidden: (d: Draft) => d.kind !== "expense_schedule" },
        { key: "nextDue", label: "Next due (YYYY-MM-DD)", hidden: (d: Draft) => d.kind !== "expense_schedule" },
      ] : []),
    ]} onSave={async values => {
      const amount = numberInput(values.amount, "Amount", false);
      const body = { amount, category: values.category, mode: values.mode, note: required(values.note, "Description / notes"), attachment: values.attachment || null };
      if (selected) await write.save(`/api/documents/${selected.id}`, body, "PATCH");
      else await write.save("/api/documents", { ...body, outletId, kind: values.kind, net: amount, docDate: validDate(values.docDate),
        status: values.kind === "expense_schedule" ? "open" : dealer ? "approved" : "pending",
        partyId: values.partyId || null, partyName: values.kind === "expense_schedule" ? values.vendor.trim() || null : null,
        reference: values.vendor.trim() || null, reimbursable: values.reimbursable === "Yes",
        deductFromShiftCash: values.deductFromShiftCash === "Yes",
        frequency: values.kind === "expense_schedule" ? values.frequency : null,
        nextDue: values.kind === "expense_schedule" ? validDate(values.nextDue) : null });
      setDraft(null); setSelected(null);
    }}>{() => !selected ? <Label muted>Shift cash is only changed by the server when an expense is linked to a shift. This desk expense is not linked to a shift.</Label> : null}</Form>;
  async function action(body: Record<string, unknown>) {
    if (!selected) return;
    try { await write.save(`/api/documents/${selected.id}`, body, "PATCH"); setSelected(null); }
    catch (failure) { setError(messageOf(failure)); }
  }
  if (selected) return <DocDetail doc={selected} onBack={() => { setSelected(null); setError(null); }}>
    <ErrorNotice message={error} />
    {dealer ? <>
      {selected.kind === "expense" ? <Button title="Edit" onPress={() => edit(selected)} /> : null}
      {selected.kind === "expense" && selected.status === "pending" ? <Row>
        <Button title="Approve" busy={write.busy} onPress={() => { void action({ status: "approved" }); }} />
        <Button title="Reject" variant="danger" disabled={write.busy} onPress={() => { void action({ status: "rejected" }); }} />
      </Row> : null}
      {selected.reimbursable && selected.status === "approved" ? <Button title="Mark reimbursement paid" busy={write.busy} onPress={() => { void action({ status: "paid" }); }} /> : null}
      {selected.kind === "expense_schedule" ? <Button title={selected.status === "cancelled" ? "Activate schedule" : "Deactivate schedule"} busy={write.busy}
        onPress={() => { void action({ status: selected.status === "cancelled" ? "open" : "cancelled" }); }} /> : null}
      {selected.kind === "expense_schedule" && selected.status !== "cancelled" ? <Section>
        <Label muted>This creates a separate expense. The backend does not expose a next-due update or automatic schedule payment endpoint.</Label>
        <Button title="Create expense from schedule" variant="secondary" disabled={write.busy} onPress={() => {
          setDraft({ ...newDocument(), kind: "expense", amount: String(selected.net), category: selected.category || "Miscellaneous",
            mode: selected.mode || "cash", note: selected.note || "", partyId: selected.partyId || "", vendor: selected.partyName || "",
            reimbursable: "No", deductFromShiftCash: "Yes" });
          setSelected(null);
        }} />
      </Section> : null}
      {selected.kind === "expense" ? <Row><Button title="Request correction" variant="secondary" busy={write.busy}
        onPress={() => { void action({ flag: "correction" }); }} /><Button title="Mark exception" variant="secondary" disabled={write.busy}
          onPress={() => { void action({ flag: "exception" }); }} /></Row> : null}
      {selected.flag ? <Button title="Clear review flag" variant="secondary" disabled={write.busy} onPress={() => { void action({ flag: "" }); }} /> : null}
      <DeleteAction busy={write.busy} onDelete={async reason => { await write.save(`/api/documents/${selected.id}`, { reason }, "DELETE"); setSelected(null); }} />
    </> : null}
  </DocDetail>;
  const rows = (resource.data ?? []).filter(doc => doc.kind === (tab === "expenses" ? "expense" : "expense_schedule")
    && (filter === "all" || doc.status === filter) && `${doc.note} ${doc.category} ${doc.partyName}`.toLowerCase().includes(search.toLowerCase()));
  const pendingAmount = sum(resource.data ?? [], doc => doc.kind === "expense" && doc.status === "pending" ? doc.net : 0);
  return <Screen title="Expenses" refreshing={resource.isFetching} onRefresh={() => { void resource.refetch(); }}
    action={can("expenses") && (dealer || tab === "expenses") && ready([resource, people]) ? <Button title="Add" onPress={() => edit(undefined, tab === "recurring")} /> : undefined}>
    <Tabs value={tab} options={options(["expenses", "recurring"])} onChange={setTab} />
    <ResourceStatus queries={[resource, people]} />
    {ready([resource, people]) ? <>
      <KpiGrid>
        <KpiCard featured label="Approved / paid expenses" value={money(sum(resource.data ?? [], doc => doc.kind === "expense" && ["approved", "paid"].includes(doc.status) ? doc.net : 0))} icon="wallet" />
        <KpiCard label="Pending approval" value={money(pendingAmount)} icon="warning-outline" wash="alert" trend={{ tone: pendingAmount ? "warn" : "ok", label: pendingAmount ? "Queue" : "Clear" }} />
      </KpiGrid>
      <Tabs value={filter} options={options(["all", "pending", "approved", "paid", "rejected", "open", "cancelled"])} onChange={setFilter} />
      <Field label="Search" value={search} onChangeText={setSearch} />
      {!rows.length ? <Label muted>No matching expenses.</Label> : rows.map(doc => <DocCard key={doc.id} doc={doc} onPress={() => setSelected(doc)} />)}
    </> : null}
  </Screen>;
}
