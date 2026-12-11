import React, { useId, useLayoutEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, type IconName } from "./icon";
import { Text, TextInput } from "./typography";
import { colors, surface } from "./theme";
import { dateLabel, money, today } from "../core/format";
import { RANGE_OPTIONS, rangeBounds, type RangeKey } from "../core/date-range";
import { DateField } from "./date-field";
import type { StampTone } from "./charts";
import { Stamp } from "./charts";
import { FilterButton, QueryFilterChrome, StandaloneFilter, useQueryToolbar, useRegisterFilter } from "./query-toolbar";

export { DateField } from "./date-field";

function SearchField({ value, onChangeText, placeholder = "Search" }: {
  value: string; onChangeText: (value: string) => void; placeholder?: string;
}) {
  const [focused, setFocused] = useState(false);
  return <View style={[d.search, focused && d.searchFocused]}>
    <Icon name="search" size={18} color={focused ? colors.primary : colors.muted} />
    <TextInput
      accessibilityLabel={placeholder}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      value={value}
      onChangeText={onChangeText}
      autoCapitalize="none"
      autoCorrect={false}
      returnKeyType="search"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={d.searchInput}
    />
    {value ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => onChangeText("")} style={d.searchClear}>
      <Icon name="close" size={16} color={colors.muted} />
    </Pressable> : null}
  </View>;
}

export function DeskSearch({ value, onChangeText, placeholder = "Search" }: {
  value: string; onChangeText: (value: string) => void; placeholder?: string;
}) {
  const toolbar = useQueryToolbar();
  const id = useId();
  const registerSearch = toolbar?.registerSearch;
  const unregisterSearch = toolbar?.unregisterSearch;
  useLayoutEffect(() => {
    if (!registerSearch || !unregisterSearch) return;
    registerSearch(id);
    return () => unregisterSearch(id);
  }, [id, registerSearch, unregisterSearch]);

  const field = <SearchField value={value} onChangeText={onChangeText} placeholder={placeholder} />;
  if (!toolbar || (toolbar.searches[0] && toolbar.searches[0] !== id)) return field;
  const anchor = !toolbar.searches[0] || toolbar.searches[0] === id;
  const count = toolbar.filters.filter(group => group.value !== group.defaultValue).length;
  if (!anchor) return field;
  return <View style={d.queryStack}>
    <View style={d.queryRow}>
      <View style={d.flex}>{field}</View>
      {toolbar.filters.length ? <FilterButton count={count} onPress={() => toolbar.setOpen(true)} /> : null}
    </View>
    {toolbar.filters.length ? <QueryFilterChrome /> : null}
  </View>;
}

/** Registers a filter group. The query toolbar shows the filter icon, drawer, and applied badges. */
export function FilterDate({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const { toolbar } = useRegisterFilter({
    label,
    value,
    defaultValue: "",
    kind: "date",
    options: [{ value: value || "", label: value ? dateLabel(`${value}T12:00:00`) : "Any date" }],
    onChange,
  });
  if (toolbar) return null;
  return <DateField label={label} value={value} allowEmpty onChange={onChange} />;
}

export function FilterChips({ value, options, onChange, label }: {
  value: string; options: { label: string; value: string }[]; onChange: (value: string) => void; label?: string;
}) {
  const { toolbar, id } = useRegisterFilter({ label, value, options, onChange });
  if (!toolbar) return <StandaloneFilter label={label} value={value} options={options} onChange={onChange} />;
  if (toolbar.searches.length > 0) return null;
  if (toolbar.filters[0] && toolbar.filters[0].id !== id) return null;
  return <QueryFilterChrome standalone />;
}

export function DateRangeBar({ range, from, to, onRange, onFrom, onTo }: {
  range: RangeKey; from: string; to: string;
  onRange: (value: RangeKey) => void; onFrom: (value: string) => void; onTo: (value: string) => void;
}) {
  const options = RANGE_OPTIONS.map(item => ({ label: item.label, value: item.id }));
  const { toolbar, id } = useRegisterFilter({
    label: "Period",
    value: range,
    options,
    onChange: value => onRange(value as RangeKey),
    defaultValue: options[0]?.value,
    alwaysBadge: true,
  });
  const host = toolbar && toolbar.searches.length === 0 && (!toolbar.filters[0] || toolbar.filters[0].id === id);
  return <View style={d.range}>
    {!toolbar ? <StandaloneFilter label="Period" value={range} options={options} defaultValue={options[0]?.value} alwaysBadge onChange={value => onRange(value as RangeKey)} /> : null}
    {host ? <QueryFilterChrome standalone /> : null}
    {range === "custom" ? <View style={d.custom}>
      <DateField label="From" value={from} onChange={onFrom} />
      <DateField label="To" value={to} onChange={onTo} />
    </View> : <Text style={d.rangeHint}>{dateLabel(`${from}T12:00:00`)}{from !== to ? ` – ${dateLabel(`${to}T12:00:00`)}` : ""}</Text>}
  </View>;
}

export function useDateRange(initial: RangeKey = "today") {
  const [range, setRange] = useState<RangeKey>(initial);
  const [customFrom, setCustomFrom] = useState(today());
  const [customTo, setCustomTo] = useState(today());
  const bounds = rangeBounds(range, customFrom, customTo);
  return { range, setRange, customFrom, setCustomFrom, customTo, setCustomTo, from: bounds.from, to: bounds.to };
}

export function DeskRow({ title, subtitle, meta, amount, badge, badgeTone, badgeAccessory, onPress, children }: {
  title: string; subtitle?: string; meta?: string; amount?: string; badge?: string; badgeTone?: StampTone;
  badgeAccessory?: React.ReactNode; onPress?: () => void; children?: React.ReactNode;
}) {
  const body = <>
    <View style={d.rowMain}>
      <View style={d.flex}>
        <Text style={d.rowTitle} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text style={d.rowSub} numberOfLines={2}>{subtitle}</Text> : null}
        {meta ? <Text style={d.rowMeta} numberOfLines={1}>{meta}</Text> : null}
      </View>
      <View style={d.rowSide}>
        {amount ? <Text style={d.amount}>{amount}</Text> : null}
        {badge || badgeAccessory ? <View style={d.rowBadges}>
          {badge ? badgeTone ? <Stamp label={badge} tone={badgeTone} /> : <View style={d.badge}><Text style={d.badgeText}>{badge.replace(/_/g, " ")}</Text></View> : null}
          {badgeAccessory}
        </View> : null}
      </View>
      {onPress ? <Icon name="chevron-forward" size={18} color={colors.muted} /> : null}
    </View>
    {children}
  </>;
  return onPress
    ? <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [d.row, pressed && d.pressed]}>{body}</Pressable>
    : <View style={d.row}>{body}</View>;
}

export function SummaryList({ rows, footer }: { rows: { label: string; value: string; strong?: boolean }[]; footer?: { label: string; value: string } }) {
  return <View style={d.summary}>
    {rows.map(row => <View key={row.label} style={d.summaryRow}>
      <Text style={[d.summaryLabel, row.strong && d.strong]}>{row.label}</Text>
      <Text style={[d.summaryValue, row.strong && d.strong]}>{row.value}</Text>
    </View>)}
    {footer ? <View style={[d.summaryRow, d.summaryFoot]}>
      <Text style={d.strong}>{footer.label}</Text>
      <Text style={d.strong}>{footer.value}</Text>
    </View> : null}
  </View>;
}

export function InfoRows({ rows }: { rows: { label: string; value?: string | number | null }[] }) {
  return <View style={d.info}>
    {rows.filter(row => row.value != null && row.value !== "").map(row => <View key={row.label} style={d.infoRow}>
      <Text style={d.infoLabel}>{row.label}</Text>
      <Text selectable style={d.infoValue}>{String(row.value)}</Text>
    </View>)}
  </View>;
}

export function ActionPills({ actions }: { actions: { label: string; onPress: () => void; tone?: "primary" | "secondary" | "danger"; disabled?: boolean }[] }) {
  return <View style={d.pills}>{actions.map(action =>
    <Pressable key={action.label} accessibilityRole="button" disabled={action.disabled} onPress={action.onPress}
      style={({ pressed }) => [d.pill, action.tone === "secondary" && d.pillSecondary, action.tone === "danger" && d.pillDanger, action.disabled && d.pressed, pressed && d.pressed]}>
      <Text style={[d.pillText, action.tone === "secondary" && d.pillTextSecondary]}>{action.label}</Text>
    </Pressable>)}</View>;
}

export function QuickActions({ items, title = "Quick actions" }: { items: { label: string; icon: IconName; onPress: () => void }[]; title?: string }) {
  if (!items.length) return null;
  return <View style={d.quickSection}>
    <Text style={d.quickTitle}>{title}</Text>
    <View style={d.quick}>{items.map(item =>
      <Pressable key={item.label} accessibilityRole="button" accessibilityLabel={item.label} onPress={item.onPress} style={({ pressed }) => [d.quickItem, pressed && d.pressed]}>
        <View style={d.quickIcon}><Icon name={item.icon} size={20} color={colors.primary} /></View>
        <Text style={d.quickLabel} numberOfLines={2}>{item.label}</Text>
      </Pressable>)}</View>
  </View>;
}

export function DeskCard({ title, hint, aside, children }: { title?: string; hint?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return <View style={d.card}>
    {title || hint || aside ? <View style={d.cardHead}>
      <View style={d.flex}>{title ? <Text style={d.cardTitle}>{title}</Text> : null}{hint ? <Text style={d.cardHint}>{hint}</Text> : null}</View>
      {aside}
    </View> : null}
    {children}
  </View>;
}

export function MoneyText({ value }: { value: number }) {
  return <Text style={d.amount}>{money(value)}</Text>;
}

export function QtyStepper({ label, value, onChange, hint, accessory }: {
  label: string; value: string; onChange: (value: string) => void; hint?: string; accessory?: React.ReactNode;
}) {
  const count = Math.max(0, Math.floor(Number(value) || 0));
  return <View style={d.qty}>
    {accessory}
    <View style={d.flex}>
      <Text style={d.rowTitle}>{label}</Text>
      {hint ? <Text style={d.rowSub}>{hint}</Text> : null}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${label}`} onPress={() => onChange(String(Math.max(0, count - 1)))} style={d.step}>
      <Text style={d.qtyBtn}>−</Text>
    </Pressable>
    <TextInput
      accessibilityLabel={label}
      keyboardType="number-pad"
      value={value}
      onChangeText={text => onChange(text.replace(/[^\d]/g, ""))}
      style={d.qtyInput}
    />
    <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${label}`} onPress={() => onChange(String(count + 1))} style={d.step}>
      <Text style={d.qtyBtn}>+</Text>
    </Pressable>
  </View>;
}

const d = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  queryStack: { gap: 8 },
  queryRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  search: { flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, minHeight: 48 },
  searchFocused: { borderColor: colors.primary },
  searchInput: { flex: 1, minHeight: 44, fontSize: 16, color: colors.ink, paddingVertical: 8 },
  searchClear: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  filterBlock: { gap: 6 },
  filterSelect: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  filterApplied: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  filterValue: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.ink },
  filterHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  filterList: { maxHeight: 360 },
  filterOption: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterOptionText: { flex: 1, fontSize: 15, color: colors.ink },
  filterOptionActive: { color: colors.primary, fontWeight: "700" },
  segmented: { flexDirection: "row", backgroundColor: colors.subtle, borderRadius: 12, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  segmentActive: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  segmentText: { fontSize: 13, fontWeight: "600", color: colors.muted },
  segmentTextActive: { color: colors.ink },
  field: { gap: 7 },
  fieldLabel: { fontSize: 14, fontWeight: "500", color: colors.ink },
  step: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  dateValue: { minHeight: 48, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  dateText: { fontSize: 15, fontWeight: "600", color: colors.ink },
  modal: { flex: 1, justifyContent: "flex-end", backgroundColor: "#1a1c2966" },
  scrim: { flex: 1 },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 18, paddingBottom: 32, gap: 12 },
  calHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  calTitleRow: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  calPick: { minHeight: 36, borderRadius: 10, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.subtle },
  calPickOn: { backgroundColor: colors.primaryLight },
  calPickTextOn: { color: colors.primary },
  calTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  pickCell: { width: "33.33%", height: 48, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  week: { flexDirection: "row" },
  weekDay: { width: "14.28%", textAlign: "center", color: colors.muted, fontSize: 12, fontWeight: "600" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  day: { width: "14.28%", height: 40, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  dayActive: { backgroundColor: colors.primary },
  dayToday: { borderWidth: 1, borderColor: colors.primary },
  dayText: { fontSize: 14, fontWeight: "600", color: colors.ink },
  dayTextActive: { color: "#fff" },
  calActions: { flexDirection: "row", justifyContent: "space-between", paddingTop: 4 },
  link: { color: colors.primary, fontWeight: "700", fontSize: 14 },
  range: { gap: 8 },
  custom: { gap: 10 },
  rangeHint: { fontSize: 13, color: colors.muted, fontWeight: "500" },
  row: { ...surface, padding: 14, gap: 8 },
  rowMain: { flexDirection: "row", alignItems: "center", gap: 10 },
  rowTitle: { fontSize: 16, fontWeight: "600", color: colors.ink },
  rowSub: { fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 2 },
  rowMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  rowSide: { alignItems: "flex-end", gap: 6, maxWidth: "42%" },
  rowBadges: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", gap: 6 },
  amount: { fontSize: 15, fontWeight: "700", color: colors.ink },
  badge: { borderRadius: 999, backgroundColor: colors.subtle, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { fontSize: 11, fontWeight: "600", color: colors.ink, textTransform: "capitalize" },
  pressed: { opacity: 0.75 },
  summary: { gap: 8 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  summaryLabel: { fontSize: 14, color: colors.muted, flex: 1 },
  summaryValue: { fontSize: 14, fontWeight: "600", color: colors.ink },
  summaryFoot: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 8, marginTop: 4 },
  strong: { fontWeight: "700", color: colors.ink, fontSize: 15 },
  info: { gap: 10 },
  infoRow: { gap: 2 },
  infoLabel: { fontSize: 12, fontWeight: "600", color: colors.muted },
  infoValue: { fontSize: 15, color: colors.ink },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { minHeight: 40, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.primary, justifyContent: "center" },
  pillSecondary: { backgroundColor: colors.secondary },
  pillDanger: { backgroundColor: colors.danger },
  pillText: { color: "#fff", fontWeight: "600", fontSize: 14 },
  pillTextSecondary: { color: colors.secondaryForeground },
  quickSection: { gap: 8 },
  quickTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  quick: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quickItem: { width: "23%", minWidth: 72, flexGrow: 1, alignItems: "center", gap: 6, paddingVertical: 8 },
  quickIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  quickLabel: { fontSize: 11, lineHeight: 14, textAlign: "center", color: colors.ink, fontWeight: "600" },
  card: { ...surface, padding: 16, gap: 12 },
  cardHead: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  cardHint: { fontSize: 12, color: colors.muted, marginTop: 2 },
  qty: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48 },
  qtyBtn: { fontSize: 20, fontWeight: "700", color: colors.ink, lineHeight: 22 },
  qtyInput: { width: 56, minHeight: 40, borderWidth: 1, borderColor: colors.border, borderRadius: 10, textAlign: "center", fontSize: 16, color: colors.ink, backgroundColor: colors.surface },
});
