import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf, scoped } from "../../core/api";
import { dateLabel, money, today } from "../../core/format";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { Button, Empty, ErrorNotice, Loading, Screen } from "../../ui";
import { HrmsCta, HrmsListCard, HrmsPageHeader, HrmsSegmented, HrmsSoftCard, HrmsStatRow } from "../../ui/hrms-chrome";
import { Text } from "../../ui/typography";
import { colors } from "../../ui/theme";
import { hrms } from "../../ui/hrms-theme";
import { confirmAction, Editor, field, options, records, text, titleCase, useNestedDismiss, type FormField, type RecordData } from "./shared";
import { payrollBody } from "./model";
import { PayslipExport } from "./files";
import { useAttendanceNav } from "./attendance-nav";

const crewOnly = (row: RecordData) => row.role === "staff" || row.role === "manager";
type Tab = "payslips" | "advances";

export function PayrollHub({ onFormOpenChange }: { onFormOpenChange?: (open: boolean) => void } = {}) {
  const { outletId } = useSession();
  const people = useResource<RecordData[]>(outletId ? scoped("/api/parties", outletId) : null);
  const slips = useResource<RecordData[]>(outletId ? scoped("/api/documents?kind=salary", outletId) : null);
  const advances = useResource<RecordData[]>(outletId ? scoped("/api/documents?kind=payment&category=advance", outletId) : null);
  const write = useWrite();
  const [tab, setTab] = useState<Tab>("payslips");
  const [selected, setSelected] = useState<RecordData | null>(null);
  const [creating, setCreating] = useState(false);
  const [creatingAdvance, setCreatingAdvance] = useState(false);
  const intent = useAttendanceNav(s => s.intent);
  const clearIntent = useAttendanceNav(s => s.clearIntent);
  const rows = useMemo(() => [...(slips.data ?? [])].sort((a, b) => text(b.note).localeCompare(text(a.note))), [slips.data]);
  const advanceRows = useMemo(() => [...(advances.data ?? [])].sort((a, b) => text(b.docDate).localeCompare(text(a.docDate))), [advances.data]);
  const latest = rows[0];
  const monthRows = rows.filter(row => text(row.note) === (latest ? text(latest.note) : today().slice(0, 7)));
  const netTotal = monthRows.reduce((sum, row) => sum + Number(row.net || 0), 0);
  const paid = monthRows.filter(row => row.status === "sent" || row.status === "paid").length;
  const reload = () => { void people.refetch(); void slips.refetch(); void advances.refetch(); };
  const crew = (people.data ?? []).filter(crewOnly);
  const staffOptions = [{ value: "", label: "Choose employee" }, ...crew.filter(p => p.role === "staff" && p.active !== false).map(p => ({ value: p.id!, label: text(p.name) }))];
  const baseFields: FormField[] = [
    field("partyId", "Employee", { required: true, options: [{ value: "", label: "Choose employee" }, ...crew.map(p => ({ value: p.id!, label: text(p.name) }))] }),
    field("month", "Pay month (YYYY-MM)", { required: true }),
    field("days", "Payable days", { kind: "number", required: true }),
    ...["basic", "allowances", "ot", "deductions", "advance"].map(key => field(key, key === "ot" ? "Overtime pay" : titleCase(key), { kind: "number", required: true })),
  ];

  const [seenIntent, setSeenIntent] = useState<string | null>(null);
  if (intent !== seenIntent) {
    setSeenIntent(intent);
    if (intent === "create-advance") {
      setTab("advances");
      setSelected(null);
      setCreating(false);
      setCreatingAdvance(true);
    }
  }
  useEffect(() => {
    if (intent === "create-advance") clearIntent();
  }, [intent, clearIntent]);
  useNestedDismiss(Boolean(selected) && !creating && !creatingAdvance, () => setSelected(null));

  if (creating) {
    onFormOpenChange?.(true);
    return <Editor
      title="New payslip"
      initial={{ month: today().slice(0, 7), days: 0, basic: 0, allowances: 0, ot: 0, deductions: 0, advance: 0, partyId: "" }}
      fields={baseFields}
      busy={write.busy}
      error={write.error}
      onClose={() => { setCreating(false); onFormOpenChange?.(false); write.clearError(); }}
      onSave={async draft => {
        await write.save("/api/documents", payrollBody(draft, outletId!));
        setCreating(false);
        onFormOpenChange?.(false);
        reload();
      }}
    />;
  }

  if (creatingAdvance) {
    onFormOpenChange?.(true);
    return <Editor
      title="Create advance"
      initial={{ partyId: "", amount: "", mode: "cash", note: "" }}
      fields={[
        field("partyId", "Employee", { required: true, options: staffOptions }),
        field("amount", "Advance amount", { kind: "number", required: true }),
        field("mode", "Payment mode", { options: options(["cash", "upi", "bank"]), required: true }),
        field("note", "Reason", { kind: "multiline" }),
      ]}
      busy={write.busy}
      error={write.error}
      onClose={() => { setCreatingAdvance(false); onFormOpenChange?.(false); write.clearError(); }}
      onSave={async draft => {
        if (Number(draft.amount) <= 0) throw new Error("Advance amount must be greater than zero.");
        await write.save("/api/documents", {
          outletId,
          kind: "payment",
          category: "advance",
          partyId: draft.partyId,
          amount: draft.amount,
          net: draft.amount,
          mode: draft.mode,
          note: text(draft.note).trim() || "Advance",
          docDate: today(),
          status: "approved",
        });
        setCreatingAdvance(false);
        onFormOpenChange?.(false);
        reload();
      }}
    />;
  }

  if (selected) {
    const lines = records(selected.lines);
    const earnings = lines.filter(line => ["basic", "allowances", "ot"].includes(text(line.description)));
    const deductions = lines.filter(line => ["deductions", "advance"].includes(text(line.description)));
    return <Screen title="" showHeading={false}>
      <HrmsPageHeader title="Payslip Details" />
      <HrmsSoftCard style={s.darkCard}>
        <Text style={s.darkMeta}>{text(selected.note)}</Text>
        <Text style={s.darkTitle}>{money(Number(selected.net))}</Text>
        <Text style={s.darkMeta}>{text(selected.partyName)} · {titleCase(text(selected.status))}</Text>
      </HrmsSoftCard>
      <HrmsSoftCard>
        <Text style={s.section}>Earnings</Text>
        {earnings.map((line, i) => <Line key={i} label={titleCase(text(line.description))} value={money(Number(line.amount))} />)}
        <Text style={[s.section, { marginTop: 12 }]}>Deductions</Text>
        {deductions.map((line, i) => <Line key={i} label={titleCase(text(line.description))} value={money(Number(line.amount))} />)}
        <View style={s.netRow}>
          <Text style={s.netLabel}>Net pay</Text>
          <Text style={s.netValue}>{money(Number(selected.net))}</Text>
        </View>
      </HrmsSoftCard>
      <PayslipExport row={selected} person={people.data?.find(p => p.id === selected.partyId) ?? { name: selected.partyName }} />
      {selected.status !== "sent" && selected.status !== "paid" ? <HrmsCta title="Mark as processed" busy={write.busy} onPress={() => confirmAction("Mark payroll sent?", "This records the payroll as sent.", () => {
        void write.save("/api/payroll/process", { outletId, ids: [selected.id] }).then(() => { setSelected(null); reload(); });
      }, false)} /> : null}
    </Screen>;
  }

  return <Screen title="" showHeading={false} refreshing={slips.isRefetching || advances.isRefetching} onRefresh={reload}>
    <HrmsPageHeader
      title="Payroll"
      subtitle="Payslips and advances"
      action={<Button title="Add" onPress={() => (tab === "advances" ? setCreatingAdvance(true) : setCreating(true))} />}
    />
    <HrmsSegmented
      value={tab}
      options={[{ value: "payslips", label: "Payslips" }, { value: "advances", label: "Advances" }]}
      onChange={next => setTab(next as Tab)}
    />
    {tab === "payslips" ? <>
      <HrmsSoftCard style={s.darkCard}>
        <Text style={s.darkMeta}>{latest ? text(latest.note) : today().slice(0, 7)}</Text>
        <Text style={s.darkTitle}>{money(netTotal)}</Text>
        <Text style={s.darkMeta}>{paid}/{monthRows.length} processed this month</Text>
      </HrmsSoftCard>
      <HrmsStatRow items={[
        { label: "Slips", value: String(monthRows.length), tone: "neutral" },
        { label: "Paid", value: String(paid), tone: "present" },
        { label: "Open", value: String(Math.max(0, monthRows.length - paid)), tone: "late" },
      ]} />
      <ErrorNotice message={(people.error || slips.error) ? messageOf(people.error || slips.error) : null} retry={reload} />
      {slips.isLoading || people.isLoading ? <Loading /> : null}
      <Text style={s.historyTitle}>Payslip history</Text>
      <View style={s.list}>
        {rows.map(row => (
          <HrmsListCard
            key={row.id}
            title={`${text(row.partyName)} · ${text(row.note)}`}
            subtitle={`${text(row.docNo)} · ${dateLabel(text(row.docDate))}`}
            meta={money(Number(row.net))}
            badge={text(row.status)}
            icon="receipt-outline"
            onPress={() => setSelected(row)}
          />
        ))}
        {!rows.length ? <Empty text="No payslips yet." /> : null}
      </View>
    </> : <>
      <ErrorNotice message={(people.error || advances.error) ? messageOf(people.error || advances.error) : null} retry={reload} />
      {advances.isLoading || people.isLoading ? <Loading /> : null}
      <Text style={s.historyTitle}>Advance history</Text>
      <View style={s.list}>
        {advanceRows.map(row => (
          <HrmsListCard
            key={row.id}
            title={text(row.partyName)}
            subtitle={`${dateLabel(text(row.docDate))} · ${titleCase(text(row.mode) || "cash")}`}
            meta={money(Number(row.net || row.amount))}
            badge={text(row.status)}
            icon="wallet"
          />
        ))}
        {!advanceRows.length ? <Empty text="No advances yet." /> : null}
      </View>
    </>}
  </Screen>;
}

function Line({ label, value }: { label: string; value: string }) {
  return <View style={s.line}>
    <Text style={s.lineLabel}>{label}</Text>
    <Text style={s.lineValue}>{value}</Text>
  </View>;
}

const s = StyleSheet.create({
  darkCard: {
    backgroundColor: colors.secondary,
    gap: 8,
  },
  darkTitle: { fontSize: 28, fontWeight: "700", color: "#FFFFFF" },
  darkMeta: { fontSize: 13, color: "#C9CDD6", fontWeight: "600" },
  list: { gap: 10 },
  historyTitle: { fontSize: 18, fontWeight: "700", color: hrms.ink, marginTop: 8, marginBottom: 4 },
  section: { fontSize: 14, fontWeight: "700", color: hrms.ink, marginBottom: 6 },
  line: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: hrms.border },
  lineLabel: { fontSize: 14, color: hrms.muted },
  lineValue: { fontSize: 14, fontWeight: "700", color: hrms.ink },
  netRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 12 },
  netLabel: { fontSize: 16, fontWeight: "700", color: hrms.ink },
  netValue: { fontSize: 18, fontWeight: "700", color: colors.primary },
});
