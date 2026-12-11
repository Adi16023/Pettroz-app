import React, { useEffect, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { api, messageOf } from "../../core/api";
import { invalidateWriteEffects, useResource, useWrite } from "../../core/query";
import type { Product, Shift } from "../../core/types";
import { dateLabel, money, numberInput, required, today, validDate } from "../../core/format";
import { Text } from "../../ui/typography";
import { Icon, type IconName } from "../../ui/icon";
import { colors, surface } from "../../ui/theme";
import { CreditActions, CreditAddMenu, CreditCustomerCard, CreditSectionTabs, CustomerMark, customerPhoto, DriverCard, TempCustomerCard, VehicleCard, VehicleMark } from "./credit-cards";
import {
  checkIndianMobile, checkOptionalEmail, checkOptionalGstin, checkOptionalIndianMobile, checkRequiredText, checkVehicleNumber,
  isEmail, isGstin, isIndianMobile, normalizeIndianMobile,
} from "../../core/validation";
import { useLiveError } from "../../core/live-validation";
import {
  Button, DateField, DeskCard, DeskSearch, Empty, ErrorNotice, Field, FilterChips,
  InfoRows, KpiCard, KpiGrid, Label, Picker, QuickActions, Screen, SheetModal, Stamp, Stat, VehicleNumberSelect,
} from "../../ui";
import { confirmDiscard } from "../../ui/confirm";
import {
  creditBooks, creditHealthLabel, creditHealthOf, creditHealthTone, creditReminderBody, customerDrivers, mergeVehicles, movementSign,
  ownCreditShifts, type CreditCustomer, type CreditDriver, type Movement, type TempCustomer,
} from "./credit-model";
import { type Customer, type Draft, type FinanceDoc, DeleteAction, DocDetail, Form, ResourceStatus, amountField, dateField, modeField,
  modes, newDocument, noteField, options, ready, round2, sum, useFinance, useLocalBack } from "./shared";
import { shareReport } from "./export-files";

type PickedImage = { uri: string; name: string; mimeType: string; base64: string };

function CreditCustomerSelect({ customers, value, disabled, onChange }: {
  customers: CreditCustomer[];
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = customers.find(item => item.id === value);
  const query = search.trim().toLowerCase();
  const visible = customers.filter(item => !query || `${item.name} ${item.phone ?? ""}`.toLowerCase().includes(query));
  function close() {
    setOpen(false);
    setSearch("");
  }
  return <View style={creditStyles.customerField}>
    <Text style={creditStyles.customerLabel}>Customer</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Customer" disabled={disabled} onPress={() => setOpen(true)}
      style={[creditStyles.customerSelect, disabled && creditStyles.pressed]}>
      <Text style={[creditStyles.customerValue, !selected && creditStyles.customerPlaceholder]} numberOfLines={1}>
        {selected ? (selected.phone ? `${selected.name} · ${selected.phone}` : selected.name) : "Select customer"}
      </Text>
      <Icon name="chevron-down" size={16} color={colors.muted} />
    </Pressable>
    <SheetModal visible={open} onClose={close} closeLabel="Close customer options">
      <View style={creditStyles.customerSheet}>
        <Text style={creditStyles.customerSheetTitle}>Customer</Text>
        <Field label="Search customer" value={search} onChangeText={setSearch} />
        {visible.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => { onChange(item.id); close(); }}
          style={({ pressed }) => [creditStyles.customerOption, pressed && creditStyles.pressed]}>
          <View style={creditStyles.flex}>
            <Text style={[creditStyles.customerName, item.id === value && creditStyles.customerNameActive]}>{item.name}</Text>
            <Text style={creditStyles.customerMeta}>{item.phone || "No mobile"}</Text>
          </View>
          {item.id === value ? <Icon name="checkmark-circle" size={20} color={colors.primary} /> : null}
        </Pressable>)}
        {!visible.length ? <Label muted>{customers.length ? "No customers match." : "No registered customers yet."}</Label> : null}
      </View>
    </SheetModal>
  </View>;
}

function CreditEntryForm({ kind, customers, products, initialPartyId, dealer, busy, onCancel, onSave }: {
  kind: "sale" | "payment";
  customers: CreditCustomer[];
  products: Product[];
  initialPartyId?: string;
  dealer: boolean;
  busy: boolean;
  onCancel: () => void;
  onSave: (party: CreditCustomer, values: Draft) => Promise<void>;
}) {
  const [partyId, setPartyId] = useState(initialPartyId ?? "");
  const [docDate, setDocDate] = useState(today());
  const [docNo, setDocNo] = useState("");
  const [productName, setProductName] = useState("");
  const [qty, setQty] = useState("");
  const [rate, setRate] = useState("");
  const [vehicle, setVehicle] = useState(() => {
    const account = customers.find(item => item.id === initialPartyId);
    return account ? (mergeVehicles(account.vehicles, account.vehicle)[0] ?? "") : "";
  });
  const [dueDate, setDueDate] = useState("");
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState("cash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const account = customers.find(item => item.id === partyId);
  const vehicles = account ? mergeVehicles(account.vehicles, account.vehicle) : [];
  const saleAmount = round2((Number(qty) || 0) * (Number(rate) || 0));
  const dirty = Boolean(partyId !== (initialPartyId ?? "") || docNo || productName || qty || rate || vehicle || dueDate || amount || reference || note || mode !== "cash" || docDate !== today());
  const working = busy || saving;
  const leave = () => {
    if (working) return;
    if (!dirty) onCancel();
    else confirmDiscard(onCancel, "Your unsaved changes will be lost.");
  };
  useLocalBack(leave);

  async function submit() {
    if (working) return;
    setError(null);
    if (!account || account.virtual) {
      setError("Choose a registered customer.");
      return;
    }
    setSaving(true);
    try {
      await onSave(account, {
        docDate, docNo, product: productName, qty, rate, vehicle, dueDate, amount, mode, reference, note, partyId,
      });
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setSaving(false);
    }
  }

  return <Screen title={kind === "sale" ? "Add credit sale" : "Add collection"}
    action={<Button title="Cancel" variant="secondary" disabled={working} onPress={leave} />}>
    <ErrorNotice message={error} />
    <DeskCard>
      <CreditCustomerSelect customers={customers} value={partyId} disabled={working}
        onChange={value => {
          setPartyId(value);
          const next = customers.find(item => item.id === value);
          setVehicle(next ? (mergeVehicles(next.vehicles, next.vehicle)[0] ?? "") : "");
          setError(null);
        }} />
      <DateField label="Date" value={docDate} onChange={setDocDate} />
      {kind === "sale" ? <>
        <VehicleNumberSelect label="Vehicle" value={vehicle} options={vehicles} disabled={working || !account}
          onChange={setVehicle} onCreate={value => setVehicle(value.toUpperCase())} />
        <Picker label="Product" value={productName} disabled={working}
          options={products.filter(product => product.active !== false).map(product => ({ label: product.name, value: product.name }))}
          onChange={value => {
            setProductName(value);
            const product = products.find(item => item.name === value);
            if (product?.sellingPrice != null && !rate) setRate(String(product.sellingPrice));
          }} />
        <Field label="Quantity (fuel: litres; shop: units)" value={qty} keyboardType="decimal-pad" editable={!working}
          onChangeText={setQty} />
        <Field label="Rate" value={rate} keyboardType="decimal-pad" editable={!working} onChangeText={setRate} />
        <Stat label="Amount" value={money(saleAmount)} />
        <Field label="Invoice number (optional)" value={docNo} editable={!working} onChangeText={setDocNo} />
        <DateField label="Due date" value={dueDate} allowEmpty onChange={setDueDate} />
        {account ? <Label muted>
          {account.name} · Limit {money(account.creditLimit)} · Outstanding {money(account.outstanding)} · Available {money((account.creditLimit ?? 0) - (account.outstanding ?? 0))}
          {saleAmount > 0 ? ` · New outstanding ${money((account.outstanding ?? 0) + saleAmount)}` : ""}
        </Label> : <Label muted>Select a customer to see limit, outstanding and available credit.</Label>}
        {account && saleAmount > 0 && (account.outstanding ?? 0) + saleAmount > (account.creditLimit ?? 0) ? <Label muted>
          {dealer ? "This sale exceeds the customer's credit limit." : "This sale exceeds the customer's credit limit. Ask the dealer."}
        </Label> : null}
      </> : <>
        <Field label="Amount" value={amount} keyboardType="decimal-pad" editable={!working} onChangeText={setAmount} />
        <Picker label="Payment mode" value={mode} options={modes} disabled={working} onChange={setMode} />
        <Field label="Payment reference" value={reference} editable={!working} onChangeText={setReference} />
        {account ? <Label muted>{account.name} · Outstanding {money(account.outstanding)}</Label> : null}
      </>}
      <Field label="Notes" value={note} multiline editable={!working} onChangeText={setNote} />
    </DeskCard>
    <Button title={kind === "sale" ? "Save sale" : "Save collection"} busy={working} onPress={() => { void submit(); }} />
  </Screen>;
}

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

async function pickCustomerImage(): Promise<PickedImage | null> {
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
  return { uri: asset.uri.startsWith("content:") ? `data:${mimeType};base64,${base64}` : uri, name: asset.name || "customer.jpg", mimeType, base64 };
}

function nextDriverId(existing: CreditDriver[], partyId: string) {
  let index = existing.length + 1;
  let id = `driver-${partyId}-${index}`;
  while (existing.some(driver => driver.id === id)) {
    index += 1;
    id = `driver-${partyId}-${index}`;
  }
  return id;
}

function useDriverPhotos(drivers: CreditDriver[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = drivers.map(driver => `${encodeURIComponent(driver.id)}\t${encodeURIComponent(driver.photoId ?? "")}\t${encodeURIComponent(driver.photoUrl ?? "")}`).join("\n");
  useEffect(() => {
    let cancelled = false;
    const current = key ? key.split("\n").map(line => {
      const [id, photoId, photoUrl] = line.split("\t");
      return { id: decodeURIComponent(id), photoId: decodeURIComponent(photoId), photoUrl: decodeURIComponent(photoUrl) };
    }) : [];
    void Promise.all(current.map(async driver => {
      if (driver.photoUrl) return [driver.id, driver.photoUrl] as const;
      if (!driver.photoId) return null;
      try {
        const file = await api<{ url?: string }>(`/api/files/${encodeURIComponent(driver.photoId)}`);
        return file.url ? [driver.id, file.url] as const : null;
      } catch {
        return null;
      }
    })).then(rows => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const row of rows) if (row) next[row[0]] = row[1];
      setUrls(next);
    });
    return () => { cancelled = true; };
  }, [key]);
  return urls;
}

async function uploadDriverPhoto(outletId: string, image: PickedImage) {
  const uploaded = await api<{ id: string; key: string; url?: string | null }>("/api/files", {
    method: "POST",
    body: { outletId, kind: "customer", name: image.name, contentType: image.mimeType, data: image.base64 },
  });
  let photoUrl = uploaded.url ?? "";
  if (!photoUrl) {
    try {
      const file = await api<{ url?: string }>(`/api/files/${encodeURIComponent(uploaded.id)}`);
      photoUrl = file.url ?? "";
    } catch { photoUrl = ""; }
  }
  return { photoKey: uploaded.key, photoId: uploaded.id, photoUrl: photoUrl || null };
}

async function saveCustomerPhoto(outletId: string, partyId: string, image: PickedImage | null, clear: boolean) {
  if (image) {
    const uploaded = await api<{ id: string; key: string }>("/api/files", {
      method: "POST",
      body: { outletId, kind: "customer", name: image.name, contentType: image.mimeType, data: image.base64 },
    });
    await api(`/api/parties/${partyId}`, { method: "PATCH", body: { profile: { photoKey: uploaded.key } } });
    return;
  }
  if (clear) await api(`/api/parties/${partyId}`, { method: "PATCH", body: { profile: { photoKey: "" } } });
}

export function CreditScreen({ ledger = false }: { ledger?: boolean }) {
  const { path, user, outletId, dealer, owner, writable, can } = useFinance();
  const own = user?.role === "credit_customer";
  const people = useResource<Customer[] | Customer>(path(own ? `/api/parties/${user.id}` : "/api/parties?role=credit_customer"));
  const docs = useResource<FinanceDoc[]>(path(`/api/documents?kind=sale,receipt,adjustment${own ? `&partyId=${encodeURIComponent(user.id)}` : ""}`));
  const shifts = useResource<Shift[]>(path("/api/shifts"));
  const products = useResource<Product[]>(!own && !ledger && writable ? path("/api/products") : null);
  const temporary = useResource<TempCustomer[]>(!own && !ledger ? path("/api/temp-credit-customers") : null);
  const queries = [people, docs, shifts, ...(!own && !ledger ? [temporary, ...(writable ? [products] : [])] : [])];
  const write = useWrite();
  const [tab, setTab] = useState(ledger ? "movements" : "customers"), [search, setSearch] = useState("");
  const [remindOpen, setRemindOpen] = useState(false);
  const [remindSearch, setRemindSearch] = useState("");
  const [healthFilter, setHealthFilter] = useState("all");
  const [dueFilter, setDueFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(own ? user.id : null);
  const [detailTab, setDetailTab] = useState("overview");
  const [movement, setMovement] = useState<Movement | null>(null);
  const [tempId, setTempId] = useState<string | null>(null);
  const [form, setForm] = useState<{ type: string; initial: Draft } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [draftVehicle, setDraftVehicle] = useState("");
  const [vehicleBusy, setVehicleBusy] = useState(false);
  const [vehicleQuery, setVehicleQuery] = useState("");
  const [driverQuery, setDriverQuery] = useState("");
  const [addingVehicle, setAddingVehicle] = useState(false);
  const [driverDraft, setDriverDraft] = useState<{ id?: string; name: string; phone: string; vehicle: string } | null>(null);
  const [driverPhoto, setDriverPhoto] = useState<PickedImage | null>(null);
  const [driverClearPhoto, setDriverClearPhoto] = useState(false);
  const [driverBusy, setDriverBusy] = useState(false);
  const [vehicleFocus, setVehicleFocus] = useState<string | null>(null);
  const [driverFocus, setDriverFocus] = useState<string | null>(null);
  const [photo, setPhoto] = useState<PickedImage | null>(null);
  const [photoMenu, setPhotoMenu] = useState(false);
  const [clearPhoto, setClearPhoto] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const vehicleLive = useLiveError(draftVehicle, checkVehicleNumber);
  const rawCustomers = Array.isArray(people.data) ? people.data : people.data ? [people.data] : [];
  const customers = own ? rawCustomers.filter(account => account.id === user.id) : rawCustomers;
  const scopedDocs = own ? (docs.data ?? []).filter(doc => doc.partyId === user.id) : docs.data ?? [];
  const scopedShifts = own ? customers[0] ? ownCreditShifts(shifts.data ?? [], customers[0]) : [] : shifts.data ?? [];
  const books = creditBooks(customers, scopedDocs, scopedShifts, own ? [] : temporary.data ?? []);
  const selected = books.accounts.find(account => account.id === (own ? user.id : selectedId));
  const temp = books.temps.find(person => person.id === tempId);
  const selectedDrivers = customerDrivers(selected);
  const driverPhotoUrls = useDriverPhotos(selectedDrivers);
  useLocalBack(!form && (driverDraft || vehicleFocus || driverFocus || remindOpen || movement || temp || (!own && selected)) ? () => {
    if (driverDraft) { setDriverDraft(null); setDriverPhoto(null); setDriverClearPhoto(false); setError(null); }
    else if (movement) setMovement(null);
    else if (vehicleFocus) setVehicleFocus(null);
    else if (driverFocus) setDriverFocus(null);
    else if (remindOpen) { setRemindOpen(false); setRemindSearch(""); }
    else if (temp) setTempId(null);
    else if (addingVehicle) { setAddingVehicle(false); setDraftVehicle(""); vehicleLive.reset(); }
    else if (detailTab === "vehicles" || detailTab === "drivers" || detailTab === "ledger") { setDetailTab("overview"); setDraftVehicle(""); setVehicleQuery(""); setDriverQuery(""); vehicleLive.reset(); }
    else { setSelectedId(null); setDetailTab("overview"); setDraftVehicle(""); setPhotoMenu(false); setAddingVehicle(false); setVehicleQuery(""); setDriverQuery(""); setVehicleFocus(null); setDriverFocus(null); vehicleLive.reset(); }
  } : null);
  const customerFields = [
    { key: "name", label: "Customer name", check: (value: string) => checkRequiredText(value, "Customer name") },
    { key: "phone", label: "Mobile", check: (value: string) => checkIndianMobile(value, "mobile") },
    { key: "altPhone", label: "Alternate mobile", check: (value: string) => checkOptionalIndianMobile(value, "alternate mobile") },
    { key: "customerType", label: "Customer type", options: options(["Fleet", "Travels", "Staff bus", "Retail"]) },
    { key: "address", label: "Address", multiline: true },
    { key: "gstin", label: "GST number", check: (value: string) => checkOptionalGstin(value) },
    { key: "email", label: "Email", check: (value: string) => checkOptionalEmail(value) },
    { key: "designation", label: "Notes", multiline: true },
    { key: "creditLimit", label: "Credit limit", numeric: true },
    { key: "creditPeriodDays", label: "Credit period", options: [{ label: "7 days", value: "7" }, { label: "15 days", value: "15" }, { label: "30 days", value: "30" }] },
  ];
  function showForm(type: string, initial: Draft = {}) {
    write.clearError(); setError(null); setPhoto(null); setClearPhoto(false); setPhotoError(null);
    setForm({ type, initial: { ...newDocument(), reference: "", ...initial } });
  }
  async function choosePhoto() {
    setPhotoBusy(true); setPhotoError(null);
    try {
      const next = await pickCustomerImage();
      if (!next) return;
      setPhoto(next);
      setClearPhoto(false);
    } catch (failure) { setPhotoError(failure instanceof Error ? failure.message : "The image could not be read."); }
    finally { setPhotoBusy(false); }
  }
  async function changeSelectedPhoto(clear = false) {
    if (!selected || !outletId || photoBusy) return;
    setPhotoBusy(true); setError(null);
    try {
      if (clear) await saveCustomerPhoto(outletId, selected.id, null, true);
      else {
        const next = await pickCustomerImage();
        if (!next) return;
        await saveCustomerPhoto(outletId, selected.id, next, false);
      }
      await invalidateWriteEffects(user?.id, ["parties"]);
      await people.refetch();
    } catch (failure) { setError(messageOf(failure)); }
    finally { setPhotoBusy(false); }
  }
  function editCustomer(account: CreditCustomer) {
    showForm("edit_customer", {
      ...Object.fromEntries(customerFields.map(field => [field.key, String((account as unknown as Draft)[field.key] ?? "")])),
      customerType: account.customerType || "Retail",
      gstin: account.gstin ?? "",
      vehicle: account.vehicle ?? "",
      creditLimit: String(account.creditLimit ?? 0),
      creditPeriodDays: String(account.creditPeriodDays ?? 15),
    });
  }
  const selectedVehicles = (() => {
    if (!selected) return [] as string[];
    const fromMoves = books.movements.filter(txn => txn.accountId === selected.id).map(txn => {
      const match = txn.note.match(/·\s*([A-Z0-9-]+)\s*$/i);
      return match?.[1] ?? "";
    });
    return mergeVehicles(selected.vehicles, selected.vehicle, fromMoves);
  })();
  const canManageFleet = Boolean(selected && !own && !ledger && writable && !selected.virtual);
  function vehicleDetail(vehicle: string) {
    if (!selected) return "Linked vehicle";
    const sales = vehicleActivity(vehicle);
    if (!sales.length) return "Linked vehicle";
    return `${sales.length} activit${sales.length === 1 ? "y" : "ies"} · ${money(sum(sales, txn => txn.amount))}`;
  }
  function mentions(value: string, ...fields: (string | null | undefined)[]) {
    const key = value.trim().toLowerCase();
    if (!key) return false;
    return fields.some(field => (field || "").toLowerCase().includes(key));
  }
  function vehicleActivity(vehicle: string) {
    if (!selected) return [] as Movement[];
    return books.movements.filter(txn => {
      if (txn.accountId !== selected.id) return false;
      const doc = (docs.data ?? []).find(item => item.id === txn.id);
      return mentions(vehicle, doc?.vehicle, txn.note, doc?.note);
    }).sort((a, b) => b.at.localeCompare(a.at));
  }
  function driverActivity(driver: CreditDriver) {
    if (!selected) return [] as Movement[];
    return books.movements.filter(txn => {
      if (txn.accountId !== selected.id) return false;
      const doc = (docs.data ?? []).find(item => item.id === txn.id);
      if (driver.vehicle && mentions(driver.vehicle, doc?.vehicle, txn.note, doc?.note)) return true;
      return mentions(driver.name, txn.note, doc?.note) || Boolean(driver.phone && mentions(driver.phone, txn.note, doc?.note));
    }).sort((a, b) => b.at.localeCompare(a.at));
  }
  async function chooseDriverPhoto() {
    setPhotoBusy(true); setPhotoError(null); setError(null);
    try {
      const next = await pickCustomerImage();
      if (!next) return;
      setDriverPhoto(next);
      setDriverClearPhoto(false);
    } catch (failure) { setPhotoError(failure instanceof Error ? failure.message : "The image could not be read."); }
    finally { setPhotoBusy(false); }
  }
  async function saveDriver() {
    if (!selected || !driverDraft || selected.virtual || !outletId) return;
    const name = driverDraft.name.trim();
    if (!name) { setError("Enter the driver name."); return; }
    const phone = driverDraft.phone.trim() ? normalizeIndianMobile(driverDraft.phone) : "";
    if (driverDraft.phone.trim() && !isIndianMobile(phone)) { setError("Enter a 10-digit mobile starting with 6–9."); return; }
    const vehicle = driverDraft.vehicle.trim().toUpperCase();
    const current = customerDrivers(books.accounts.find(account => account.id === selected.id) ?? selected);
    if (current.some(driver => driver.id !== driverDraft.id && driver.name.toLowerCase() === name.toLowerCase() && (driver.phone || "") === phone)) {
      setError("That driver is already on this customer.");
      return;
    }
    setDriverBusy(true); setError(null);
    try {
      const existing = current.find(driver => driver.id === driverDraft.id);
      let photoKey = existing?.photoKey;
      let photoId = existing?.photoId;
      let photoUrl = existing?.photoUrl ?? null;
      if (driverPhoto) {
        const uploaded = await uploadDriverPhoto(outletId, driverPhoto);
        photoKey = uploaded.photoKey;
        photoId = uploaded.photoId;
        photoUrl = uploaded.photoUrl;
      } else if (driverClearPhoto) {
        photoKey = "";
        photoId = "";
        photoUrl = null;
      }
      const nextDriver: CreditDriver = {
        id: existing?.id || nextDriverId(current, selected.id),
        name,
        phone,
        vehicle,
        photoKey,
        photoId,
        photoUrl,
        active: existing?.active !== false,
      };
      const drivers = existing ? current.map(driver => driver.id === existing.id ? nextDriver : driver) : [...current, nextDriver];
      await write.save(`/api/parties/${selected.id}`, { profile: { drivers } }, "PATCH");
      await people.refetch();
      setDriverDraft(null);
      setDriverPhoto(null);
      setDriverClearPhoto(false);
      setDetailTab("drivers");
    } catch (failure) { setError(messageOf(failure)); }
    finally { setDriverBusy(false); }
  }

  if (form && (form.type === "sale" || form.type === "payment")) {
    const kind = form.type;
    return <CreditEntryForm
      kind={kind}
      customers={books.accounts.filter(account => !account.virtual)}
      products={products.data ?? []}
      initialPartyId={form.initial.partyId || selected?.id}
      dealer={dealer}
      busy={write.busy}
      onCancel={() => setForm(null)}
      onSave={async (party, values) => {
        const amount = kind === "sale" ? round2(numberInput(values.qty, "Quantity", false) * numberInput(values.rate, "Rate", false))
          : numberInput(values.amount, "Amount", false);
        if (kind === "sale") {
          required(values.product, "Product");
          if (!dealer && ["restricted", "frozen", "blacklisted"].includes(party.creditStatus ?? "")) throw new Error("This customer is restricted. Ask the dealer.");
          if (!dealer && amount + (party.outstanding ?? 0) > (party.creditLimit ?? 0)) throw new Error("This sale exceeds the customer's credit limit. Ask the dealer.");
          if (values.vehicle.trim()) {
            try { await api(`/api/parties/${party.id}/vehicles`, { method: "POST", body: { vehicle: values.vehicle.trim().toUpperCase() } }); }
            catch { /* Duplicate or unsupported vehicle numbers still belong on the sale. */ }
          }
        }
        const product = (products.data ?? []).find(item => item.name === values.product);
        await write.save("/api/documents", { outletId, partyId: party.id, docDate: validDate(values.docDate),
          kind: kind === "sale" ? "sale" : "receipt", category: kind === "sale" ? null : "credit_collection",
          amount, net: amount, status: kind === "sale" ? "open" : "completed", mode: kind === "sale" ? "credit" : values.mode,
          note: values.note.trim() || (kind === "sale" ? "" : values.reference.trim() || "Collection"), reference: values.reference.trim() || null,
          ...(kind === "sale" ? { docNo: values.docNo.trim() || null, dueDate: values.dueDate ? validDate(values.dueDate) : null,
            vehicle: values.vehicle.trim() || null, lines: [{ productId: product?.id ?? null, productName: values.product, description: values.product,
              qty: numberInput(values.qty, "Quantity", false), rate: numberInput(values.rate, "Rate", false), amount }] } : {}) });
        setForm(null);
      }}
    />;
  }
  if (form) {
    const type = form.type;
    const editingCustomer = type === "edit_customer";
    const customerForm = editingCustomer || type === "new_customer";
    const tempForm = type === "new_temp" || type === "edit_temp";
    const vehicleOptions = selectedVehicles.map(value => ({ label: value, value }));
    const fields = customerForm ? [...customerFields, ...(editingCustomer ? [
      { key: "vehicle", label: "Vehicle", creatable: true, options: vehicleOptions },
    ] : [
      { key: "openingOutstanding", label: "Opening outstanding", numeric: true },
      { key: "openingDate", label: "Opening balance date" },
    ])] : tempForm ? [
      { key: "name", label: "Customer name", check: (value: string) => checkRequiredText(value, "Customer name") },
      { key: "phone", label: "Mobile" },
      { key: "vehicle", label: "Vehicle", creatable: true, options: [] },
    ] : type === "sale" ? [dateField, { key: "docNo", label: "Invoice number (optional)" },
      { key: "product", label: "Product", options: (products.data ?? []).filter(product => product.active !== false).map(product => ({ label: product.name, value: product.name })) },
      { key: "qty", label: "Quantity (fuel: litres; shop: units)", numeric: true }, { key: "rate", label: "Rate", numeric: true },
      { key: "vehicle", label: "Vehicle", creatable: true, options: vehicleOptions },
      { key: "dueDate", label: "Due date (optional YYYY-MM-DD)" }, noteField]
      : type === "invoice" ? [{ key: "docNo", label: "Invoice number" }]
        : [dateField, amountField, modeField, { key: "reference", label: "Payment reference" }, noteField];
    const photoPreview = photo?.uri ?? (clearPhoto ? null : editingCustomer ? customerPhoto(selected ?? {}) : null);
    return <Form title={customerForm ? editingCustomer ? "Edit customer" : "Add credit customer" : tempForm ? type === "edit_temp" ? "Edit temporary credit customer" : "Add temporary credit customer" : type === "sale" ? "Credit sale" : type === "invoice" ? "Edit invoice number" : `Collect from ${selected?.name ?? ""}`}
      initial={form.initial} fields={fields} busy={write.busy || photoBusy} onCancel={() => setForm(null)}
      onSave={async values => {
        if (customerForm) {
          const phone = normalizeIndianMobile(required(values.phone, "Mobile"));
          if (!isIndianMobile(phone)) throw new Error("Enter a 10-digit mobile starting with 6–9.");
          if (values.gstin?.trim() && !isGstin(values.gstin)) throw new Error("Enter a valid 15-character GSTIN.");
          if (values.email?.trim() && !isEmail(values.email)) throw new Error("Enter a valid email address.");
          if (!outletId) throw new Error("Choose an outlet first.");
          const body: Record<string, unknown> = { name: required(values.name, "Name"), phone, altPhone: values.altPhone.trim() || null,
            email: values.email.trim() || null, address: values.address.trim() || null, designation: values.designation.trim() || null,
            customerType: values.customerType, gstin: values.gstin.trim() || null,
            creditLimit: numberInput(values.creditLimit || "0", "Credit limit"),
            creditPeriodDays: values.creditPeriodDays ? numberInput(values.creditPeriodDays, "Credit period") : null };
          if (values.creditPeriodDays && !Number.isInteger(Number(values.creditPeriodDays))) throw new Error("Credit period must be a whole number of days.");
          if (editingCustomer) {
            Object.assign(body, { vehicle: values.vehicle.trim() || null });
            await write.save(`/api/parties/${selected!.id}`, body, "PATCH");
            if (photo || clearPhoto) {
              await saveCustomerPhoto(outletId, selected!.id, photo, clearPhoto && !photo);
              await invalidateWriteEffects(user?.id, ["parties"]);
            }
          } else {
            Object.assign(body, { outletId, role: "credit_customer" });
            const created = await write.save<{ id: string }>("/api/parties", body, "POST");
            if (photo && created?.id) {
              await saveCustomerPhoto(outletId, created.id, photo, false);
              await invalidateWriteEffects(user?.id, ["parties"]);
            }
            const opening = numberInput(values.openingOutstanding || "0", "Opening outstanding");
            if (opening > 0 && created.id) {
              await write.save("/api/documents", {
                outletId, partyId: created.id, partyName: required(values.name, "Name"),
                kind: "adjustment", category: "debit_note", amount: opening, net: opening,
                note: "Opening outstanding", docDate: values.openingDate ? validDate(values.openingDate) : today(), status: "open",
              });
            }
          }
        } else if (tempForm) {
          await write.save(type === "edit_temp" ? `/api/temp-credit-customers/${temp!.id}` : "/api/temp-credit-customers",
            { outletId, name: required(values.name, "Name"), phone: values.phone.trim(), vehicle: values.vehicle.trim() }, type === "edit_temp" ? "PATCH" : "POST");
        } else if (type === "invoice") {
          await write.save(`/api/documents/${movement!.id}`, { docNo: required(values.docNo, "Invoice number") }, "PATCH");
          setMovement(null);
        } else {
          if (!selected || selected.virtual) throw new Error("Select a registered customer.");
          const amount = type === "sale" ? round2(numberInput(values.qty, "Quantity", false) * numberInput(values.rate, "Rate", false))
            : numberInput(values.amount, "Amount", false);
          if (type === "sale") {
            required(values.product, "Product");
            if (!dealer && ["restricted", "frozen", "blacklisted"].includes(selected.creditStatus ?? "")) throw new Error("This customer is restricted. Ask the dealer.");
            if (!dealer && amount + (selected.outstanding ?? 0) > (selected.creditLimit ?? 0)) throw new Error("This sale exceeds the customer's credit limit. Ask the dealer.");
          }
          await write.save("/api/documents", { outletId, partyId: selected.id, docDate: validDate(values.docDate),
            kind: type === "sale" ? "sale" : "receipt", category: type === "sale" ? null : "credit_collection",
            amount, net: amount, status: type === "sale" ? "open" : "completed", mode: type === "sale" ? "credit" : values.mode,
            note: values.note.trim() || (type === "sale" ? "" : values.reference.trim() || "Collection"), reference: values.reference.trim() || null,
            ...(type === "sale" ? { docNo: values.docNo.trim() || null, dueDate: values.dueDate ? validDate(values.dueDate) : null,
              vehicle: values.vehicle.trim() || null, lines: [{ productName: values.product, description: values.product,
                qty: numberInput(values.qty, "Quantity", false), rate: numberInput(values.rate, "Rate", false), amount }] } : {}) });
        }
        setForm(null);
      }}>{values => <>
        {type === "sale" && selected ? <><Stat label="Sale amount" value={money(round2((Number(values.qty) || 0) * (Number(values.rate) || 0)))} />
          <Label>Limit {money(selected.creditLimit)} · outstanding {money(selected.outstanding)} · available {money((selected.creditLimit ?? 0) - (selected.outstanding ?? 0))}</Label>
          <Label muted>Credit sales are stock-moving sales. The server applies shop FIFO, or fuel tank movement, once.</Label></> : null}
        {customerForm ? <View style={creditStyles.photoPick}>
          {photoPreview ? <Image source={{ uri: photoPreview }} accessibilityLabel="Customer photo" style={creditStyles.photoPreview} resizeMode="cover" />
            : <CustomerMark name={values.name || "Customer"} size={72} />}
          <View style={creditStyles.flex}>
            <Text style={creditStyles.photoTitle}>Customer image</Text>
            <Text style={creditStyles.photoHint}>{photoPreview ? "This photo shows on the customer." : "No image yet. The user icon is used until you add one."}</Text>
            <ErrorNotice message={photoError} />
            <Button title={photoPreview ? "Change image" : "Add image"} variant="secondary" busy={photoBusy} onPress={() => { void choosePhoto(); }} />
            {photoPreview ? <Button title="Remove image" variant="secondary" disabled={photoBusy} onPress={() => { setPhoto(null); setClearPhoto(true); }} /> : null}
          </View>
        </View> : null}
      </>}</Form>;
  }
  async function shareStatement(format: "xlsx" | "pdf") {
    if (!selected) return;
    setSharing(true); setError(null);
    try {
      const rows = books.movements.filter(txn => txn.accountId === selected.id).sort((a, b) => a.at.localeCompare(b.at));
      let balance = 0;
      await shareReport({ title: `${selected.name} — credit statement`, subtitle: `Outstanding ${money(selected.outstanding)}`,
        columns: ["Date", "Kind", "Invoice", "Mode", "Debit", "Credit", "Movement balance", "Status", "Note"],
        rows: rows.map(txn => { const signed = movementSign(txn); balance = round2(balance + signed);
          return [dateLabel(txn.at), txn.kind, txn.docNo || "", txn.mode || "", signed > 0 ? signed : 0, signed < 0 ? -signed : 0, balance, txn.status, txn.note]; }),
      }, format);
    } catch (failure) { setError(messageOf(failure)); }
    finally { setSharing(false); }
  }
  async function remindAccount(account: CreditCustomer) {
    setError(null);
    const text = creditReminderBody(account);
    const digits = normalizeIndianMobile(account.phone ?? "");
    const withCountry = digits.length === 10 ? `91${digits}` : digits;
    try {
      if (withCountry.length >= 10) {
        await Linking.openURL(`https://wa.me/${withCountry}?text=${encodeURIComponent(text)}`);
        return;
      }
      await Share.share({ message: text, title: `${account.name} reminder` });
    } catch (failure) { setError(messageOf(failure)); }
  }
  async function remindCustomer() {
    if (!selected) return;
    await remindAccount(selected);
  }
  async function addVehicle() {
    if (!selected || selected.virtual) return;
    if (!vehicleLive.validateNow()) return;
    const vehicle = draftVehicle.trim().toUpperCase();
    if (selectedVehicles.some(item => item.toLowerCase() === vehicle.toLowerCase())) {
      setError("That vehicle number is already on this customer.");
      return;
    }
    setVehicleBusy(true); setError(null);
    try {
      await write.save(`/api/parties/${selected.id}/vehicles`, { vehicle }, "POST");
      setDraftVehicle("");
      vehicleLive.reset();
      setAddingVehicle(false);
      setDetailTab("vehicles");
      await people.refetch();
    } catch (failure) { setError(messageOf(failure)); }
    finally { setVehicleBusy(false); }
  }
  const selectedMovement = movement && (docs.data ?? []).find(doc => doc.id === movement.id);
  if (movement) return selectedMovement ? <DocDetail doc={selectedMovement} onBack={() => setMovement(null)}>
    {!ledger && !own && writable && selectedMovement.kind === "sale" ? <Button title="Edit invoice number" onPress={() => showForm("invoice", { docNo: movement.docNo ?? "" })} /> : null}
  </DocDetail> : <Screen title="Shift credit movement">
    <DeskCard><InfoRows rows={[
      { label: "Date", value: dateLabel(movement.at) }, { label: "Kind", value: movement.kind },
      { label: "Amount", value: money(movement.amount) }, { label: "Mode", value: movement.mode }, { label: "Note", value: movement.note },
    ]} /></DeskCard>
    <Label muted>This movement is held in the shift credit book, not a separate editable document.</Label>
  </Screen>;
  if (temp) return <Screen title={temp.name} showHeading={false}>
    <ErrorNotice message={error ?? write.error} />
    <View style={creditStyles.hero}>
      <View style={creditStyles.heroTop}>
        <CustomerMark name={temp.name} size={72} />
        <View style={creditStyles.flex}>
          <Text style={creditStyles.heroName}>{temp.name}</Text>
          <Text style={creditStyles.heroMeta}>{temp.phone || "No mobile"}{temp.vehicle ? ` · ${temp.vehicle}` : ""}</Text>
          <View style={creditStyles.stamps}>
            <Stamp label="Temporary credit" tone="warn" />
            {temp.virtual ? <Stamp label="Shift book" tone="ink" /> : null}
          </View>
        </View>
      </View>
      <View style={creditStyles.moneyRow}>
        <View style={[creditStyles.moneyTile, creditStyles.moneyOut]}>
          <Text style={creditStyles.moneyOutLabel}>Outstanding</Text>
          <Text style={creditStyles.moneyOutValue}>{money(temp.outstanding)}</Text>
        </View>
        <View style={[creditStyles.moneyTile, creditStyles.moneyClear]}>
          <Text style={creditStyles.moneyClearLabel}>Mobile</Text>
          <Text style={creditStyles.moneyClearValue}>{temp.phone || "—"}</Text>
        </View>
        <View style={[creditStyles.moneyTile, { backgroundColor: "#ede9fe" }]}>
          <Text style={{ fontSize: 11, fontWeight: "700", color: "#6d28d9" }}>Vehicle</Text>
          <Text style={{ fontSize: 13, fontWeight: "700", color: "#5b21b6" }}>{temp.vehicle || "—"}</Text>
        </View>
      </View>
    </View>
    {!temp.virtual && dealer ? <Button title="Edit temporary customer" onPress={() => showForm("edit_temp", { name: temp.name, phone: temp.phone, vehicle: temp.vehicle })} /> : null}
    {!temp.virtual && dealer && temp.outstanding <= 0 ? <DeleteAction title="Delete temporary customer" description="Delete this temporary customer from the directory."
      busy={write.busy} onDelete={async () => { await write.save(`/api/temp-credit-customers/${temp.id}`, undefined, "DELETE"); setTempId(null); }} /> : null}
    <Label muted>Temporary credit sales and receipts are recorded against shifts; this directory does not create a second collection.</Label>
  </Screen>;
  if (driverDraft && selected) {
    const preview = driverPhoto?.uri ?? (driverClearPhoto ? null : driverDraft.id ? driverPhotoUrls[driverDraft.id] || customerDrivers(selected).find(driver => driver.id === driverDraft.id)?.photoUrl || null : null);
    return <Screen title={driverDraft.id ? "Edit driver" : "Add driver"} action={<Button title="Cancel" variant="secondary" disabled={driverBusy || photoBusy} onPress={() => { setDriverDraft(null); setDriverPhoto(null); setDriverClearPhoto(false); setError(null); }} />}>
      <ErrorNotice message={error ?? write.error} />
      <DeskCard>
        <View style={creditStyles.photoPick}>
          {preview ? <Image source={{ uri: preview }} accessibilityLabel="Driver photo" style={creditStyles.photoPreview} resizeMode="cover" />
            : <CustomerMark name={driverDraft.name || "Driver"} size={72} />}
          <View style={creditStyles.flex}>
            <Text style={creditStyles.photoTitle}>Driver image</Text>
            <Text style={creditStyles.photoHint}>{preview ? "This photo shows on the driver." : "No image yet. The user icon is used until you add one."}</Text>
            <ErrorNotice message={photoError} />
            <Button title={preview ? "Change image" : "Add image"} variant="secondary" busy={photoBusy} onPress={() => { void chooseDriverPhoto(); }} />
            {preview ? <Button title="Remove image" variant="secondary" disabled={photoBusy} onPress={() => { setDriverPhoto(null); setDriverClearPhoto(true); }} /> : null}
          </View>
        </View>
        <Field label="Driver name" value={driverDraft.name} onChangeText={value => { setDriverDraft(current => current ? { ...current, name: value } : current); setError(null); }} />
        <Field label="Mobile" value={driverDraft.phone} keyboardType="phone-pad" onChangeText={value => { setDriverDraft(current => current ? { ...current, phone: value } : current); setError(null); }} />
        <Picker label="Vehicle" value={driverDraft.vehicle} options={[
          { label: "Not linked", value: "" },
          ...selectedVehicles.map(vehicle => ({ label: vehicle, value: vehicle })),
          ...(driverDraft.vehicle && !selectedVehicles.includes(driverDraft.vehicle) ? [{ label: driverDraft.vehicle, value: driverDraft.vehicle }] : []),
        ]} onChange={value => setDriverDraft(current => current ? { ...current, vehicle: value } : current)} />
        <Button title={driverDraft.id ? "Save driver" : "Add driver"} busy={driverBusy || write.busy || photoBusy} onPress={() => { void saveDriver(); }} />
      </DeskCard>
    </Screen>;
  }
  if (selected && vehicleFocus) {
    const activity = vehicleActivity(vehicleFocus);
    return <Screen title={vehicleFocus} subtitle={`${selected.name} · vehicle activity`}
      refreshing={queries.some(query => query.isFetching)} onRefresh={() => queries.forEach(query => { void query.refetch(); })}>
      <ResourceStatus queries={queries} />
      <ErrorNotice message={error ?? write.error} />
      {ready(queries) ? <>
        <DeskCard>
          <View style={creditStyles.activityHero}>
            <VehicleMark size={56} />
            <View style={creditStyles.flex}>
              <Text style={creditStyles.heroName}>{vehicleFocus}</Text>
              <Text style={creditStyles.heroMeta}>{activity.length} activit{activity.length === 1 ? "y" : "ies"} · {money(sum(activity, txn => txn.amount))}</Text>
            </View>
          </View>
        </DeskCard>
        <Label muted>Activity</Label>
        {!activity.length ? <Empty text="No activity recorded for this vehicle." />
          : activity.map(txn => <MovementCard key={txn.id} txn={txn} onPress={() => setMovement(txn)} />)}
      </> : null}
    </Screen>;
  }
  if (selected && driverFocus) {
    const driver = customerDrivers(books.accounts.find(account => account.id === selected.id) ?? selected).find(item => item.id === driverFocus);
    const activity = driver ? driverActivity(driver) : [];
    return <Screen title={driver?.name || "Driver"} subtitle={`${selected.name} · driver activity`}
      refreshing={queries.some(query => query.isFetching)} onRefresh={() => queries.forEach(query => { void query.refetch(); })}
      action={driver && canManageFleet ? <Button title="Edit" variant="secondary" onPress={() => {
        setDriverDraft({ id: driver.id, name: driver.name, phone: driver.phone, vehicle: driver.vehicle });
        setDriverPhoto(null);
        setDriverClearPhoto(false);
        setPhotoError(null);
        setError(null);
      }} /> : undefined}>
      <ResourceStatus queries={queries} />
      <ErrorNotice message={error ?? write.error} />
      {ready(queries) && driver ? <>
        <DeskCard>
          <View style={creditStyles.activityHero}>
            <CustomerMark uri={driverPhotoUrls[driver.id] || driver.photoUrl} name={driver.name} size={56} />
            <View style={creditStyles.flex}>
              <Text style={creditStyles.heroName}>{driver.name}</Text>
              <Text style={creditStyles.heroMeta}>{driver.phone || "No mobile"}{driver.vehicle ? ` · ${driver.vehicle}` : ""}</Text>
              <Text style={creditStyles.heroMeta}>{activity.length} activit{activity.length === 1 ? "y" : "ies"} · {money(sum(activity, txn => txn.amount))}</Text>
            </View>
          </View>
        </DeskCard>
        <Label muted>Activity</Label>
        {!activity.length ? <Empty text="No activity recorded for this driver." />
          : activity.map(txn => <MovementCard key={txn.id} txn={txn} onPress={() => setMovement(txn)} />)}
      </> : null}
    </Screen>;
  }
  if (selected && detailTab === "ledger") {
    const movements = books.movements.filter(txn => txn.accountId === selected.id).sort((a, b) => b.at.localeCompare(a.at));
    return <Screen title="Full ledger" subtitle={selected.name}
      refreshing={queries.some(query => query.isFetching)} onRefresh={() => queries.forEach(query => { void query.refetch(); })}>
      <ResourceStatus queries={queries} />
      <ErrorNotice message={error ?? write.error} />
      {ready(queries) ? <>
        <Label muted>{movements.length} movements</Label>
        {!movements.length ? <Empty text="No movements in this ledger." />
          : movements.map(txn => <MovementCard key={txn.id} txn={txn} onPress={() => setMovement(txn)} />)}
      </> : null}
    </Screen>;
  }
  if (selected) {
    const movements = books.movements.filter(txn => txn.accountId === selected.id).sort((a, b) => b.at.localeCompare(a.at));
    const limit = selected.creditLimit ?? 0;
    const outstanding = selected.outstanding ?? 0;
    const available = round2(limit - outstanding);
    const usedPct = limit > 0 ? Math.min(100, Math.round((outstanding / limit) * 100)) : 0;
    const health = creditHealthOf(outstanding, limit);
    const sales = movements.filter(txn => txn.kind === "lift" || txn.kind === "debit_note");
    const collections = movements.filter(txn => txn.kind === "payment" || txn.kind === "credit_note");
    const shown = detailTab === "sales" ? sales : detailTab === "collections" ? collections : detailTab === "overview" ? movements.slice(0, 3) : movements;
    const liveSelected = books.accounts.find(account => account.id === selected.id) ?? selected;
    const photoUrl = customerPhoto(liveSelected);
    const detailActions = [
      ...(!own && !ledger && writable && !selected.virtual && can("payment_entry") ? [{ label: "Collect payment", icon: "cash" as const, onPress: () => showForm("payment", { partyId: selected.id }) }] : []),
      ...(!own && !ledger && writable && !selected.virtual && can("credit_sale") ? [{ label: "Credit sale", icon: "fuel" as const, onPress: () => showForm("sale", {
        partyId: selected.id, qty: "", rate: "", product: "", docNo: "", vehicle: selectedVehicles[0] ?? selected.vehicle ?? "", dueDate: "",
      }) }] : []),
      ...(!own && !ledger && writable && !selected.virtual ? [{ label: "Remind", icon: "notifications-outline" as const, onPress: () => { void remindCustomer(); } }] : []),
      { label: sharing ? "Preparing statement…" : "Statement PDF", icon: "document-text-outline" as const, onPress: () => { if (!sharing) void shareStatement("pdf"); } },
      { label: "Statement Excel", icon: "file-spreadsheet" as const, onPress: () => { if (!sharing) void shareStatement("xlsx"); } },
      ...(!own && !ledger && writable && !selected.virtual ? [{ label: "Add vehicle", icon: "truck" as const, onPress: () => { setDetailTab("vehicles"); setAddingVehicle(true); setError(null); } }] : []),
      ...(!own && !ledger && writable && !selected.virtual ? [{ label: "Add driver", icon: "person-outline" as const, onPress: () => { setDetailTab("drivers"); setDriverDraft({ name: "", phone: "", vehicle: selectedVehicles[0] ?? "" }); setDriverPhoto(null); setDriverClearPhoto(false); setPhotoError(null); setError(null); } }] : []),
      ...(!own && !ledger && dealer && !selected.virtual ? [{ label: "Edit customer", icon: "person-outline" as const, onPress: () => editCustomer(selected) }] : []),
    ];
    const profileRows: { icon: IconName; label: string; value?: string | null }[] = [
      { icon: "call-outline", label: "Mobile", value: liveSelected.phone },
      { icon: "call-outline", label: "Alternate mobile", value: liveSelected.altPhone },
      { icon: "mail-outline", label: "Email", value: liveSelected.email },
      { icon: "map-pin", label: "Address", value: liveSelected.address },
      { icon: "document-text-outline", label: "GSTIN", value: liveSelected.gstin },
      { icon: "calendar-outline", label: "Credit period", value: liveSelected.creditPeriodDays ? `${liveSelected.creditPeriodDays} days` : null },
      { icon: "shield-checkmark-outline", label: "Status", value: liveSelected.creditStatus },
      { icon: "clipboard-list", label: "Notes", value: liveSelected.designation },
    ];
    return <Screen title={own ? "My account" : selected.name} showHeading={false}
      refreshing={queries.some(query => query.isFetching)} onRefresh={() => queries.forEach(query => { void query.refetch(); })}
    >
      <ResourceStatus queries={queries} /><ErrorNotice message={error ?? write.error} />
      {ready(queries) ? <>
        <View style={creditStyles.hero}>
          <View style={creditStyles.heroTop}>
            <View style={creditStyles.photoWrap}>
              <CustomerMark uri={photoUrl} name={liveSelected.name} size={72} />
              {!own && !ledger && dealer && !selected.virtual ? <Pressable
                accessibilityRole="button"
                accessibilityLabel={photoUrl ? "Change customer image" : "Add customer image"}
                disabled={photoBusy}
                onPress={() => {
                  if (photoBusy) return;
                  if (photoUrl) setPhotoMenu(open => !open);
                  else void changeSelectedPhoto();
                }}
                style={({ pressed }) => [creditStyles.photoEdit, pressed && creditStyles.pressed, photoBusy && creditStyles.pressed]}
              >
                <Icon name="pencil" size={13} color="#ffffff" />
              </Pressable> : null}
              {photoMenu && photoUrl ? <View style={creditStyles.photoMenu}>
                <Pressable accessibilityRole="button" onPress={() => { setPhotoMenu(false); void changeSelectedPhoto(); }}
                  style={({ pressed }) => [creditStyles.photoMenuItem, pressed && creditStyles.pressed]}>
                  <Text style={creditStyles.photoMenuLabel}>Change image</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => { setPhotoMenu(false); void changeSelectedPhoto(true); }}
                  style={({ pressed }) => [creditStyles.photoMenuItem, creditStyles.photoMenuSplit, pressed && creditStyles.pressed]}>
                  <Text style={creditStyles.photoMenuLabel}>Remove image</Text>
                </Pressable>
              </View> : null}
            </View>
            <View style={creditStyles.flex}>
              <Text style={creditStyles.heroName}>{liveSelected.name}</Text>
              <Text style={creditStyles.heroMeta}>{liveSelected.phone || "No mobile"} · {liveSelected.customerType || "Credit customer"}</Text>
              <View style={creditStyles.stamps}>
                <Stamp label={creditHealthLabel(health)} tone={creditHealthTone(health)} />
                <Stamp label={liveSelected.customerType || "Credit customer"} tone="ink" />
                {selected.virtual ? <Stamp label="Shift book" tone="ink" /> : null}
              </View>
            </View>
            <CreditActions actions={detailActions} />
          </View>
          <View style={creditStyles.moneyRow}>
            <View style={[creditStyles.moneyTile, creditStyles.moneyOut]}>
              <Text style={creditStyles.moneyOutLabel}>Outstanding</Text>
              <Text style={creditStyles.moneyOutValue}>{money(outstanding)}</Text>
            </View>
            <View style={[creditStyles.moneyTile, creditStyles.moneyAvail]}>
              <Text style={creditStyles.moneyAvailLabel}>Available</Text>
              <Text style={creditStyles.moneyAvailValue}>{money(available)}</Text>
            </View>
            <View style={[creditStyles.moneyTile, (selected.overdue ?? 0) > 0 ? creditStyles.moneyDue : creditStyles.moneyClear]}>
              <Text style={(selected.overdue ?? 0) > 0 ? creditStyles.moneyDueLabel : creditStyles.moneyClearLabel}>Overdue</Text>
              <Text style={(selected.overdue ?? 0) > 0 ? creditStyles.moneyDueValue : creditStyles.moneyClearValue}>{money(selected.overdue)}</Text>
            </View>
          </View>
          <View style={creditStyles.moneyRow}>
            <View style={[creditStyles.moneyTile, creditStyles.moneyClear]}>
              <Text style={creditStyles.moneyClearLabel}>Credit limit</Text>
              <Text style={creditStyles.moneyClearValue}>{money(limit)}</Text>
            </View>
            <View style={[creditStyles.moneyTile, { backgroundColor: "#dbeafe" }]}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: "#1d4ed8" }}>Credit sales</Text>
              <Text style={{ fontSize: 13, fontWeight: "700", color: "#1e3a8a" }}>{money(sum(sales, txn => txn.amount))}</Text>
            </View>
            <View style={[creditStyles.moneyTile, { backgroundColor: "#ede9fe" }]}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: "#6d28d9" }}>Collections</Text>
              <Text style={{ fontSize: 13, fontWeight: "700", color: "#5b21b6" }}>{money(sum(collections, txn => txn.amount))}</Text>
            </View>
          </View>
          <View style={creditStyles.limitRow}>
            <Text style={creditStyles.caption}>{limit > 0 ? `${usedPct}% of ${money(limit)} limit` : "No limit set"}</Text>
            <Text style={creditStyles.caption}>{selected.creditPeriodDays ? `${selected.creditPeriodDays} day period` : "Period not set"}</Text>
          </View>
          <View style={creditStyles.track}>
            <View style={[creditStyles.fill, { width: `${usedPct}%` }, health === "critical" ? creditStyles.fillBad : health === "watch" ? creditStyles.fillWatch : null]} />
          </View>
        </View>
        <CreditSectionTabs value={detailTab === "ledger" ? "overview" : detailTab} onChange={value => { setDetailTab(value); setAddingVehicle(false); setDraftVehicle(""); setVehicleQuery(""); setDriverQuery(""); setError(null); vehicleLive.reset(); }} options={[
          { value: "overview", label: "Overview" }, { value: "vehicles", label: "Vehicles" }, { value: "drivers", label: "Drivers" }, { value: "sales", label: "Sales" }, { value: "collections", label: "Collections" },
        ]} />
        {detailTab === "overview" ? <DeskCard title="About" hint="Customer profile">
          <View style={creditStyles.aboutSheet}>
            {Array.from({ length: Math.ceil(profileRows.length / 2) }, (_, index) => {
              const left = profileRows[index * 2];
              const right = profileRows[index * 2 + 1];
              return <View key={left.label} style={[creditStyles.aboutLine, index > 0 && creditStyles.aboutSplit]}>
                <View style={creditStyles.aboutCol}>
                  <View style={creditStyles.aboutHead}>
                    <Icon name={left.icon} size={13} color={colors.muted} />
                    <Text style={creditStyles.aboutLabel}>{left.label}</Text>
                  </View>
                  <Text style={creditStyles.aboutValue}>{left.value?.trim() ? left.value : "—"}</Text>
                </View>
                <View style={creditStyles.aboutRule} />
                <View style={creditStyles.aboutCol}>
                  {right ? <>
                    <View style={creditStyles.aboutHead}>
                      <Icon name={right.icon} size={13} color={colors.muted} />
                      <Text style={creditStyles.aboutLabel}>{right.label}</Text>
                    </View>
                    <Text style={creditStyles.aboutValue}>{right.value?.trim() ? right.value : "—"}</Text>
                  </> : null}
                </View>
              </View>;
            })}
          </View>
          <Label muted>Outstanding includes unposted shift credit allocations.</Label>
        </DeskCard> : null}
        {detailTab === "vehicles" ? <>
          <View style={creditStyles.searchRow}>
            <View style={creditStyles.flex}>
              <DeskSearch value={vehicleQuery} onChangeText={setVehicleQuery} placeholder="Search vehicle number" />
            </View>
            {canManageFleet ? <Button title="Add" onPress={() => { setAddingVehicle(true); setError(null); }} /> : null}
          </View>
          {addingVehicle ? <DeskCard title="Add vehicle">
            <View style={creditStyles.vehicleFormMark}><VehicleMark size={56} /></View>
            <Field label="Vehicle number" value={draftVehicle} autoCapitalize="characters"
              error={vehicleLive.error} onBlur={vehicleLive.onBlur}
              onChangeText={value => { setDraftVehicle(value.toUpperCase()); setError(null); }} />
            <Button title="Save vehicle" busy={vehicleBusy || write.busy} onPress={() => { void addVehicle(); }} />
            <Button title="Cancel" variant="secondary" disabled={vehicleBusy} onPress={() => { setAddingVehicle(false); setDraftVehicle(""); vehicleLive.reset(); setError(null); }} />
          </DeskCard> : null}
          {selectedVehicles.filter(vehicle => vehicle.toLowerCase().includes(vehicleQuery.trim().toLowerCase())).map(vehicle =>
            <VehicleCard key={vehicle} vehicle={vehicle} detail={vehicleDetail(vehicle)} onPress={() => setVehicleFocus(vehicle)} />)}
          {!selectedVehicles.length ? <Empty text="No vehicles on this customer yet." />
            : !selectedVehicles.some(vehicle => vehicle.toLowerCase().includes(vehicleQuery.trim().toLowerCase())) ? <Empty text="No vehicle numbers match." /> : null}
        </> : null}
        {detailTab === "drivers" ? <>
          <View style={creditStyles.searchRow}>
            <View style={creditStyles.flex}>
              <DeskSearch value={driverQuery} onChangeText={setDriverQuery} placeholder="Search by name or mobile" />
            </View>
            {canManageFleet ? <Button title="Add" onPress={() => { setDriverDraft({ name: "", phone: "", vehicle: "" }); setDriverPhoto(null); setDriverClearPhoto(false); setPhotoError(null); setError(null); }} /> : null}
          </View>
          {selectedDrivers.filter(driver => `${driver.name} ${driver.phone} ${driver.vehicle}`.toLowerCase().includes(driverQuery.trim().toLowerCase())).map(driver =>
            <DriverCard key={driver.id} driver={driver} photoUrl={driverPhotoUrls[driver.id]} onPress={() => setDriverFocus(driver.id)} />)}
          {!selectedDrivers.length ? <Empty text="No drivers on this customer yet." />
            : !selectedDrivers.some(driver => `${driver.name} ${driver.phone} ${driver.vehicle}`.toLowerCase().includes(driverQuery.trim().toLowerCase())) ? <Empty text="No drivers match." /> : null}
        </> : null}
        {detailTab === "overview" || detailTab === "sales" || detailTab === "collections" ? <>
          {detailTab === "overview" ? <View style={creditStyles.activityHead}>
            <Label muted>Recent activity</Label>
            {movements.length > 3 ? <Pressable accessibilityRole="link" accessibilityLabel="View all recent activity" onPress={() => setDetailTab("ledger")} hitSlop={8}>
              <Text style={creditStyles.activityLink}>View all</Text>
            </Pressable> : null}
          </View> : null}
          {detailTab === "sales" ? <Label muted>{sales.length} credit sales</Label> : null}
          {detailTab === "collections" ? <Label muted>{collections.length} collections</Label> : null}
          {!shown.length ? <Empty text="No movements in this view." />
            : shown.map(txn => <MovementCard key={txn.id} txn={txn} onPress={() => setMovement(txn)} />)}
        </> : null}
        {!own && !ledger && owner && !selected.virtual && outstanding <= 0 ? <DeleteAction title="Deactivate customer"
          description="Remove this customer from the active credit directory while preserving their historical documents." busy={write.busy}
          onDelete={async reason => { await write.save(`/api/parties/${selected.id}`, { active: false, detail: reason }, "PATCH"); setSelectedId(null); }} /> : null}
      </> : null}
    </Screen>;
  }
  if (own) return <Screen title="My account" subtitle="Read-only customer statement"
    refreshing={queries.some(query => query.isFetching)} onRefresh={() => queries.forEach(query => { void query.refetch(); })}>
    <ResourceStatus queries={queries} />
    {ready(queries) ? <ErrorNotice message="Your customer account could not be found. Contact the outlet desk." /> : null}
  </Screen>;
  const accountRows = books.accounts.filter(account => {
    const health = creditHealthOf(account.outstanding ?? 0, account.creditLimit ?? 0);
    if (!`${account.name} ${account.phone} ${account.gstin ?? ""}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (healthFilter !== "all" && creditHealthLabel(health).toLowerCase() !== healthFilter) return false;
    if (dueFilter === "outstanding" && (account.outstanding ?? 0) <= 0) return false;
    if (dueFilter === "overdue" && (account.overdue ?? 0) <= 0) return false;
    if (dueFilter === "clear" && (account.outstanding ?? 0) > 0) return false;
    if (tab === "outstanding" && (account.outstanding ?? 0) <= 0) return false;
    return true;
  });
  const tempRows = books.temps.filter(person => {
    if (healthFilter !== "all") return false;
    if (!`${person.name} ${person.phone} ${person.vehicle}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (dueFilter === "outstanding" && person.outstanding <= 0) return false;
    if (dueFilter === "overdue") return false;
    if (dueFilter === "clear" && person.outstanding > 0) return false;
    return true;
  });
  const directory = [
    ...accountRows.map(account => ({ key: `credit:${account.id}`, outstanding: account.outstanding ?? 0, name: account.name, account, person: null as TempCustomer | null })),
    ...(!ledger && (tab === "customers" || tab === "outstanding") ? tempRows.map(person => ({ key: `temp:${person.id}`, outstanding: person.outstanding, name: person.name, account: null as typeof accountRows[number] | null, person })) : []),
  ].sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name));
  const movementRows = books.movements.filter(txn => {
    if ((tab === "sales" || tab === "movements") && tab === "sales" && txn.kind !== "lift" && txn.kind !== "debit_note") return false;
    if (tab === "collections" && txn.kind !== "payment" && txn.kind !== "credit_note") return false;
    if (tab === "movements") return `${txn.note} ${books.accounts.find(account => account.id === txn.accountId)?.name}`.toLowerCase().includes(search.toLowerCase());
    return `${txn.note} ${books.accounts.find(account => account.id === txn.accountId)?.name}`.toLowerCase().includes(search.toLowerCase());
  }).sort((a, b) => b.at.localeCompare(a.at));
  const salesRows = books.movements.filter(txn => txn.kind === "lift" || txn.kind === "debit_note");
  const collectionRows = books.movements.filter(txn => txn.kind === "payment" || txn.kind === "credit_note");
  const day = today();
  const monthStart = `${day.slice(0, 7)}-01`;
  const outstandingTotal = sum(books.accounts, account => account.outstanding ?? 0) + sum(books.temps, person => person.outstanding);
  const overdueTotal = sum(books.accounts, account => account.overdue ?? 0);
  const listTab = tab === "sales" || tab === "collections" || tab === "movements" ? tab : "customers";
  const remindRows = books.accounts.filter(account => !account.virtual && `${account.name} ${account.phone ?? ""}`.toLowerCase().includes(remindSearch.trim().toLowerCase()))
    .sort((a, b) => (b.outstanding ?? 0) - (a.outstanding ?? 0) || a.name.localeCompare(b.name));
  function closeRemind() {
    setRemindOpen(false);
    setRemindSearch("");
  }
  return <Screen title={ledger ? "Customer ledgers" : "Credit customers"}
    refreshing={queries.some(query => query.isFetching)}
    onRefresh={() => queries.forEach(query => { void query.refetch(); })}>
    <ResourceStatus queries={queries} />
    {ready(queries) ? <>
      {!ledger ? <CreditSectionTabs value={listTab === "movements" ? "customers" : listTab} onChange={value => { setTab(value); setSearch(""); }} options={[
        { value: "customers", label: "Customers" }, { value: "sales", label: "Sales" }, { value: "collections", label: "Collections" },
      ]} /> : <CreditSectionTabs value={tab === "movements" ? "movements" : "customers"} onChange={setTab} options={[
        { value: "customers", label: "Customers" }, { value: "movements", label: "Movements" },
      ]} />}
      {listTab === "customers" || tab === "outstanding" || (ledger && tab !== "movements") ? <KpiGrid>
        <KpiCard featured label="Total customers" value={String(books.accounts.length + (ledger ? 0 : books.temps.length))} icon="users" hint="Credit and temporary" />
        <KpiCard label="Outstanding" value={money(outstandingTotal)} icon="book-open" wash="credit" />
        <KpiCard label="Overdue" value={money(overdueTotal)} icon="warning-outline" wash="alert" trend={{ tone: overdueTotal > 0 ? "warn" : "ok", label: overdueTotal > 0 ? "Due" : "Clear" }} />
        <KpiCard label="Credit sales" value={money(sum(salesRows, txn => txn.amount))} icon="fuel" wash="fuel" />
        <KpiCard label="Credit collection" value={money(sum(collectionRows, txn => txn.amount))} icon="cash" wash="cash" />
      </KpiGrid> : null}
      {listTab === "customers" && !ledger && writable ? <QuickActions items={[
        ...(can("credit_sale") ? [{ label: "Add sale", icon: "fuel" as const, onPress: () => showForm("sale", { partyId: "", qty: "", rate: "", product: "", docNo: "", vehicle: "", dueDate: "" }) }] : []),
        ...(can("payment_entry") ? [{ label: "Collect", icon: "cash" as const, onPress: () => showForm("payment", { partyId: "", amount: "", mode: "cash", reference: "" }) }] : []),
        { label: "Remind", icon: "notifications-outline" as const, onPress: () => { setError(null); setRemindSearch(""); setRemindOpen(true); } },
      ]} /> : null}
      {listTab === "sales" ? <KpiGrid>
        <KpiCard featured label="Credit sales" value={money(sum(salesRows, txn => txn.amount))} icon="fuel" wash="fuel" />
        <KpiCard label="Sales" value={String(salesRows.length)} icon="book-open" wash="credit" />
        <KpiCard label="Outstanding" value={money(outstandingTotal)} icon="warning-outline" wash="alert" />
      </KpiGrid> : null}
      {listTab === "collections" ? <KpiGrid>
        <KpiCard featured label="Today's collection" value={money(sum(collectionRows.filter(txn => String(txn.at).slice(0, 10) === day), txn => txn.amount))} icon="cash" wash="cash" />
        <KpiCard label="This month" value={money(sum(collectionRows.filter(txn => {
          const at = String(txn.at).slice(0, 10);
          return at >= monthStart && at <= day;
        }), txn => txn.amount))} icon="wallet" wash="upi" />
        <KpiCard label="Pending collection" value={money(outstandingTotal)} icon="book-open" wash="credit" />
        <KpiCard label="Overdue collection" value={money(overdueTotal)} icon="warning-outline" wash="alert" trend={{ tone: overdueTotal > 0 ? "warn" : "ok", label: overdueTotal > 0 ? "Due" : "Clear" }} />
      </KpiGrid> : null}
      <View style={creditStyles.searchRow}>
        <View style={creditStyles.flex}>
          <DeskSearch value={search} onChangeText={setSearch} placeholder="Search customer, mobile or note" />
        </View>
        {listTab === "customers" && dealer ? <CreditAddMenu label="Add"
          onCredit={() => showForm("new_customer", { name: "", phone: "", altPhone: "", email: "", address: "", designation: "", customerType: "Retail", gstin: "", vehicle: "", creditLimit: "100000", creditPeriodDays: "15", openingOutstanding: "0", openingDate: today() })}
          onTemp={() => showForm("new_temp", { name: "", phone: "", vehicle: "" })}
        /> : null}
        {listTab === "sales" && writable && can("credit_sale") ? <Button title="Add" onPress={() => showForm("sale", { partyId: "", qty: "", rate: "", product: "", docNo: "", vehicle: "", dueDate: "" })} /> : null}
        {listTab === "collections" && writable && can("payment_entry") ? <Button title="Add" onPress={() => showForm("payment", { partyId: "", amount: "", mode: "cash", reference: "" })} /> : null}
      </View>
      {listTab === "customers" || tab === "outstanding" || (ledger && tab !== "movements") ? <>
        <FilterChips label="Health" value={healthFilter} onChange={setHealthFilter} options={[
          { value: "all", label: "All health" }, { value: "healthy", label: "Healthy" }, { value: "watch", label: "Watch" }, { value: "critical", label: "Critical" },
        ]} />
        <FilterChips label="Outstanding" value={dueFilter} onChange={setDueFilter} options={[
          { value: "all", label: "All" }, { value: "outstanding", label: "Has outstanding" }, { value: "overdue", label: "Overdue" }, { value: "clear", label: "Clear" },
        ]} />
        {directory.map(row => row.account
          ? <CreditCustomerCard key={row.key} account={row.account} onPress={() => { setSelectedId(row.account!.id); setDetailTab("overview"); }} />
          : row.person ? <TempCustomerCard key={row.key} person={row.person} onPress={() => setTempId(row.person!.id)} /> : null)}
        {!directory.length ? <Empty text="No credit customers match these filters." /> : null}
      </> : <>
        {movementRows.map(txn => <MovementCard key={txn.id} txn={txn} name={books.accounts.find(account => account.id === txn.accountId)?.name}
          onPress={() => { setSelectedId(txn.accountId); setMovement(txn); }} />)}
        {!movementRows.length ? <Empty text="No movements in this view." /> : null}
      </>}
    </> : null}
    <SheetModal visible={remindOpen} onClose={closeRemind} closeLabel="Close reminder customers">
      <View style={creditStyles.remindSheet}>
        <Text style={creditStyles.customerSheetTitle}>Remind customer</Text>
        <ErrorNotice message={error} />
        <Field label="Search customer" value={remindSearch} onChangeText={setRemindSearch} />
        <ScrollView keyboardShouldPersistTaps="handled">
          {remindRows.map(account => <Pressable key={account.id} accessibilityRole="button" accessibilityLabel={`Remind ${account.name}`}
            onPress={() => { closeRemind(); void remindAccount(account); }}
            style={({ pressed }) => [creditStyles.customerOption, pressed && creditStyles.pressed]}>
            <CustomerMark uri={customerPhoto(account)} name={account.name} size={40} />
            <View style={creditStyles.flex}>
              <Text style={creditStyles.customerName}>{account.name}</Text>
              <Text style={creditStyles.customerMeta}>{`${account.phone || "No mobile"} · ${money(account.outstanding ?? 0)} outstanding`}</Text>
            </View>
          </Pressable>)}
          {!remindRows.length ? <Label muted>No customers match.</Label> : null}
        </ScrollView>
      </View>
    </SheetModal>
  </Screen>;
}
function MovementCard({ txn, name, onPress }: { txn: Movement; name?: string; onPress: () => void }) {
  const signed = movementSign(txn);
  const collection = signed < 0;
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [creditStyles.moveCard, pressed && creditStyles.pressed]}>
    <View style={[creditStyles.moveMark, collection ? creditStyles.moveIn : creditStyles.moveOut]}>
      <Text style={[creditStyles.moveMarkText, collection ? creditStyles.moveInText : creditStyles.moveOutText]}>{collection ? "In" : "Sale"}</Text>
    </View>
    <View style={creditStyles.flex}>
      <Text style={creditStyles.name} numberOfLines={1}>{txn.docNo || txn.kind.replace(/_/g, " ")}</Text>
      <Text style={creditStyles.meta}>{`${name ? `${name} · ` : ""}${dateLabel(txn.at)} · ${txn.mode || "—"}`}</Text>
      {txn.note ? <Text style={creditStyles.meta} numberOfLines={1}>{txn.note}</Text> : null}
    </View>
    <View style={creditStyles.side}>
      <Text style={[creditStyles.amount, collection ? creditStyles.amountIn : creditStyles.amountDue]}>{`${signed < 0 ? "−" : signed > 0 ? "+" : ""}${money(txn.amount)}`}</Text>
      <Stamp label={txn.status} tone={txn.status === "cancelled" ? "bad" : collection ? "ok" : "ink"} />
    </View>
  </Pressable>;
}

const creditStyles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  photoPick: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.primaryLight, borderRadius: 14, padding: 12 },
  photoPreview: { width: 72, height: 72, borderRadius: 18, backgroundColor: colors.subtle },
  photoTitle: { fontSize: 14, fontWeight: "700", color: colors.ink },
  photoHint: { fontSize: 12, color: colors.muted },
  hero: { ...surface, padding: 16, gap: 12, backgroundColor: "#fff7f6" },
  moneyRow: { flexDirection: "row", gap: 8 },
  moneyTile: { flex: 1, borderRadius: 12, padding: 10, gap: 2 },
  moneyOut: { backgroundColor: "#fde68a" },
  moneyOutLabel: { fontSize: 11, fontWeight: "700", color: "#92400e" },
  moneyOutValue: { fontSize: 13, fontWeight: "700", color: "#78350f" },
  moneyAvail: { backgroundColor: "#d1fae5" },
  moneyAvailLabel: { fontSize: 11, fontWeight: "700", color: "#047857" },
  moneyAvailValue: { fontSize: 13, fontWeight: "700", color: "#065f46" },
  moneyDue: { backgroundColor: "#fecdd3" },
  moneyDueLabel: { fontSize: 11, fontWeight: "700", color: "#9f1239" },
  moneyDueValue: { fontSize: 13, fontWeight: "700", color: "#9f1239" },
  moneyClear: { backgroundColor: "#e0f2fe" },
  moneyClearLabel: { fontSize: 11, fontWeight: "700", color: "#075985" },
  moneyClearValue: { fontSize: 13, fontWeight: "700", color: "#0c4a6e" },
  limitRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  searchRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  customerField: { gap: 7 },
  customerLabel: { fontSize: 14, fontWeight: "500", color: colors.ink },
  customerSelect: { borderWidth: 1, borderColor: colors.border, borderRadius: 6, minHeight: 44, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.surface },
  customerValue: { flex: 1, fontSize: 16, color: colors.ink },
  customerPlaceholder: { color: colors.muted },
  customerSheet: { gap: 12 },
  remindSheet: { backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 18, paddingBottom: 28, gap: 12, maxHeight: "82%" },
  customerSheetTitle: { fontSize: 18, fontWeight: "600", color: colors.ink },
  customerOption: { minHeight: 52, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderColor: colors.border },
  customerName: { fontSize: 16, color: colors.ink },
  customerNameActive: { color: colors.primary, fontWeight: "700" },
  customerMeta: { fontSize: 13, color: colors.muted, marginTop: 2 },
  activityHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  activityLink: { fontSize: 13, fontWeight: "600", color: colors.primary },
  aboutSheet: { gap: 0 },
  aboutLine: { flexDirection: "row", alignItems: "stretch", paddingVertical: 10 },
  aboutSplit: { borderTopWidth: 1, borderTopColor: colors.border },
  aboutCol: { flex: 1, minWidth: 0, gap: 4, paddingHorizontal: 2 },
  aboutRule: { width: 1, backgroundColor: colors.border, marginHorizontal: 10 },
  aboutHead: { flexDirection: "row", alignItems: "center", gap: 5 },
  aboutLabel: { fontSize: 11, fontWeight: "600", color: colors.muted, letterSpacing: 0.3, textTransform: "uppercase" },
  aboutValue: { fontSize: 14, fontWeight: "600", color: colors.ink },
  vehicleWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  vehicleChip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.subtle, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  vehicleText: { fontSize: 13, fontWeight: "600", color: colors.ink },
  vehicleFormMark: { alignItems: "center" },
  activityHero: { flexDirection: "row", alignItems: "center", gap: 12 },
  heroTop: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  heroName: { fontSize: 20, fontWeight: "700", color: colors.ink },
  heroMeta: { fontSize: 13, color: colors.muted, marginTop: 2 },
  stamps: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  heroMoney: { gap: 2 },
  caption: { fontSize: 12, fontWeight: "600", color: colors.muted },
  heroAmount: { fontSize: 22, fontWeight: "700", color: colors.ink },
  track: { height: 8, borderRadius: 999, backgroundColor: colors.subtle, overflow: "hidden" },
  fill: { height: 8, borderRadius: 999, backgroundColor: colors.success },
  fillWatch: { backgroundColor: colors.orange },
  fillBad: { backgroundColor: colors.primary },
  photoWrap: { width: 72, height: 72 },
  photoEdit: {
    position: "absolute", right: -3, bottom: -3, width: 26, height: 26, borderRadius: 13,
    backgroundColor: colors.secondary, alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: "#fff7f6",
  },
  photoMenu: {
    position: "absolute", top: 78, left: 0, zIndex: 5, width: 148, backgroundColor: colors.surface,
    borderRadius: 12, paddingVertical: 4, borderWidth: 1, borderColor: colors.border,
    shadowColor: "#333333", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.14, shadowRadius: 18, elevation: 8,
  },
  photoMenuItem: { minHeight: 40, paddingHorizontal: 12, justifyContent: "center" },
  photoMenuSplit: { borderTopWidth: 1, borderTopColor: colors.border },
  photoMenuLabel: { fontSize: 13, fontWeight: "600", color: colors.ink },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { ...surface, width: "48%", flexGrow: 1, padding: 14, gap: 4 },
  metricValue: { fontSize: 14, fontWeight: "600", color: colors.ink },
  moveCard: { ...surface, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  moveMark: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  moveIn: { backgroundColor: "#d1fae5" },
  moveOut: { backgroundColor: "#ffedd5" },
  moveMarkText: { fontSize: 11, fontWeight: "700" },
  moveInText: { color: "#047857" },
  moveOutText: { color: "#c2410c" },
  name: { fontSize: 15, fontWeight: "600", color: colors.ink },
  meta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  side: { alignItems: "flex-end", gap: 4 },
  amount: { fontSize: 14, fontWeight: "700", color: colors.ink },
  amountDue: { color: colors.primary },
  amountIn: { color: "#047857" },
});
