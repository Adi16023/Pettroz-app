import React, { useEffect, useRef, useState } from "react";
import { BackHandler, Switch, View } from "react-native";
import { usePreventRemove, useNavigation } from "expo-router/react-navigation";
import { messageOf } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import type { ApiRecord } from "../../core/types";
import { numberInput, required, validDate } from "../../core/format";
import { Button, DateField, DateTimeField, DeskCard, DeskRow, DeskSearch, Detail, Empty, ErrorNotice, Field, InfoRows, Label, Loading, Picker, Row, Screen, Section, TimeField } from "../../ui";
import { registerNestedBack, useNestedBackId } from "../../ui/nested-back";
import { confirmDialog } from "../../ui/confirm";
import { HrmsCta, HrmsListCard, HrmsPageHeader, HrmsSearch, HrmsSoftCard } from "../../ui/hrms-chrome";
import { useHrmsMode } from "./hrms-mode";

export type RecordData = ApiRecord & { id?: string };
export const text = (value: unknown) => value == null ? "" : String(value);
export const object = (value: unknown): ApiRecord => value && typeof value === "object" && !Array.isArray(value) ? value as ApiRecord : {};
export const records = (value: unknown): RecordData[] => Array.isArray(value) ? value as RecordData[] : [];
export const titleCase = (value: string) => value.replace(/_/g, " ").replace(/([A-Z])/g, " $1").replace(/^./, c => c.toUpperCase());
export const options = (values: string[]) => values.map(value => ({ value, label: titleCase(value) }));
export interface FormField {
  key: string;
  label: string;
  kind?: "number" | "date" | "time" | "datetime" | "boolean" | "password" | "email" | "phone" | "multiline";
  required?: boolean;
  options?: { label: string; value: string }[];
  hint?: string;
  hidden?: (draft: RecordData) => boolean;
}
export const field = (key: string, label: string, extra: Omit<FormField, "key" | "label"> = {}): FormField => ({ key, label, ...extra });

export function confirmAction(title: string, message: string, action: () => void, destructive = true) {
  void confirmDialog({
    title,
    message,
    confirmLabel: destructive ? "Confirm" : "Continue",
    cancelLabel: "Cancel",
    destructive,
  }).then(ok => { if (ok) action(); });
}

function useEditorBack(dirty: boolean, busy: boolean, close: () => void) {
  const navigation = useNavigation();
  const leave = () => {
    if (busy) return;
    if (dirty) confirmAction("Discard changes?", "Your unsaved changes will be lost.", close);
    else close();
  };
  usePreventRemove(dirty || busy, ({ data }) => {
    if (!busy) confirmAction("Discard changes?", "Your unsaved changes will be lost.", () => navigation.dispatch(data.action));
  });
  const nestedId = useNestedBackId();
  useEffect(() => {
    const key = {};
    return registerNestedBack(leave, nestedId, key);
  });
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { leave(); return true; });
    return () => subscription.remove();
  });
  return leave;
}

/**
 * Hardware / system back dismisses nested list→detail without a Back button.
 * Avoid usePreventRemove here — it flips gestureEnabled and breaks tab screens (Employees, Leave, etc.).
 */
export function useNestedDismiss(active: boolean, dismiss: () => void) {
  const dismissRef = useRef(dismiss);
  useEffect(() => {
    dismissRef.current = dismiss;
  }, [dismiss]);
  const nestedId = useNestedBackId();
  useEffect(() => {
    if (!active) return;
    const key = {};
    return registerNestedBack(() => dismissRef.current(), nestedId, key);
  }, [active, nestedId]);
  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      dismissRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [active]);
}

export function FormFields({ fields, draft, change }: {
  fields: FormField[]; draft: RecordData; change: (key: string, value: unknown) => void;
}) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  return <>{fields.filter(f => !f.hidden?.(draft)).map(f => <View key={f.key} style={{ gap: 4 }}>
    {f.kind === "boolean" ? <Row><Label>{f.label}</Label><Switch accessibilityLabel={f.label} value={draft[f.key] === true} onValueChange={v => change(f.key, v)} /></Row>
      : f.options ? <Picker label={f.label} value={text(draft[f.key])} options={f.options} onChange={v => change(f.key, v)} />
        : f.kind === "date" ? <DateField label={`${f.label}${f.required ? " *" : ""}`} value={text(draft[f.key])} onChange={v => change(f.key, v)} allowEmpty={!f.required} />
        : f.kind === "time" ? <TimeField label={`${f.label}${f.required ? " *" : ""}`} value={text(draft[f.key])} onChange={v => change(f.key, v)} allowEmpty={!f.required} />
        : f.kind === "datetime" ? <DateTimeField label={`${f.label}${f.required ? " *" : ""}`} value={text(draft[f.key])} onChange={v => change(f.key, v)} allowEmpty={!f.required} />
        : <Field label={`${f.label}${f.required ? " *" : ""}`} value={text(draft[f.key])} onChangeText={v => change(f.key, v)}
          secureTextEntry={f.kind === "password" && !revealed[f.key]} multiline={f.kind === "multiline"} autoCapitalize={f.kind === "email" || f.kind === "password" || f.key === "username" || f.key === "website" ? "none" : "sentences"}
          keyboardType={f.kind === "number" ? "decimal-pad" : f.kind === "phone" ? "phone-pad" : f.kind === "email" ? "email-address" : "default"} />}
    {f.kind === "password" ? <Button title={revealed[f.key] ? "Hide password" : "Show password"} variant="secondary" onPress={() => setRevealed(prev => ({ ...prev, [f.key]: !prev[f.key] }))} /> : null}
    {f.hint ? <Label muted>{f.hint}</Label> : null}
  </View>)}</>;
}

export function validateFields(draft: RecordData, fields: FormField[]): RecordData {
  const result = { ...draft };
  for (const f of fields.filter(item => !item.hidden?.(draft))) {
    const value = text(draft[f.key]);
    if (f.required && f.kind !== "boolean") required(value, f.label);
    if (!value && !f.required) continue;
    if (f.kind === "number") result[f.key] = numberInput(value, f.label);
    if (f.kind === "date") result[f.key] = validDate(value);
    if (f.kind === "time" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error(`${f.label}: enter a time as HH:mm.`);
    if (f.kind === "datetime" && !Number.isFinite(new Date(value).getTime())) throw new Error(`${f.label}: enter a valid date and time.`);
    if (f.kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error("Enter a valid email address.");
  }
  return result;
}

export function Editor({ title, initial, fields, onSave, onClose, busy, error, children }: {
  title: string; initial: RecordData; fields: FormField[]; onSave: (draft: RecordData) => Promise<void>;
  onClose?: () => void; busy: boolean; error?: string | null; children?: React.ReactNode;
}) {
  const hrmsMode = useHrmsMode();
  const [draft, setDraft] = useState(initial);
  const [validation, setValidation] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const saving = busy || submitting;
  const leave = useEditorBack(dirty, saving, onClose ?? (() => undefined));
  async function submit() {
    if (saving) return;
    setValidation(null);
    setSubmitting(true);
    try { await onSave(validateFields(draft, fields)); }
    catch (failure) { setValidation(messageOf(failure)); }
    finally { setSubmitting(false); }
  }
  if (hrmsMode) {
    return <Screen title="" showHeading={false}>
      <HrmsPageHeader title={title} subtitle="Review the details, then save when you are ready."
        action={onClose ? <Button title="Cancel" variant="secondary" disabled={saving} onPress={leave} /> : undefined} />
      <ErrorNotice message={validation || error} />
      <HrmsSoftCard>
        <FormFields fields={fields} draft={draft} change={(key, value) => setDraft(prev => ({ ...prev, [key]: value }))} />
        {children}
      </HrmsSoftCard>
      <HrmsCta title="Save changes" busy={saving} onPress={() => { void submit(); }} />
    </Screen>;
  }
  return <Screen title={title} action={onClose ? <Button title="Cancel" variant="secondary" disabled={saving} onPress={leave} /> : undefined}>
    <ErrorNotice message={validation || error} />
    <Section><FormFields fields={fields} draft={draft} change={(key, value) => setDraft(prev => ({ ...prev, [key]: value }))} />{children}</Section>
    <Button title="Save changes" busy={saving} onPress={() => { void submit(); }} />
  </Screen>;
}

export interface DeskConfig {
  title: string;
  subtitle?: string;
  path: string | null;
  fields: FormField[];
  defaults?: RecordData;
  filter?: (row: RecordData) => boolean;
  rowTitle?: (row: RecordData) => string;
  rowSubtitle?: (row: RecordData) => string;
  badge?: (row: RecordData) => string;
  canCreate?: boolean;
  canEdit?: boolean | ((row: RecordData) => boolean);
  canDelete?: boolean;
  save: (draft: RecordData, original: RecordData | null, write: ReturnType<typeof useWrite>) => Promise<unknown>;
  remove?: (row: RecordData, write: ReturnType<typeof useWrite>) => Promise<unknown>;
  prepare?: (row: RecordData) => RecordData;
  detail?: (row: RecordData) => Record<string, unknown>;
  extra?: (row: RecordData) => React.ReactNode;
  editFields?: FormField[];
}

export function ResourceDesk({ config, suppliedRows, loading, loadError, refresh, onFormOpenChange, lead, startCreating, onStartCreatingConsumed }: {
  config: DeskConfig; suppliedRows?: RecordData[]; loading?: boolean; loadError?: string | null; refresh?: () => void; onFormOpenChange?: (open: boolean) => void;
  lead?: React.ReactNode;
  startCreating?: boolean;
  onStartCreatingConsumed?: () => void;
}) {
  const hrmsMode = useHrmsMode();
  const query = useResource<RecordData[]>(config.path);
  const write = useWrite();
  const [selected, setSelected] = useState<RecordData | null>(null);
  const [editing, setEditing] = useState<RecordData | null>(null);
  const [search, setSearch] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const formOpen = Boolean(editing);
  useEffect(() => { onFormOpenChange?.(formOpen); return () => onFormOpenChange?.(false); }, [formOpen, onFormOpenChange]);
  const [handledStart, setHandledStart] = useState(false);
  if (startCreating && !handledStart && config.canCreate) {
    setHandledStart(true);
    if (!editing) setEditing({ ...config.defaults });
  }
  if (!startCreating && handledStart) setHandledStart(false);
  useEffect(() => {
    if (!handledStart || !startCreating) return;
    write.clearError();
    onStartCreatingConsumed?.();
  }, [handledStart, startCreating, write, onStartCreatingConsumed]);
  const allRows = (suppliedRows ?? query.data ?? []).filter(config.filter ?? (() => true));
  const current = selected ? allRows.find(r => r.id === selected.id) ?? selected : null;
  const rows = allRows.filter(row => [config.rowTitle?.(row) ?? row.name ?? row.label, config.rowSubtitle?.(row), row.role, row.status, row.category,
    ...Object.entries(row).filter(([key, value]) => typeof value === "string" && !/password|token|secret|url$/i.test(key)).map(([, value]) => value)]
    .map(text).join(" ").toLowerCase().includes(search.toLowerCase()));
  const reload = () => { if (refresh) refresh(); else void query.refetch(); };
  const back = () => { setSelected(null); setFailure(null); write.clearError(); };
  useNestedDismiss(Boolean(current) && !editing, back);
  if (editing) return <Editor title={`${editing.id ? "Edit" : "New"} ${config.title}`} initial={editing}
    fields={editing.id ? config.editFields ?? config.fields : config.fields} busy={write.busy} error={write.error}
    onClose={() => { setEditing(null); write.clearError(); }}
    onSave={async draft => {
      const original = editing.id ? current ?? editing : null;
      const result = await config.save(draft, original, write);
      if (original) setSelected({ ...original, ...draft, ...object(result) });
      setEditing(null);
      reload();
    }} />;
  const error = failure || write.error || loadError || (query.error ? messageOf(query.error) : null);
  if (current) {
    if (hrmsMode) {
      return <Screen title="" showHeading={false} refreshing={query.isRefetching} onRefresh={reload}>
        <HrmsPageHeader
          title={config.rowTitle?.(current) ?? text(current.name ?? current.label ?? config.title)}
          subtitle="Record details"
          action={undefined}
        />
        <ErrorNotice message={error} retry={reload} />
        <HrmsSoftCard><Detail data={config.detail?.(current) ?? current} /></HrmsSoftCard>
        {config.extra?.(current)}
        {(typeof config.canEdit === "function" ? config.canEdit(current) : config.canEdit)
          ? <HrmsCta title="Edit" disabled={write.busy} onPress={() => { write.clearError(); setEditing(config.prepare?.(current) ?? { ...current }); }} />
          : null}
        {config.canDelete && config.remove ? <HrmsCta title="Delete" variant="secondary" busy={write.busy} onPress={() =>
          confirmAction("Delete record?", "This action cannot be undone.", () => {
            void (async () => {
              try { await config.remove!(current, write); back(); reload(); }
              catch (e) { setFailure(messageOf(e)); }
            })();
          })} /> : null}
      </Screen>;
    }
    return <Screen title={config.rowTitle?.(current) ?? text(current.name ?? current.label ?? config.title)}>
      <ErrorNotice message={error} retry={reload} />
      <DeskCard title="Details">{(() => {
        const data = config.detail?.(current) ?? current;
        const simple = Object.entries(data).every(([, value]) => value == null || ["string", "number", "boolean"].includes(typeof value));
        return simple ? <InfoRows rows={Object.entries(data).map(([label, value]) => ({
          label, value: typeof value === "boolean" ? value ? "Yes" : "No" : value as string | number | null,
        }))} /> : <Detail data={data} />;
      })()}</DeskCard>
      {config.extra?.(current)}
      {(typeof config.canEdit === "function" ? config.canEdit(current) : config.canEdit) ? <Button title="Edit" disabled={write.busy} onPress={() => { write.clearError(); setEditing(config.prepare?.(current) ?? { ...current }); }} /> : null}
      {config.canDelete && config.remove ? <Button title="Delete" busy={write.busy} variant="danger" onPress={() =>
        confirmAction("Delete record?", "This action cannot be undone.", () => {
          void (async () => {
            try { await config.remove!(current, write); back(); reload(); }
            catch (e) { setFailure(messageOf(e)); }
          })();
        })} /> : null}
    </Screen>;
  }
  if (hrmsMode) {
    return <Screen title="" showHeading={false} refreshing={query.isRefetching} onRefresh={reload}>
      <HrmsPageHeader
        title={config.title}
        subtitle={config.subtitle}
        action={config.canCreate ? <Button title="Add" onPress={() => { write.clearError(); setEditing({ ...config.defaults }); }} /> : undefined}
      />
      {lead}
      <ErrorNotice message={error} retry={reload} />
      <HrmsSearch value={search} onChangeText={setSearch} placeholder={`Search ${config.title.toLowerCase()}`} />
      {query.isLoading || loading ? <Loading /> : rows.length ? <View style={{ gap: 10 }}>
        {rows.map((row, i) => <HrmsListCard
          key={row.id ?? i}
          title={config.rowTitle?.(row) ?? text(row.name ?? row.label)}
          subtitle={config.rowSubtitle?.(row)}
          badge={config.badge?.(row)}
          avatarText={config.rowTitle?.(row) ?? text(row.name ?? row.label)}
          onPress={() => setSelected(row)}
        />)}
      </View> : <Empty text={search ? "No matching records." : "No records yet."} />}
    </Screen>;
  }
  return <Screen title={config.title} subtitle={config.subtitle} refreshing={query.isRefetching} onRefresh={reload}
    action={config.canCreate ? <Button title="Add" onPress={() => { write.clearError(); setEditing({ ...config.defaults }); }} /> : undefined}>
    <ErrorNotice message={error} retry={reload} />
    {lead}
    <DeskSearch value={search} onChangeText={setSearch} placeholder={`Search ${config.title.toLowerCase()}`} />
    {query.isLoading || loading ? <Loading /> : rows.length ? rows.map((row, i) => <DeskRow key={row.id ?? i}
      title={config.rowTitle?.(row) ?? text(row.name ?? row.label)} subtitle={config.rowSubtitle?.(row)} badge={config.badge?.(row)}
      onPress={() => setSelected(row)} />) : <Empty text={search ? "No matching records." : "No records yet."} />}
  </Screen>;
}
