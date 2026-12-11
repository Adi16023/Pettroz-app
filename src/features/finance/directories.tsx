import React, { useState } from "react";
import { useResource, useWrite } from "../../core/query";
import { required } from "../../core/format";
import { Button, DeskCard, DeskRow, DeskSearch, Empty, FilterChips, InfoRows, Screen } from "../../ui";
import { type Bank, type Draft, type FormField, type Vendor, DeleteAction, Form, ResourceStatus, ready, useFinance, useLocalBack } from "./shared";

export function DirectoryScreen({ banking = false, onBack }: { banking?: boolean; onBack?: () => void }) {
  const { path, outletId, dealer } = useFinance();
  const route = banking ? "/api/bank-accounts" : "/api/vendors";
  const resource = useResource<(Bank | Vendor)[]>(path(route));
  const write = useWrite();
  const [search, setSearch] = useState("");
  const [service, setService] = useState("all");
  const [selected, setSelected] = useState<Bank | Vendor | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  useLocalBack(!editing ? selected ? () => setSelected(null) : onBack ?? null : null);
  const fields: FormField[] = banking ? [
    { key: "bankName", label: "Bank name" }, { key: "accountNumber", label: "Account number" },
    { key: "holderName", label: "Account holder" }, { key: "accountType", label: "Account type" },
    { key: "ifsc", label: "IFSC" },
  ] : [
    { key: "name", label: "Vendor name" }, { key: "phone", label: "Phone" },
    { key: "serviceType", label: "Service type" }, { key: "address", label: "Address", multiline: true },
  ];
  const titleOf = (item: Bank | Vendor) => "bankName" in item ? item.bankName : item.name;
  if (editing) return <Form title={`${selected ? "Edit" : "Add"} ${banking ? "bank account" : "vendor"}`}
    initial={editing} fields={fields} busy={write.busy} onCancel={() => setEditing(null)}
    onSave={async draft => {
      const body = { ...draft, outletId };
      if (banking) { required(draft.bankName, "Bank name"); required(draft.accountNumber, "Account number"); required(draft.holderName, "Account holder"); }
      else required(draft.name, "Vendor name");
      await write.save(`${route}${selected ? `/${selected.id}` : ""}`, body, selected ? "PATCH" : "POST");
      setEditing(null); setSelected(null);
    }} />;
  if (selected) return <Screen title={titleOf(selected)}>
    <DeskCard><InfoRows rows={banking ? [
      { label: "Bank", value: (selected as Bank).bankName }, { label: "Account number", value: (selected as Bank).accountNumber },
      { label: "Holder", value: (selected as Bank).holderName }, { label: "Account type", value: (selected as Bank).accountType },
      { label: "IFSC", value: (selected as Bank).ifsc },
    ] : [
      { label: "Name", value: (selected as Vendor).name }, { label: "Phone", value: (selected as Vendor).phone },
      { label: "Service", value: (selected as Vendor).serviceType }, { label: "Address", value: (selected as Vendor).address },
    ]} /></DeskCard>
    {dealer ? <Button title="Edit" onPress={() => setEditing(Object.fromEntries(fields.map(field => [field.key, String((selected as unknown as Draft)[field.key] ?? "")])))} /> : null}
    {dealer && banking ? <DeleteAction title="Remove bank account" description="Remove this bank account from future account choices. Existing banking document references are retained."
      busy={write.busy} onDelete={async () => { await write.save(`/api/bank-accounts/${selected.id}`, undefined, "DELETE"); setSelected(null); }} /> : null}
  </Screen>;
  const services = [...new Set((resource.data ?? []).flatMap(item => "serviceType" in item && item.serviceType ? [item.serviceType] : []))];
  const rows = (resource.data ?? []).filter(item => Object.values(item).join(" ").toLowerCase().includes(search.toLowerCase())
    && (banking || service === "all" || ("serviceType" in item && item.serviceType === service)));
  return <Screen title={banking ? "Bank accounts" : "Vendors"} refreshing={resource.isFetching} onRefresh={() => { void resource.refetch(); }}
    action={dealer ? <Button title="Add" onPress={() => { setSelected(null); setEditing(Object.fromEntries(fields.map(field => [field.key, ""]))); }} /> : undefined}>
    <DeskSearch value={search} onChangeText={setSearch} placeholder={banking ? "Search bank or account" : "Search vendors"} />
    {!banking && services.length ? <FilterChips value={service} onChange={setService} options={[{ value: "all", label: "All services" }, ...services.map(value => ({ value, label: value }))]} /> : null}
    <ResourceStatus queries={[resource]} />
    {ready([resource]) ? <>{!rows.length ? <Empty text={banking ? "No bank accounts yet." : "No vendors yet."} /> : rows.map(item => <DeskRow key={item.id} title={titleOf(item)}
      subtitle={"bankName" in item ? `${item.accountType} · ${item.accountNumber}` : `${item.serviceType} · ${item.phone}`}
      meta={"bankName" in item ? item.holderName : item.address}
      onPress={() => setSelected(item)} />)}</> : null}
  </Screen>;
}
