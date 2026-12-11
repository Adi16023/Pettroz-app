import React, { useEffect, useState } from "react";
import { View, StyleSheet } from "react-native";
import { messageOf, scoped } from "../../core/api";
import { dateLabel, today } from "../../core/format";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { Button, Empty, ErrorNotice, Loading, Screen } from "../../ui";
import {
  HrmsCta, HrmsListCard, HrmsPageHeader, HrmsProgressRing, HrmsQuickGrid, HrmsSegmented, HrmsSoftCard,
} from "../../ui/hrms-chrome";
import { Text } from "../../ui/typography";
import { colors } from "../../ui/theme";
import { hrms } from "../../ui/hrms-theme";
import { leaveBalance } from "./attendance-calculations";
import { confirmAction, Editor, field, object, options, text, titleCase, useNestedDismiss, type RecordData } from "./shared";
import { isReadOnly, leaveBody } from "./model";
import { useAttendanceNav } from "./attendance-nav";

const crewOnly = (row: RecordData) => row.role === "staff" || row.role === "manager";
type ViewMode = "hub" | "apply" | "approvals" | "history" | "balances" | "detail";

export function LeaveHub() {
  const { user, outletId } = useSession();
  const people = useResource<RecordData[]>(outletId ? scoped("/api/parties", outletId) : null);
  const leave = useResource<RecordData[]>(outletId ? scoped("/api/documents?kind=adjustment&category=leave", outletId) : null);
  const dealer = useResource<RecordData>(outletId ? scoped("/api/dealer", outletId) : "/api/dealer");
  const write = useWrite();
  const [view, setView] = useState<ViewMode>("hub");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<RecordData | null>(null);
  const intent = useAttendanceNav(s => s.intent);
  const clearIntent = useAttendanceNav(s => s.clearIntent);
  const [seenIntent, setSeenIntent] = useState<string | null>(null);
  if (intent !== seenIntent) {
    setSeenIntent(intent);
    if (intent === "create-leave" && !isReadOnly(user?.role)) setView("apply");
  }
  useEffect(() => {
    if (intent === "create-leave" && !isReadOnly(user?.role)) clearIntent();
  }, [intent, clearIntent, user?.role]);
  const dismissNested = () => {
    setSelected(null);
    setView("hub");
  };
  useNestedDismiss(view !== "hub" && view !== "apply", dismissNested);
  const entitlementRaw = object(object(object(object(dealer.data?.prefs).attendance).leave).fields)["Annual entitlement (days)"];
  const entitlement = Number(Array.isArray(entitlementRaw) ? entitlementRaw[0] : entitlementRaw) || 12;
  const year = today().slice(0, 4);
  const rows = leave.data ?? [];
  const crew = (people.data ?? []).filter(crewOnly);
  const pending = rows.filter(row => row.status === "pending");
  const upcoming = rows.filter(row => text(row.docDate) >= today()).slice(0, 5);
  const staffBalances = (people.data ?? []).filter(p => p.role === "staff").map(person => ({
    person,
    balance: leaveBalance(person.id!, year, rows, entitlement),
  }));
  const teamRemaining = staffBalances.reduce((sum, item) => sum + item.balance.remaining, 0);
  const teamEntitlement = staffBalances.reduce((sum, item) => sum + item.balance.entitlement, 0) || entitlement;
  const usedRatio = teamEntitlement ? 1 - teamRemaining / teamEntitlement : 0;
  const reload = () => { void people.refetch(); void leave.refetch(); void dealer.refetch(); };
  const error = people.error || leave.error || dealer.error || write.error;

  if (view === "apply") {
    return <Editor
      title="Apply for Leave"
      initial={{ reference: "Casual Leave", docDate: today(), dueDate: today(), partyId: "", note: "" }}
      fields={[
        field("partyId", "Employee", { required: true, options: [{ value: "", label: "Choose employee" }, ...crew.map(p => ({ value: p.id!, label: text(p.name) }))] }),
        field("reference", "Leave type", { options: options(["Casual Leave", "Sick Leave", "Annual Leave", "Maternity Leave", "Paternity Leave", "Compensatory Off", "Unpaid Leave"]) }),
        field("docDate", "From", { kind: "date", required: true }),
        field("dueDate", "To", { kind: "date", required: true }),
        field("note", "Reason", { kind: "multiline", required: true }),
      ]}
      busy={write.busy}
      error={write.error}
      onClose={() => { setView("hub"); write.clearError(); }}
      onSave={async draft => {
        await write.save("/api/documents", leaveBody(draft, outletId!));
        setView("hub");
        reload();
      }}
    />;
  }

  if (view === "detail" && selected) {
    return <Screen title="" showHeading={false}>
      <HrmsPageHeader title="Leave Details" />
      <HrmsSoftCard style={s.banner}>
        <Text style={s.bannerTitle}>{text(selected.reference)}</Text>
        <Text style={s.bannerMeta}>{text(selected.partyName)} · {text(selected.amount)} days</Text>
        <View style={[s.badge, selected.status === "approved" ? s.badgeOk : selected.status === "pending" ? s.badgeWarn : s.badgeMute]}>
          <Text style={s.badgeText}>{titleCase(text(selected.status))}</Text>
        </View>
      </HrmsSoftCard>
      <HrmsSoftCard>
        <Row label="Employee" value={text(selected.partyName)} />
        <Row label="Duration" value={`${dateLabel(text(selected.docDate))} – ${dateLabel(text(selected.dueDate))}`} />
        <Row label="Total days" value={String(selected.amount)} />
        <Row label="Reason" value={text(selected.note)} />
      </HrmsSoftCard>
      {selected.status === "pending" ? <>
        <ErrorNotice message={write.error} />
        <HrmsCta title="Approve" busy={write.busy} onPress={() => confirmAction("Approve leave?", "The decision will be recorded.", () => {
          void write.save(`/api/documents/${selected.id}`, { status: "approved" }, "PATCH").then(() => { setView("hub"); setSelected(null); reload(); });
        }, false)} />
        <HrmsCta title="Reject" variant="secondary" busy={write.busy} onPress={() => confirmAction("Reject leave?", "The decision will be recorded.", () => {
          void write.save(`/api/documents/${selected.id}`, { status: "rejected" }, "PATCH").then(() => { setView("hub"); setSelected(null); reload(); });
        })} />
      </> : null}
    </Screen>;
  }

  if (view === "balances") {
    return <Screen title="" showHeading={false} refreshing={people.isRefetching || leave.isRefetching} onRefresh={reload}>
      <HrmsPageHeader title="Leave Balance" subtitle={`${year} entitlement`} />
      <HrmsSoftCard style={s.banner}>
        <View style={s.bannerRow}>
          <View style={s.flex}>
            <Text style={s.bannerMeta}>Team leave remaining</Text>
            <Text style={s.bannerTitle}>{teamRemaining} / {teamEntitlement} days</Text>
          </View>
          <HrmsProgressRing progress={1 - usedRatio} label={`${Math.round((1 - usedRatio) * 100)}%`} color={colors.success} />
        </View>
      </HrmsSoftCard>
      <View style={s.list}>
        {staffBalances.map(({ person, balance }) => (
          <HrmsSoftCard key={person.id}>
            <Text style={s.rowTitle}>{text(person.name)}</Text>
            <Text style={s.rowMeta}>{balance.remaining} of {balance.entitlement} remaining · {balance.used} used</Text>
            <View style={s.barTrack}><View style={[s.barFill, { width: `${balance.entitlement ? Math.min(100, (balance.remaining / balance.entitlement) * 100) : 0}%` }]} /></View>
          </HrmsSoftCard>
        ))}
        {!staffBalances.length ? <Empty text="No staff balances yet." /> : null}
      </View>
    </Screen>;
  }

  const listRows = (view === "approvals" ? pending : rows)
    .filter(row => filter === "all" || text(row.status) === filter)
    .sort((a, b) => text(b.docDate).localeCompare(text(a.docDate)));

  if (view === "approvals" || view === "history") {
    return <Screen title="" showHeading={false} refreshing={leave.isRefetching} onRefresh={reload}>
      <HrmsPageHeader
        title={view === "approvals" ? "Approvals" : "Leave History"}
        subtitle={view === "approvals" ? `${pending.length} pending` : "All leave requests"}
        action={undefined}
      />
      {view === "history" ? <HrmsSegmented
        value={filter}
        options={[
          { value: "all", label: "All" },
          { value: "approved", label: "Approved" },
          { value: "pending", label: "Pending" },
          { value: "rejected", label: "Cancelled" },
        ]}
        onChange={setFilter}
      /> : null}
      <ErrorNotice message={error ? messageOf(error) : null} retry={reload} />
      <View style={s.list}>
        {listRows.map(row => (
          <HrmsListCard
            key={row.id}
            title={`${text(row.partyName)} · ${text(row.reference)}`}
            subtitle={`${dateLabel(text(row.docDate))} – ${dateLabel(text(row.dueDate))} · ${text(row.amount)} days`}
            badge={text(row.status)}
            avatarText={text(row.partyName)}
            onPress={() => { setSelected(row); setView("detail"); }}
          />
        ))}
        {!listRows.length ? <Empty text={view === "approvals" ? "No pending approvals." : "No leave requests."} /> : null}
      </View>
    </Screen>;
  }

  return <Screen title="" showHeading={false} refreshing={leave.isRefetching || people.isRefetching} onRefresh={reload}>
    <HrmsPageHeader
      title="Leave"
      subtitle="Requests, balances and approvals"
      action={!isReadOnly(user?.role) ? <Button title="History" variant="secondary" onPress={() => { setFilter("all"); setView("history"); }} /> : undefined}
    />
    <HrmsSoftCard style={s.banner}>
      <View style={s.bannerRow}>
        <View style={s.flex}>
          <Text style={s.bannerMeta}>Available leave (team)</Text>
          <Text style={s.bannerTitle}>{teamRemaining} days of {teamEntitlement}</Text>
        </View>
        <HrmsProgressRing progress={1 - usedRatio} label={`${Math.round((1 - usedRatio) * 100)}%`} color={colors.primary} />
      </View>
      {!isReadOnly(user?.role) ? <HrmsCta title="Apply for Leave" onPress={() => setView("apply")} /> : null}
    </HrmsSoftCard>

    <HrmsQuickGrid items={[
      { key: "balances", label: "Leave Balance", icon: "wallet", onPress: () => setView("balances") },
      { key: "history", label: "My Leaves", icon: "clipboard-list", onPress: () => { setFilter("all"); setView("history"); } },
      { key: "approvals", label: "Approvals", icon: "user-check", onPress: () => setView("approvals") },
      { key: "apply", label: "Apply", icon: "calendar-days", onPress: () => setView("apply") },
    ]} />

    <ErrorNotice message={error ? messageOf(error) : null} retry={reload} />
    <View style={s.sectionHead}>
      <Text style={s.sectionTitle}>Upcoming leaves</Text>
      <Button title="View all" variant="secondary" onPress={() => { setFilter("all"); setView("history"); }} />
    </View>
    {people.isLoading || leave.isLoading ? <Loading /> : null}
    <View style={s.list}>
      {upcoming.map(row => (
        <HrmsListCard
          key={row.id}
          title={text(row.reference)}
          subtitle={`${text(row.partyName)} · ${dateLabel(text(row.docDate))} – ${dateLabel(text(row.dueDate))}`}
          badge={text(row.status)}
          icon="calendar-days"
          onPress={() => { setSelected(row); setView("detail"); }}
        />
      ))}
      {!upcoming.length ? <Empty text="No upcoming leave." /> : null}
    </View>
  </Screen>;
}

function Row({ label, value }: { label: string; value: string }) {
  return <View style={s.detailRow}>
    <Text style={s.detailLabel}>{label}</Text>
    <Text style={s.detailValue}>{value}</Text>
  </View>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  banner: { gap: 16 },
  bannerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  bannerTitle: { fontSize: 22, fontWeight: "700", color: hrms.ink, marginTop: 4 },
  bannerMeta: { fontSize: 13, color: hrms.muted, fontWeight: "600" },
  list: { gap: 10 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  sectionTitle: { fontSize: 18, fontWeight: "700", color: hrms.ink },
  rowTitle: { fontSize: 15, fontWeight: "700", color: hrms.ink },
  rowMeta: { fontSize: 13, color: hrms.muted, marginTop: 4, marginBottom: 10 },
  barTrack: { height: 8, borderRadius: 999, backgroundColor: hrms.iconWash, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 999, backgroundColor: colors.primary },
  badge: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, marginTop: 8 },
  badgeOk: { backgroundColor: "#E7F6EC" },
  badgeWarn: { backgroundColor: "#FFF4E5" },
  badgeMute: { backgroundColor: hrms.iconWash },
  badgeText: { fontSize: 12, fontWeight: "700", color: hrms.ink },
  detailRow: { gap: 4, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: hrms.border },
  detailLabel: { fontSize: 12, color: hrms.muted, fontWeight: "600" },
  detailValue: { fontSize: 15, color: hrms.ink, fontWeight: "600" },
});
