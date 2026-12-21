import React, { useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";
import { usePreventRemove, useNavigation } from "expo-router/react-navigation";
import { messageOf, scoped } from "../../core/api";
import { useLiveErrors } from "../../core/live-validation";
import { useResource } from "../../core/query";
import { useSession } from "../../core/session";
import type { Document, Party } from "../../core/types";
import { dateLabel, money, today } from "../../core/format";
import { Button, DateField, DeskCard, DeskRow, Empty, ErrorNotice, Field, InfoRows, Label, Loading, Picker, Row, Screen, Section, VehicleNumberSelect } from "../../ui";
import { registerNestedBack, useNestedBackId } from "../../ui/nested-back";
import { confirmDiscard } from "../../ui/confirm";
import { AttachmentLink, AttachmentPicker, uploadFinanceFile } from "./attachments";

export interface FinanceDoc extends Document {
  createdAt?: string; createdBy?: string; dueDate?: string | null;
  frequency?: string | null; nextDue?: string | null; flag?: string | null;
  attachment?: string | null; reimbursable?: boolean;
  lines: (Document["lines"][number] & { qtyReceived?: number | null })[];
}
export interface Customer extends Party {
  altPhone?: string; email?: string | null; gstin?: string; customerType?: string; creditPeriodDays?: number;
  creditStatus?: string; overdueDays?: number; vehicles?: string[]; photoUrl?: string | null;
}
export interface Vendor { id: string; name: string; phone: string; serviceType: string; address: string }
export interface Bank { id: string; bankName: string; accountNumber: string; accountType: string; ifsc: string; holderName: string }
export interface Capital { id: string; kind: string; party: string; docDate: string; amount: number; mode: string; note: string; status: string }
export type Draft = Record<string, string>;
export type Option = { label: string; value: string };
export type FormField = {
  key: string; label: string; options?: Option[]; numeric?: boolean; multiline?: boolean;
  hint?: string; hidden?: (draft: Draft) => boolean;
  /** Searchable creatable select (vehicle numbers). */
  creatable?: boolean;
  check?: (value: string, draft: Draft) => string | null;
};
export const options = (values: string[]): Option[] => values.map(value => ({ label: value.replace(/_/g, " "), value }));
export const modes = options(["cash", "upi", "card", "bank", "neft", "rtgs", "imps", "cheque", "other"]);
export const yesNo = options(["No", "Yes"]);
export const dateField: FormField = { key: "docDate", label: "Date (YYYY-MM-DD)" };
export const amountField: FormField = { key: "amount", label: "Amount", numeric: true };
export const noteField: FormField = { key: "note", label: "Notes", multiline: true };
export const modeField: FormField = { key: "mode", label: "Payment mode", options: modes };
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const day = (value?: string | null) => value?.slice(0, 10) ?? "";
export function docParty(doc: FinanceDoc) {
  if (["purchase", "purchase_order"].includes(doc.kind)) return doc.reference || doc.partyName;
  if (["transfer", "settlement"].includes(doc.kind)) return doc.docNo || doc.partyName;
  return doc.partyName || doc.reference;
}
export const sum = <T,>(rows: T[], value: (row: T) => number) => round2(rows.reduce((total, row) => total + value(row), 0));
export function useFinance() {
  const { user, outletId, outlets } = useSession();
  const role = user?.role ?? "";
  const dealer = ["owner", "manager", "super_admin"].includes(role);
  const writable = !["auditor", "accounts_auditor", "credit_customer", "admin", "hr", "employee", ""].includes(role);
  const can = (permission: string) => {
    if (dealer) return true;
    if (role !== "staff" || !user) return false;
    const defaults: Record<string, string[]> = {
      cashier: ["credit_sale", "payment_entry", "expenses", "salary_advance"],
      supervisor: ["reports"], dsm: [], pump_boy: [], air_boy: [], custom: [],
    };
    return !user.permissionRevokes.includes(permission)
      && (user.permissionGrants.includes(permission) || (defaults[user.staffType ?? "custom"] ?? []).includes(permission));
  };
  return { user, outletId, dealer, writable, owner: role === "owner" || role === "super_admin",
    can,
    outletName: outlets.find(outlet => outlet.id === outletId)?.name ?? "",
    path: (path: string) => outletId ? scoped(path, outletId) : null };
}
export function useDocs(kinds: string, extra = "") {
  const { path } = useFinance();
  return useResource<FinanceDoc[]>(path(`/api/documents?kind=${kinds}${extra}`));
}
export type Resource = { isPending: boolean; error: unknown; refetch: () => unknown; isFetching: boolean };
export function ResourceStatus({ queries }: { queries: Resource[] }) {
  const failed = queries.find(query => query.error);
  if (failed) return <ErrorNotice message={messageOf(failed.error)} retry={() => { queries.forEach(query => { void query.refetch(); }); }} />;
  if (queries.some(query => query.isPending)) return <Loading />;
  return null;
}
export function ready(queries: Resource[]) { return queries.every(query => !query.isPending && !query.error); }
export function useLocalBack(onBack: (() => void) | null) {
  const current = useRef(onBack);
  useEffect(() => { current.current = onBack; }, [onBack]);
  const active = Boolean(onBack);
  const nestedId = useNestedBackId();
  useEffect(() => {
    if (!active) return;
    const key = {};
    return registerNestedBack(() => { current.current?.(); }, nestedId, key);
  }, [active, nestedId]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!current.current) return false;
      current.current(); return true;
    });
    return () => subscription.remove();
  }, []);
}
export function Form({ title, initial, fields, onSave, onCancel, busy, children, validateDraft, attachment, repeat, editLocked }: {
  title: string; initial: Draft; fields: FormField[]; onSave: (draft: Draft) => Promise<void>;
  onCancel: () => void; busy: boolean; children?: (draft: Draft) => React.ReactNode;
  validateDraft?: (draft: Draft) => void;
  attachment?: { outletId: string; kind: string; idKey: string; nameKey: string };
  repeat?: { countKey: string; fields: FormField[] };
  editLocked?: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const working = busy || uploading || submitting;
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const navigation = useNavigation();
  const liveChecks: Record<string, (value: string, all: Draft) => string | null> = {};
  for (const field of fields) {
    if (field.check) liveChecks[field.key] = field.check;
  }
  const live = useLiveErrors(draft, liveChecks);
  const confirm = (leave: () => void) => {
    if (working) return;
    if (!dirty) leave();
    else confirmDiscard(leave, "Your unsaved changes will be lost.");
  };
  usePreventRemove(dirty || working, ({ data }) => confirm(() => navigation.dispatch(data.action)));
  useLocalBack(() => confirm(onCancel));
  async function submit() {
    if (working) return;
    setError(null);
    if (Object.keys(liveChecks).length && !live.validateAll()) {
      setError("Check the highlighted fields.");
      return;
    }
    setSubmitting(true);
    try { validateDraft?.(draft); await onSave(draft); }
    catch (failure) { setError(messageOf(failure)); }
    finally { setSubmitting(false); }
  }
  async function pickAttachment() {
    if (!attachment || working) return;
    setUploading(true); setError(null);
    try {
      const file = await uploadFinanceFile(attachment.outletId, attachment.kind);
      if (file) setDraft(previous => ({ ...previous, [attachment.idKey]: file.id, [attachment.nameKey]: file.name }));
    } catch (failure) { setError(messageOf(failure)); }
    finally { setUploading(false); }
  }
  return <Screen title={title} action={<Button title="Cancel" variant="secondary" disabled={working} onPress={() => confirm(onCancel)} />}>
    <ErrorNotice message={error} />
    <Section>{[
      ...fields,
      ...(repeat ? Array.from({ length: Math.max(1, Number(draft[repeat.countKey]) || 1) }, (_, index) => repeat.fields.map(field => ({
        ...field, key: `line${index}.${field.key}`, label: `Product ${index + 1} — ${field.label}`,
      }))).flat() : []),
    ].filter(field => !field.hidden?.(draft)).map(field => <React.Fragment key={field.key}>
      {field.creatable ? <VehicleNumberSelect label={field.label} value={draft[field.key] ?? ""}
        options={(field.options ?? []).map(option => option.value).filter(Boolean)}
        disabled={working || editLocked}
        onChange={value => setDraft(previous => ({ ...previous, [field.key]: value }))}
        onCreate={async value => setDraft(previous => ({ ...previous, [field.key]: value }))} />
        : field.options ? <Picker label={field.label} value={draft[field.key] ?? ""}
        options={draft[field.key] && !field.options.some(option => option.value === draft[field.key])
          ? [{ label: draft[field.key], value: draft[field.key] }, ...field.options] : field.options} disabled={working || editLocked}
        onChange={value => setDraft(previous => ({ ...previous, [field.key]: value }))} />
        : field.key === "docDate" || /date/i.test(field.key) || /YYYY-MM-DD/.test(field.label)
          ? <DateField label={field.label.replace(/\s*\((?:optional )?YYYY-MM-DD\)/, "").replace(/\s*\(optional\)/, "")} value={draft[field.key] ?? ""} allowEmpty={/optional/i.test(field.label) || field.key === "dueDate"} onChange={value => setDraft(previous => ({ ...previous, [field.key]: value }))} />
          : <Field label={field.label} value={draft[field.key] ?? ""} keyboardType={field.numeric ? "decimal-pad" : "default"}
          multiline={field.multiline} editable={!working && !editLocked} autoCapitalize={field.key.includes("Date") ? "none" : field.key === "vehicle" || field.key === "gstin" ? "characters" : "sentences"}
          error={live.errors[field.key]}
          onBlur={() => { if (field.check) live.touch(field.key); }}
          onChangeText={value => setDraft(previous => ({ ...previous, [field.key]: value }))} />}
      {field.hint ? <Label muted>{field.hint}</Label> : null}
    </React.Fragment>)}{children?.(draft)}</Section>
    {repeat ? <Row><Button title="Add product" variant="secondary" disabled={working || editLocked || Number(draft[repeat.countKey]) >= 50} onPress={() =>
      setDraft(previous => ({ ...previous, [repeat.countKey]: String((Number(previous[repeat.countKey]) || 1) + 1) }))} />
      <Button title="Remove last product" variant="secondary" disabled={working || editLocked || (Number(draft[repeat.countKey]) || 1) <= 1} onPress={() =>
        setDraft(previous => ({ ...previous, [repeat.countKey]: String(Math.max(1, Number(previous[repeat.countKey]) - 1)) }))} /></Row> : null}
    {attachment ? <AttachmentPicker id={draft[attachment.idKey]} name={draft[attachment.nameKey]} disabled={working || Boolean(editLocked)} busy={uploading}
      onPick={() => { void pickAttachment(); }} onClear={() => setDraft(previous => ({ ...previous, [attachment.idKey]: "", [attachment.nameKey]: "" }))} /> : null}
    <Button title="Save" busy={busy || submitting} disabled={uploading} onPress={() => { void submit(); }} />
  </Screen>;
}
export function DocCard({ doc, onPress }: { doc: FinanceDoc; onPress?: () => void }) {
  return <DeskRow title={doc.docNo || doc.partyName || doc.reference || doc.category?.replace(/_/g, " ") || doc.kind}
    subtitle={`${dateLabel(doc.docDate)} · ${doc.mode ?? "—"} · ${docParty(doc) || ""}`}
    amount={money(doc.net)} badge={doc.status} onPress={onPress}>
    {doc.note ? <Label muted>{doc.note}</Label> : null}
  </DeskRow>;
}
export function DocDetail({ doc, children, onBack }: { doc: FinanceDoc; children?: React.ReactNode; onBack: () => void }) {
  useLocalBack(onBack);
  return <Screen title={doc.docNo || doc.kind.replace(/_/g, " ")}>
    <DeskCard title="Details">
      <InfoRows rows={[
        { label: "Date", value: dateLabel(doc.docDate) }, { label: "Party", value: docParty(doc) },
        { label: "Kind", value: doc.kind.replace(/_/g, " ") }, { label: "Status", value: doc.status },
        { label: "Amount", value: money(doc.amount) }, { label: "Charges", value: money(doc.charges) },
        { label: "Net", value: money(doc.net) }, { label: "Mode", value: doc.mode },
        { label: "Category", value: doc.category?.replace(/_/g, " ") }, { label: "Reference", value: doc.reference },
        { label: "Vehicle", value: doc.vehicle }, { label: "Due date", value: doc.dueDate ? dateLabel(doc.dueDate) : null },
        { label: "Frequency", value: doc.frequency }, { label: "Next due", value: doc.nextDue ? dateLabel(doc.nextDue) : null },
        { label: "Reimbursable", value: doc.reimbursable == null ? null : doc.reimbursable ? "Yes" : "No" },
        { label: "Flag", value: doc.flag }, { label: "Note", value: doc.note },
      ]} />
    </DeskCard>
    {doc.lines.map((line, i) => <DeskCard key={line.id ?? i} title={line.productName || line.description || `Line ${i + 1}`}>
      <InfoRows rows={[
        { label: "Quantity", value: line.qty }, { label: "Received", value: line.qtyReceived },
        { label: "Rate", value: money(line.rate) }, { label: "Amount", value: money(line.amount) },
      ]} />
    </DeskCard>)}
    <AttachmentLink id={doc.attachment || doc.note?.match(/^File id:\s*(.+)$/m)?.[1]?.trim()} />
    {children}
  </Screen>;
}
export function DeleteAction({ busy, onDelete, title = "Delete record", description = "This permanently removes this record from the books. Stock changes remain subject to server FIFO checks.", open: openProp, onOpenChange, hideTrigger }: {
  busy: boolean; onDelete: (reason: string) => Promise<void>; title?: string; description?: string;
  open?: boolean; onOpenChange?: (open: boolean) => void; hideTrigger?: boolean;
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (value: boolean) => {
    onOpenChange?.(value);
    if (openProp === undefined) setOpenState(value);
  };
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    if (!reason.trim()) { setError("Enter a reason for deletion."); return; }
    try { await onDelete(reason.trim()); setOpen(false); }
    catch (failure) { setError(messageOf(failure)); }
  }
  if (!open && hideTrigger) return null;
  return <Section>
    {open ? <><Label>{description}</Label>
      <Field label="Reason for deletion" value={reason} onChangeText={setReason} editable={!busy} />
      <ErrorNotice message={error} /><Row><Button title="Keep record" variant="secondary" disabled={busy} onPress={() => setOpen(false)} />
        <Button title="Confirm delete" variant="danger" busy={busy} onPress={() => { void remove(); }} /></Row></>
      : <Button title={title} variant="danger" disabled={busy} onPress={() => setOpen(true)} />}
  </Section>;
}
export function NoRows({ rows }: { rows: unknown[] }) { return !rows.length ? <Empty /> : null; }
export const newDocument = (): Draft => ({ docDate: today(), amount: "", mode: "cash", note: "" });
