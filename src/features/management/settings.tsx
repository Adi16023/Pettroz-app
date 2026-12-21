import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { api, messageOf, scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { money, quantity } from "../../core/format";
import { Button, DeskCard, Empty, ErrorNotice, InfoRows, Label, Loading, Screen, Section, Tabs } from "../../ui";
import { confirmAction, Editor, field, object, options, records, ResourceDesk, text, type FormField, type RecordData } from "./shared";
import { StaffScreen } from "./people";
import { equipmentLitres } from "./model";
import { BrandingSettings } from "./files";
import { GeofenceSettings } from "./geofence-settings";

type SettingsProps = { onFormOpenChange?: (open: boolean) => void };
const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SETTING_TABS = [
  { value: "outlet", label: "Outlet" }, { value: "products", label: "Products" }, { value: "tanks", label: "Tanks" },
  { value: "nozzles", label: "Pumps & nozzles" }, { value: "staff", label: "Staff" }, { value: "payments", label: "Payment modes" },
  { value: "banks", label: "Bank accounts" }, { value: "geofence", label: "Check-in area" }, { value: "shifts", label: "Shift types" }, { value: "invoice", label: "Invoice" },
  { value: "messages", label: "Messages" }, { value: "preferences", label: "Preferences" }, { value: "permissions", label: "Permissions" },
  { value: "branding", label: "Branding" },
];

export function SettingsScreen() {
  const [tab, setTab] = useState("outlet");
  const [formOpen, setFormOpen] = useState(false);
  const props = { onFormOpenChange: setFormOpen };
  const switchTab = (next: string) => {
    if (next === tab) return;
    if (formOpen) confirmAction("Leave this section?", "Unsaved form changes will be discarded.", () => { setFormOpen(false); setTab(next); });
    else setTab(next);
  };
  return <View style={{ flex: 1 }}>
    <View><Tabs value={tab} options={SETTING_TABS} onChange={switchTab} /></View>
    <View key={tab} style={{ flex: 1 }}>
      {tab === "products" ? <ProductsSettings {...props} /> : tab === "tanks" || tab === "nozzles" ? <EquipmentSettings kind={tab === "tanks" ? "tank" : "nozzle"} {...props} />
        : tab === "payments" ? <PaymentSettings {...props} /> : tab === "banks" ? <BankSettings {...props} /> : tab === "geofence" ? <GeofenceSettings />
          : tab === "shifts" ? <ShiftTypeSettings /> : tab === "branding" ? <BrandingSettings {...props} /> : tab === "staff" || tab === "permissions" ? <StaffScreen permissionsOnly={tab === "permissions"} {...props} />
            : <OutletSettings section={tab} {...props} />}
    </View>
  </View>;
}

function ProductsSettings(props: SettingsProps) {
  const outletId = useSession(s => s.outletId);
  const fields: FormField[] = [
    field("name", "Product name", { required: true }), field("kind", "Product type", { options: options(["fuel", "lube", "fmcg"]) }),
    field("unit", "Unit", { required: true }), field("brand", "Brand"), field("code", "Product code"), field("hsn", "HSN code"),
    field("gst", "GST %", { kind: "number", required: true }), field("purchasePrice", "Purchase rate", { kind: "number", required: true }),
    field("sellingPrice", "Selling rate", { kind: "number", required: true }), field("onHand", "Opening stock", { kind: "number" }),
    field("minQty", "Minimum stock", { kind: "number" }),
  ];
  return <ResourceDesk {...props} config={{
    title: "Configured products", path: scoped("/api/products", outletId), fields,
    editFields: [...fields.filter(f => f.key !== "kind" && f.key !== "onHand" && f.key !== "minQty"), field("active", "Active", { kind: "boolean" })],
    defaults: { kind: "fuel", unit: "Litre", gst: 0, purchasePrice: 0, sellingPrice: 0, onHand: 0, minQty: 0, active: true },
    rowSubtitle: row => `${text(row.kind)} · Buy ${money(Number(row.purchasePrice))} · Sell ${money(Number(row.sellingPrice))}`,
    badge: row => row.active === false ? "Inactive" : "Active", canCreate: true, canEdit: true, canDelete: true,
    detail: row => ({ Name: row.name, Type: row.kind, Unit: row.unit, Brand: row.brand, Code: row.code, HSN: row.hsn, "GST %": row.gst,
      "Purchase rate": money(Number(row.purchasePrice)), "Selling rate": money(Number(row.sellingPrice)), "On hand": row.onHand, "Minimum stock": row.minQty, Active: row.active, "Price history": row.priceHistory }),
    save: (draft, original, write) => {
      if (Number(draft.gst) > 100) throw new Error("GST cannot exceed 100%.");
      const keys = fields.map(f => f.key).filter(key => !original || !["kind", "onHand", "minQty"].includes(key));
      const body = { ...Object.fromEntries(keys.map(key => [key, draft[key]])), outletId, ...(original ? { active: draft.active !== false } : {}) };
      return write.save(original ? `/api/products/${original.id}` : "/api/products", body, original ? "PATCH" : "POST");
    },
    remove: (row, write) => write.save(`/api/products/${row.id}`, { outletId }, "DELETE"),
  }} />;
}

function EquipmentSettings({ kind, ...props }: SettingsProps & { kind: "tank" | "nozzle" }) {
  const outletId = useSession(s => s.outletId);
  const products = useResource<RecordData[]>(scoped("/api/products", outletId));
  const tanks = useResource<RecordData[]>(kind === "nozzle" ? scoped("/api/equipment?kind=tank", outletId) : null);
  const fuelOptions = (products.data ?? []).filter(p => p.kind === "fuel" && p.active !== false).map(p => ({ label: text(p.name), value: text(p.name) }));
  const fields: FormField[] = [
    field("label", kind === "tank" ? "Tank name" : "Nozzle name", { required: true }),
    field("productName", "Fuel", { options: [{ value: "", label: "Choose fuel" }, ...fuelOptions], required: true }),
    ...(kind === "tank" ? [
      field("capacityLitres", "Capacity (litres)", { kind: "number", required: true }),
      field("liveLitres", "Current stock (litres)", { kind: "number", required: true }),
      field("dipMethod", "Dip method", { options: options(["Manual", "ATG"]) }),
    ] as FormField[] : [
      field("pumpName", "Pump name", { required: true }),
      field("parentId", "Connected tank", { options: [{ value: "", label: "Automatically match fuel tank" }, ...(tanks.data ?? []).map(t => ({ label: `${text(t.label)} · ${text(t.productName)}`, value: t.id! }))] }),
      field("meter", "Opening meter", { kind: "number", required: true }),
    ] as FormField[]),
    field("active", "Active", { kind: "boolean" }),
  ];
  return <ResourceDesk {...props} loadError={products.error ? messageOf(products.error) : tanks.error ? messageOf(tanks.error) : null}
    config={{
      title: kind === "tank" ? "Tanks" : "Pumps & nozzles", path: scoped(`/api/equipment?kind=${kind}`, outletId),
      subtitle: kind === "nozzle" ? "Each nozzle belongs to a pump and a fuel tank. Tank connections are selected at creation." : "Tank capacity and stock are entered in litres.",
      fields, editFields: fields.filter(f => f.key !== "parentId"), defaults: { kind, productName: "", active: true, dipMethod: "Manual", capacityLitres: 0, liveLitres: 0, meter: 0, parentId: "" },
      rowTitle: row => text(row.label),
      rowSubtitle: row => kind === "tank" ? `${text(row.productName)} · ${quantity(equipmentLitres(row.productName, row.liveQty))} / ${quantity(equipmentLitres(row.productName, row.capacity))} L`
        : `${text(row.pumpName)} · ${text(row.productName)} · Meter ${quantity(Number(row.meter))}`,
      badge: row => row.active === false ? "Inactive" : "Active", canCreate: true, canEdit: true, canDelete: true,
      prepare: row => ({ ...row, capacityLitres: equipmentLitres(row.productName, row.capacity), liveLitres: equipmentLitres(row.productName, row.liveQty) }),
      detail: row => ({ Name: row.label, Fuel: row.productName, Pump: row.pumpName,
        ...(kind === "tank" ? { "Capacity (L)": equipmentLitres(row.productName, row.capacity), "Stock (L)": equipmentLitres(row.productName, row.liveQty), "Dip method": row.dipMethod, "Dip chart": row.dipChart, "Connected nozzles": records(row.nozzles).map(n => text(n.label)) }
          : { "Opening meter": row.meter, "Connected tank": tanks.data?.find(t => t.id === row.parentId)?.label ?? "Unassigned" }),
        Active: row.active !== false }),
      save: (draft, original, write) => {
        if (kind === "tank" && Number(draft.liveLitres) > Number(draft.capacityLitres)) throw new Error("Current stock cannot exceed tank capacity.");
        const keys = kind === "tank" ? ["label", "productName", "capacityLitres", "liveLitres", "dipMethod", "active"] : ["label", "productName", "pumpName", "meter", "active"];
        return write.save(original ? `/api/equipment/${original.id}` : "/api/equipment", {
          ...Object.fromEntries(keys.map(k => [k, draft[k]])), outletId, ...(!original ? { kind, parentId: draft.parentId || undefined } : {}),
        }, original ? "PATCH" : "POST");
      },
      remove: (row, write) => write.save(`/api/equipment/${row.id}`, undefined, "DELETE"),
    }} />;
}

function PaymentSettings(props: SettingsProps) {
  const outletId = useSession(s => s.outletId);
  const path = scoped("/api/payment-methods", outletId);
  return <ResourceDesk {...props} config={{
    title: "Payment modes", path, fields: [field("name", "Payment method name", { required: true }), field("active", "Enabled", { kind: "boolean" })],
    defaults: { name: "", active: true }, canCreate: true, canEdit: true,
    rowSubtitle: row => text(row.code), badge: row => row.active === false ? "Disabled" : "Enabled",
    save: async (draft, original, write) => {
      const current = await api<RecordData[]>(path);
      const existing = current.map(r => ({ id: r.id, name: r.name, active: r.active }));
      const methods = original ? existing.map(r => r.id === original.id ? { id: r.id, name: draft.name, active: draft.active } : r) : [...existing, { name: draft.name, active: draft.active }];
      const saved = await write.save<RecordData[]>("/api/payment-methods", { outletId, methods }, "PUT");
      return saved.find(r => original ? r.id === original.id : r.name === draft.name) ?? {};
    },
  }} />;
}

function BankSettings(props: SettingsProps) {
  const outletId = useSession(s => s.outletId);
  return <ResourceDesk {...props} config={{
    title: "Bank accounts", path: scoped("/api/bank-accounts", outletId),
    fields: [field("bankName", "Bank name", { required: true }), field("accountNumber", "Account number", { required: true }),
      field("accountType", "Account type", { options: options(["Current", "Savings", "Overdraft"]) }), field("ifsc", "IFSC"),
      field("holderName", "Account holder", { required: true })],
    defaults: { accountType: "Current" }, canCreate: true, canEdit: true, canDelete: true,
    rowTitle: row => text(row.bankName), rowSubtitle: row => `${text(row.accountNumber)} · ${text(row.holderName)}`,
    save: (draft, original, write) => write.save(original ? `/api/bank-accounts/${original.id}` : "/api/bank-accounts",
      { bankName: draft.bankName, accountNumber: draft.accountNumber, accountType: draft.accountType, holderName: draft.holderName, ifsc: text(draft.ifsc).trim().toUpperCase(), outletId }, original ? "PATCH" : "POST"),
    remove: (row, write) => write.save(`/api/bank-accounts/${row.id}`, undefined, "DELETE"),
  }} />;
}

function ShiftTypeSettings() {
  const outletId = useSession(s => s.outletId);
  const query = useResource<RecordData>(scoped("/api/dealer", outletId));
  const types = records(object(query.data?.desk).shifts);
  return <Screen title="Configured shift types" onRefresh={() => { void query.refetch(); }} refreshing={query.isRefetching}>
    <ErrorNotice message={query.error ? messageOf(query.error) : null} retry={() => { void query.refetch(); }} />
    <Section><Label>The current backend discards shift-type changes when saving dealer settings. Editing is unavailable here to avoid reporting an unsaved change as saved. Existing shifts keep their own times.</Label></Section>
    {query.isLoading ? <Loading /> : types.length ? types.map((type, i) => <DeskCard key={type.id ?? i} title={text(type.name)}>
      <InfoRows rows={[
        { label: "Start", value: text(type.start) }, { label: "End", value: text(type.end) },
        { label: "Kind", value: text(type.kind) }, { label: "Break (minutes)", value: text(type.breakMin) },
        { label: "Enabled", value: type.on ? "Yes" : "No" },
      ]} />
    </DeskCard>) : <Empty text="No custom shift types are stored by the backend." />}
  </Screen>;
}

function OutletSettings({ section, onFormOpenChange }: SettingsProps & { section: string }) {
  const { outletId } = useSession();
  const outlets = useResource<RecordData[]>("/api/outlets");
  const dealer = useResource<RecordData>(scoped("/api/dealer", outletId));
  const owners = useResource<RecordData[]>(scoped("/api/parties?role=owner", outletId));
  const write = useWrite();
  const [editing, setEditing] = useState<RecordData | null>(null);
  const [success, setSuccess] = useState(false);
  const formOpen = Boolean(editing);
  useEffect(() => { onFormOpenChange?.(formOpen); return () => onFormOpenChange?.(false); }, [formOpen, onFormOpenChange]);
  const outlet = outlets.data?.find(row => row.id === outletId);
  const desk = object(dealer.data?.desk);
  const prefs = object(dealer.data?.prefs);
  const bill = object(outlet?.bill);
  const messages = object(outlet?.messages);
  const owner = owners.data?.[0];
  let title = "Outlet information";
  let fields: FormField[] = [];
  let data: RecordData = {};
  if (section === "outlet") {
    fields = [
      field("name", "Outlet name", { required: true }), field("code", "Outlet code", { required: true }), field("dealerName", "Dealer name"),
      field("brand", "Oil company", { options: [{ label: "Not set", value: "" }, ...options(["iocl", "bpcl", "hpcl", "nayara", "jio-bp", "shell", "reliance", "mrpl"])] }),
      field("businessType", "Business type", { options: [{ value: "pump", label: "Petrol pump" }, { value: "cng", label: "CNG station" }, { value: "mixed", label: "Mixed fuel" }] }),
      field("phone", "Phone", { kind: "phone" }), field("email", "Dealer email", { kind: "email" }),
      field("address", "Address", { kind: "multiline" }), field("city", "City"), field("state", "State"), field("pincode", "PIN code"),
      field("opensAt", "Opens at", { kind: "time" }), field("closesAt", "Closes at", { kind: "time" }),
      field("businessDayEnd", "Business day ends at", { kind: "time", required: true, hint: "Operational reports roll over at this local time." }),
      ...WEEK.map((day, i) => field(`day:${i}`, day, { kind: "boolean" })),
    ];
    data = { ...outlet, dealerName: owner?.name ?? "", email: owner?.email ?? "", businessDayEnd: desk.businessDayEnd ?? "00:00",
      ...Object.fromEntries(WEEK.map((_, i) => [`day:${i}`, (outlet?.openDays as boolean[] | undefined)?.[i] === true])) };
  } else if (section === "invoice") {
    title = "Invoice settings";
    data = { template: "Classic", reset: "never", roundOff: "none", copies: "1", ...bill, name: outlet?.name, address: outlet?.address, phone: outlet?.phone, gstin: outlet?.gstin, nextBillNo: outlet?.nextBillNo ?? 1 };
    fields = [
      field("name", "Station name", { required: true }), field("address", "Address", { kind: "multiline" }), field("phone", "Phone", { kind: "phone" }),
      field("gstin", "GSTIN"), field("nextBillNo", "Next bill number", { kind: "number", required: true }),
      field("template", "Template", { options: options(["Classic", "Modern", "Minimal"]) }),
      field("header", "Invoice header"), field("footer", "Invoice footer"), field("prefix", "Number prefix"),
      field("reset", "Number reset", { options: [{ value: "never", label: "Never" }, { value: "year", label: "Each financial year" }] }),
      ...[["showLogo", "Show logo"], ["showQr", "Show QR"], ["showThanks", "Show thanks"], ["pricesIncludeGst", "Prices include GST"], ["showGstBreakup", "Show GST breakup"], ["printAfterPay", "Print after payment"], ["askDuplicate", "Ask before duplicate"]].map(([key, label]) => field(key, label, { kind: "boolean" })),
      field("roundOff", "Round off", { options: [{ value: "none", label: "No rounding" }, { value: "rupee", label: "Nearest rupee" }] }), field("copies", "Copies", { options: options(["1", "2", "3"]) }),
    ];
  } else if (section === "messages") {
    title = "Message settings";
    data = { reminderDays: "7", ...messages };
    fields = [
      field("customerTemplate", "Customer message template", { kind: "multiline" }), field("customerEnabled", "Customer messages", { kind: "boolean" }),
      field("ownerTemplate", "Owner message template", { kind: "multiline" }),
      ...[["billAfterPayment", "Bill after payment"], ["shiftSummary", "Shift summary"], ["creditReminder", "Credit reminders"], ["lubeReminder", "Lubricant reminders"], ["promo", "Promotional messages"]].map(([key, label]) => field(key, label, { kind: "boolean" })),
      field("reminderDays", "Remind after (days)", { kind: "number", required: true }),
    ];
  } else {
    title = "Preferences";
    data = { dateFormat: "dmy", timeFormat: "12", currency: "inr", sessionTimeout: "30", ...prefs };
    fields = [
      field("dateFormat", "Date format", { options: options(["dmy", "mdy"]) }),
      field("timeFormat", "Time format", { options: [{ value: "12", label: "12 hour" }, { value: "24", label: "24 hour" }] }),
      field("currency", "Currency", { options: [{ value: "inr", label: "INR (₹)" }] }),
      ...[["autoLogout", "Automatic logout"], ["lowStock", "Low-stock alerts"], ["sound", "Sound"], ["editPast", "Allow past entry edits"], ["pinOnClose", "PIN on shift close"], ["multipleLogin", "Multiple logins"]].map(([key, label]) => field(key, label, { kind: "boolean" })),
      field("sessionTimeout", "Session timeout (minutes)", { kind: "number", required: true }),
    ];
  }
  const error = outlets.error || dealer.error || owners.error;
  const reload = () => { void outlets.refetch(); void dealer.refetch(); void owners.refetch(); };
  if (editing) return <Editor title={title} initial={editing} fields={fields} busy={write.busy} error={write.error}
    onClose={() => setEditing(null)} onSave={async draft => {
      if (section === "outlet") {
        const body = Object.fromEntries(fields.filter(f => !f.key.startsWith("day:") && f.key !== "businessDayEnd").map(f => [f.key, draft[f.key]]));
        await write.save(`/api/outlets/${outletId}`, { ...body, openDays: WEEK.map((_, i) => draft[`day:${i}`] === true) }, "PATCH");
        const latest = await api<RecordData>(scoped("/api/dealer", outletId));
        await write.save("/api/dealer", { outletId, desk: { ...object(latest.desk), businessDayEnd: draft.businessDayEnd } }, "PATCH");
      } else if (section === "invoice") {
        if (!Number.isInteger(draft.nextBillNo) || Number(draft.nextBillNo) < 1) throw new Error("Next bill number must be a positive whole number.");
        const stationKeys = ["name", "address", "phone", "gstin", "nextBillNo"];
        const updatedBill = { ...bill, ...Object.fromEntries(fields.filter(f => !stationKeys.includes(f.key)).map(f => [f.key, draft[f.key]])) };
        await write.save(`/api/outlets/${outletId}`, { ...Object.fromEntries(stationKeys.map(k => [k, draft[k]])), bill: updatedBill }, "PATCH");
      } else if (section === "messages") {
        await write.save(`/api/outlets/${outletId}`, { messages: { ...messages, ...draft, reminderDays: text(draft.reminderDays) } }, "PATCH");
      } else {
        if (Number(draft.sessionTimeout) < 1) throw new Error("Session timeout must be greater than zero.");
        const latest = await api<RecordData>(scoped("/api/dealer", outletId));
        await write.save("/api/dealer", { prefs: { ...object(latest.prefs), ...Object.fromEntries(fields.map(f => [f.key, draft[f.key]])), sessionTimeout: text(draft.sessionTimeout) } }, "PATCH");
      }
      setEditing(null); setSuccess(true); reload();
    }} />;
  return <Screen title={title} refreshing={outlets.isRefetching || dealer.isRefetching} onRefresh={reload}
    action={!error && outlet && dealer.data && owner ? <Button title="Edit" onPress={() => { setEditing(data); setSuccess(false); write.clearError(); }} /> : undefined}>
    <ErrorNotice message={error ? messageOf(error) : write.error} retry={reload} />
    {success ? <Section><Label>Settings saved.</Label></Section> : null}
    {section === "preferences" ? <Section><Label muted>Preferences are saved for the dealer. Device-specific enforcement depends on the consuming application.</Label></Section> : null}
    {outlets.isLoading || dealer.isLoading || owners.isLoading ? <Loading /> : outlet ? <DeskCard title={title}><InfoRows rows={fields.map(f => ({
      label: f.label,
      value: data[f.key] == null || data[f.key] === "" ? (f.kind === "boolean" ? "No" : "Not set") : typeof data[f.key] === "boolean" ? data[f.key] ? "Yes" : "No" : String(data[f.key]),
    }))} /></DeskCard> : <Empty text="No outlet available." />}
  </Screen>;
}
