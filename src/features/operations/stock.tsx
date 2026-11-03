import React, { useState } from "react";
import { Alert, Image } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { api, scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { quantity, today, validDate, dateLabel } from "../../core/format";
import type { Equipment } from "../../core/types";
import { Screen, Section, Label, Field, Picker, Button, ErrorNotice, Empty, RecordCard, Stat, Tabs } from "../../ui";
import { FormActions, Numeric, QueryState, managers, useFeedback, useFormBack } from "./common";
import { AUDIT_STOCK_ROWS, reconcileFuel, nozzleSales, validateAudit, uuid, type AuditData, type AuditFuel, type StockAudit, type AuditSummary } from "./audit-model";
import { exportAudit } from "./stock-export";
import { StockOverview } from "./stock-overview";

export function StockScreen() {
  const { outletId, user } = useSession();
  const allowed = managers(user) || user?.role === "auditor" || (user?.role === "staff" && user.permissionGrants.includes("tank_dip") && !user.permissionRevokes.includes("tank_dip"));
  const tanks = useResource<Equipment[]>(outletId ? scoped("/api/equipment?kind=tank", outletId) : null);
  const saved = useResource<AuditSummary[]>(allowed && outletId ? scoped("/api/stock-audits", outletId) : null);
  const [previousDate, setPrevious] = useState(today());
  const [auditDate, setDate] = useState(today());
  const [tankId, setTank] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [audit, setAudit] = useState<StockAudit | null>(null);
  const [busy, setBusy] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [tab, setTab] = useState("overview");
  const feedback = useFeedback();
  async function prefill() {
    setBusy(true); feedback.setError(null);
    try {
      validDate(previousDate); validDate(auditDate);
      if (previousDate > auditDate) throw new Error("Previous visit cannot follow the audit date.");
      const result = await api<{ data: AuditData; warnings: string[] }>(scoped(`/api/stock-audits/prefill?previousDate=${previousDate}&auditDate=${auditDate}&tankId=${encodeURIComponent(tankId)}`, outletId));
      setWarnings(result.warnings); setAudit({ id: uuid(), version: 0, status: "draft", data: result.data });
    } catch (error) { feedback.fail(error); }
    finally { setBusy(false); }
  }
  if (!allowed) return <Screen title="Stock variation"><Empty text="Stock audits are available to management, auditors, and staff with an explicit Tank dip grant." /></Screen>;
  if (audit) return <AuditForm initial={audit} warnings={warnings} onBack={() => { setAudit(null); setWarnings([]); }} />;
  if (selected) return <SavedAudit id={selected} onBack={() => setSelected(null)} />;
  return <Screen title="Stock variation & audit" subtitle="Historical nozzle totalizers and tank reconciliation in litres."
    refreshing={saved.isRefetching} onRefresh={() => { void saved.refetch(); void tanks.refetch(); }}>
    <QueryState query={tanks} /><QueryState query={saved} /><ErrorNotice message={feedback.error} />
    <Tabs value={tab} options={[{ value: "overview", label: "Trend overview" }, { value: "audit", label: "Stock audits" }]} onChange={setTab} />
    {tab === "overview" ? <StockOverview /> : <><Section title="Start a historical reconciliation"><Field label="Previous visit (YYYY-MM-DD)" value={previousDate} onChangeText={setPrevious} /><Field label="Audit date (YYYY-MM-DD)" value={auditDate} onChangeText={setDate} />
      <Picker label="Tank scope" value={tankId} options={[{ value: "all", label: "All configured tanks" }, ...(tanks.data ?? []).filter(t => t.active !== false).map(t => ({ value: t.id, label: `${t.label} · ${t.productName ?? ""}` }))]} onChange={setTank} />
      <Button title="Prefill audit from actual records" busy={busy} onPress={() => { void prefill(); }} />
      <Label muted>Missing history stays blank. Check receipts, totalizers and tank stocks before submitting.</Label>
    </Section>
    <Section title="Saved audits">{(saved.data ?? []).map(a => <RecordCard key={a.id} title={`${dateLabel(a.auditDate)} · ${a.verifiedBy || "Unverified"}`} subtitle={`Previous visit ${dateLabel(a.previousDate)} · Version ${a.version}`} badge={a.status} onPress={() => setSelected(a.id)} />)}
      {!saved.isLoading && !saved.data?.length && <Empty text="No saved stock audits." />}</Section></>}
  </Screen>;
}
function SavedAudit({ id, onBack }: { id: string; onBack: () => void }) {
  const outletId = useSession(s => s.outletId);
  const query = useResource<StockAudit>(scoped(`/api/stock-audits/${id}`, outletId));
  if (!query.data) return <Screen title="Stock audit" action={<Button title="Back" variant="secondary" onPress={onBack} />}><QueryState query={query} /></Screen>;
  return <AuditForm initial={query.data} warnings={[]} onBack={onBack} />;
}
function AuditForm({ initial, warnings, onBack }: { initial: StockAudit; warnings: string[]; onBack: () => void }) {
  const outletId = useSession(s => s.outletId);
  const [audit, setAudit] = useState(initial);
  const [data, setData] = useState(initial.data);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState("stocks");
  const [exporting, setExporting] = useState(false);
  const [signatureBusy, setSignatureBusy] = useState(false);
  const write = useWrite();
  const feedback = useFeedback();
  const close = useFormBack(onBack, dirty, write.busy || exporting || signatureBusy);
  const locked = audit.status === "submitted" || write.busy;
  const patch = (value: Partial<AuditData>) => { setData({ ...data, ...value }); setDirty(true); };
  const patchFuel = (index: number, value: Partial<AuditFuel>) => patch({ fuels: data.fuels.map((f, i) => i === index ? { ...f, ...value } : f) });
  const parse = (value: string) => value.trim() ? Number(value) : null;
  const text = (value: number | null) => value == null || !Number.isFinite(value) ? "" : String(value);
  async function save(submit: boolean) {
    try {
      validDate(data.previousDate); validDate(data.auditDate); validateAudit(data, submit);
      const result = await write.save<StockAudit>(`/api/stock-audits/${audit.id}`, { outletId, version: audit.version, status: submit ? "submitted" : "draft", data }, "PUT");
      setAudit(result); setData(result.data); setDirty(false);
      feedback.setNotice(submit ? "Audit submitted and now read-only." : "Audit draft saved.");
    } catch (error) { feedback.fail(error); }
  }
  async function exportFile() {
    setExporting(true);
    try { validDate(data.previousDate); validDate(data.auditDate); validateAudit(data, false); await exportAudit({ ...audit, data }); }
    catch (error) { feedback.fail(error); }
    finally { setExporting(false); }
  }
  async function pickSignature() {
    setSignatureBusy(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ["image/png", "image/jpeg"], copyToCacheDirectory: true, multiple: false });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset.size || asset.size > 2 * 1024 * 1024) throw new Error("Choose a PNG/JPEG signature image under 2 MB.");
      const file = new File(asset.uri);
      const base64 = await file.base64();
      const mime = asset.mimeType === "image/png" ? "image/png" : "image/jpeg";
      patch({ signature: `data:${mime};base64,${base64}` });
    } catch (error) { feedback.fail(error); }
    finally { setSignatureBusy(false); }
  }
  return <Screen title={`Stock audit · ${dateLabel(data.auditDate)}`} subtitle={`${audit.status} · Version ${audit.version}`} action={<Button title="Back" variant="secondary" onPress={close} />}>
    <ErrorNotice message={feedback.error ?? write.error} />{feedback.notice && <Label>{feedback.notice}</Label>}
    {warnings.map((warning, i) => <Label muted key={i}>{warning}</Label>)}
    <Section><Label>{data.dealerName} · SAP {data.sapCode}</Label><Label>{dateLabel(data.previousDate)} → {dateLabel(data.auditDate)}</Label>
      {audit.status === "submitted" && <Label muted>Submitted audits are immutable. Start a new audit for corrections.</Label>}
      <Button title={dirty ? "Export current figures as XLSX (unsaved)" : "Export audit report (.xlsx)"} variant="secondary" busy={exporting} onPress={() => { void exportFile(); }} />
    </Section>
    <Tabs value={tab} options={[{ value: "stocks", label: "Tank stocks" }, { value: "meters", label: "Totalizers" }, { value: "summary", label: "Reconciliation" }, { value: "verify", label: "Verification" }]} onChange={setTab} />
    {tab === "stocks" && data.fuels.map((f, i) => <Section key={f.id} title={`${f.label} (litres)`}>
      <Numeric label="Opening stock on previous visit" value={text(f.opening)} disabled={locked} onChange={v => patchFuel(i, { opening: parse(v) })} />
      <Numeric label="Receipts during period" value={text(f.receipts)} disabled={locked} onChange={v => patchFuel(i, { receipts: parse(v) })} />
      <Numeric label="Actual stock as per dip" value={text(f.actual)} disabled={locked} onChange={v => patchFuel(i, { actual: parse(v) })} />
    </Section>)}
    {tab === "meters" && data.fuels.map((f, i) => <Section key={f.id} title={f.label}>
      {f.nozzles.map((n, j) => {
        const change = (field: "previous" | "current" | "testing", value: string) => patchFuel(i, { nozzles: f.nozzles.map((row, index) => index === j ? { ...row, [field]: parse(value) } : row) });
        return <Section key={n.id} title={n.label}><Numeric label="Previous visit reading" value={text(n.previous)} disabled={locked} onChange={v => change("previous", v)} />
          <Numeric label="Current reading" value={text(n.current)} disabled={locked} onChange={v => change("current", v)} /><Numeric label="Testing" value={text(n.testing)} disabled={locked} onChange={v => change("testing", v)} />
          <Label>Sales {nozzleSales(n) == null ? "—" : quantity(nozzleSales(n))} L</Label></Section>;
      })}{!f.nozzles.length && <Label muted>No configured nozzles for this fuel.</Label>}
    </Section>)}
    {tab === "summary" && data.fuels.map(f => {
      const result = reconcileFuel(f);
      return <Section key={f.id} title={f.label}>{AUDIT_STOCK_ROWS.map(([key, label]) => {
        const value = ["opening", "receipts", "actual"].includes(key) ? f[key as "opening" | "receipts" | "actual"] : result[key as keyof typeof result];
        return <Stat key={key} label={label} value={value == null ? "—" : typeof value === "boolean" ? value ? "YES" : "NO" : `${quantity(value)} L`} />;
      })}</Section>;
    })}
    {tab === "verify" && <Section title="Verification"><Field label="Dealer name" value={data.dealerName} maxLength={200} editable={!locked} onChangeText={v => patch({ dealerName: v })} />
      <Field label="SAP code" value={data.sapCode} maxLength={100} editable={!locked} onChangeText={v => patch({ sapCode: v })} /><Field label="Audit notes" value={data.notes} maxLength={500} multiline editable={!locked} onChangeText={v => patch({ notes: v })} />
      <Field label="Verified by" value={data.verifiedBy} maxLength={120} editable={!locked} onChangeText={v => patch({ verifiedBy: v })} /><Field label="Designation" value={data.designation} maxLength={120} editable={!locked} onChangeText={v => patch({ designation: v })} />
      {data.signature ? <><Image source={{ uri: data.signature }} style={{ width: 240, height: 100 }} resizeMode="contain" /><Button title="Remove signature" variant="secondary" disabled={locked} onPress={() => patch({ signature: "" })} /></> : <Label muted>No signature attached (optional).</Label>}
      <Button title="Attach PNG / JPEG signature" variant="secondary" busy={signatureBusy} disabled={locked} onPress={() => { void pickSignature(); }} />
    </Section>}
    {!locked && <><FormActions busy={write.busy} close={close} save={() => { void save(false); }} title="Save audit draft" />
      <Button title="Submit audit (locks permanently)" disabled={write.busy} onPress={() => Alert.alert("Submit audit?", "All figures must be complete. Submitted audits cannot be changed.", [{ text: "Cancel", style: "cancel" }, { text: "Submit", onPress: () => { void save(true); } }])} /></>}
  </Screen>;
}
