import React, { useEffect, useState } from "react";
import {
  ActivityIndicator, Animated, Image, KeyboardAvoidingView, Modal, Platform, Pressable,
  RefreshControl, ScrollView, StyleSheet, View,
  type TextInputProps, type StyleProp, type ViewStyle,
} from "react-native";
import { Icon, type IconName } from "./icon";
import { Stamp, type StampTone } from "./charts";
import { Text, TextInput } from "./typography";
import { colors, surface } from "./theme";
import { QueryToolbarProvider } from "./query-toolbar";
import { SheetModal } from "./sheet-modal";
import { hrms } from "./hrms-theme";
import type { DenominationMeta } from "../core/denominations";
export { colors } from "./theme";
export { SheetModal } from "./sheet-modal";
export { hrms, hrmsSurface } from "./hrms-theme";
export {
  HrmsCta, HrmsListCard, HrmsPageHeader, HrmsProgressRing, HrmsQuickGrid, HrmsSearch, HrmsSegmented,
  HrmsSoftCard, HrmsStatRow, HrmsStatusChip, HrmsStatusDot, HrmsSummaryCard, HrmsTimeline, HrmsWeekStrip,
} from "./hrms-chrome";
export { ChartCard, HorizontalBars, KpiCard, KpiGrid, MoneyBars, Stamp, TankGauges, productColor } from "./charts";
export {
  ActionPills, DateField, DateRangeBar, DeskCard, DeskRow, DeskSearch, FilterChips, FilterDate, InfoRows,
  QtyStepper, QuickActions, SummaryList, useDateRange,
} from "./desk";
export { DateTimeField, TimeField } from "./time-field";
export type { BarItem, KpiWash, StampTone } from "./charts";

export function Screen({ title, subtitle, action, children, refreshing, onRefresh, showHeading = true }: {
  title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode;
  refreshing?: boolean; onRefresh?: () => void; showHeading?: boolean;
}) {
  return <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.screen}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined}>
      {showHeading ? <View style={s.heading}><View style={s.flex}><Text accessibilityRole="header" style={s.title}>{title}</Text>{subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}</View>{action}</View> : null}
      <QueryToolbarProvider>{children}</QueryToolbarProvider>
    </ScrollView>
  </KeyboardAvoidingView>;
}
export function Section({ title, children, style }: { title?: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.section, style]}>{title ? <Text style={s.sectionTitle}>{title}</Text> : null}{children}</View>;
}
export function Row({ children }: { children: React.ReactNode }) { return <View style={s.row}>{children}</View>; }
export function Label({ children, muted = false }: { children: React.ReactNode; muted?: boolean }) { return <Text style={muted ? s.subtitle : s.body}>{children}</Text>; }
export function Button({ title, onPress, busy, disabled, variant = "primary" }: {
  title: string; onPress: () => void; busy?: boolean; disabled?: boolean; variant?: "primary" | "secondary" | "danger";
}) {
  const labelColor = variant === "secondary" ? colors.secondaryForeground : "#FFFFFF";
  // Do not set Pressable `disabled` while busy — RN stops ActivityIndicator animation on disabled pressables.
  const blocked = Boolean(disabled) || Boolean(busy);
  return <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled: blocked, busy: Boolean(busy) }}
    disabled={Boolean(disabled) && !busy}
    onPress={() => { if (blocked) return; onPress(); }}
    style={({ pressed }) => [
      s.button,
      variant === "secondary" && s.secondary,
      variant === "danger" && s.danger,
      disabled && !busy && s.disabled,
      pressed && !blocked && s.pressed,
    ]}
  >
    {busy ? <ActivityIndicator size="small" color={labelColor} /> : null}
    <Text style={[s.buttonText, { color: labelColor }]}>{title}</Text>
  </Pressable>;
}

/** Web-parity leave confirm for shift entry: Discard / Save changes. */
export function SaveShiftDialog({
  open,
  busy = false,
  onClose,
  onDiscard,
  onSave,
}: {
  open: boolean;
  busy?: boolean;
  onClose: () => void;
  onDiscard: () => void;
  onSave: () => void;
}) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={busy ? undefined : onClose}>
      <View style={s.saveShiftOverlay}>
        <Pressable style={s.saveShiftScrim} accessibilityLabel="Close" disabled={busy} onPress={onClose} />
        <View style={s.saveShiftCard} accessibilityViewIsModal>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            disabled={busy}
            hitSlop={8}
            onPress={onClose}
            style={({ pressed }) => [s.saveShiftClose, pressed && !busy ? s.pressed : null, busy ? s.disabled : null]}
          >
            <Icon name="close" size={18} color={colors.muted} />
          </Pressable>
          <Text style={s.saveShiftTitle}>Save this shift?</Text>
          <Text style={s.saveShiftBody}>You have changes that are not saved yet.</Text>
          <View style={s.saveShiftActions}>
            <Button title="Discard" variant="secondary" disabled={busy} onPress={onDiscard} />
            <Button title="Save changes" busy={busy} disabled={busy} onPress={onSave} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function Field({ label, icon, trailing, error, onFocus, onBlur, ...props }: TextInputProps & {
  label: string; icon?: React.ComponentProps<typeof Icon>["name"]; trailing?: React.ReactNode; error?: string | null;
}) {
  const [focused, setFocused] = useState(false);
  return <View style={s.field}><Text style={s.fieldLabel}>{label}</Text><View><TextInput
    accessibilityLabel={label} accessibilityHint={error ?? undefined} placeholderTextColor={colors.muted} autoCapitalize="sentences" {...props}
    onFocus={event => { setFocused(true); onFocus?.(event); }}
    onBlur={event => { setFocused(false); onBlur?.(event); }}
    style={[s.input, icon && { paddingLeft: 40 }, !!trailing && { paddingRight: 48 }, props.multiline && { minHeight: 90, textAlignVertical: "top" }, props.editable === false && { backgroundColor: colors.background, color: colors.muted }, focused && { borderColor: colors.primary }, error && { borderColor: colors.danger }, props.style]} />
    {icon ? <View pointerEvents="none" style={s.fieldIcon}><Icon name={icon} size={16} color={colors.muted} /></View> : null}
    {trailing ? <View style={s.fieldTrailing}>{trailing}</View> : null}
  </View>{error ? <Text style={s.fieldError}>{error}</Text> : null}</View>;
}
export function Picker({ label, value, options, onChange, disabled, compact }: {
  label: string;
  value: string;
  options: { label: string; value: string; icon?: IconName; iconColor?: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = options.find(item => item.value === value);
  return <View style={[s.field, compact && s.fieldCompact]}>{!compact ? <Text style={s.fieldLabel}>{label}</Text> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={() => setOpen(true)} style={[s.input, s.picker, compact && s.pickerCompact, disabled && s.disabled]}>
      {selected?.icon ? <Icon name={selected.icon} size={compact ? 14 : 16} color={selected.iconColor ?? colors.ink} /> : null}
      <Text style={[s.body, compact && s.pickerCompactText, s.flex]} numberOfLines={1}>{selected?.label ?? "Select..."}</Text>
      <Icon name="chevron-down" size={compact ? 14 : 16} color={colors.muted} />
    </Pressable>
    <SheetModal visible={open} onClose={() => setOpen(false)} closeLabel="Close options">
      <View style={s.sheet}>
        <Row><Text style={[s.sectionTitle, s.flex]}>{label}</Text><Button title="Done" variant="secondary" onPress={() => setOpen(false)} /></Row>
        {options.length > 8 ? <Field label="Search" value={search} onChangeText={setSearch} /> : null}
        <ScrollView keyboardShouldPersistTaps="handled">{options.filter(item => item.label.toLowerCase().includes(search.toLowerCase())).map(item =>
          <Pressable key={item.value} accessibilityRole="button" onPress={() => { onChange(item.value); setSearch(""); setOpen(false); }} style={s.option}>
            {item.icon ? <View style={[s.optionIcon, item.iconColor ? { backgroundColor: `${item.iconColor}22` } : null]}>
              <Icon name={item.icon} size={16} color={item.iconColor ?? colors.ink} />
            </View> : null}
            <Text style={[s.body, s.flex, item.value === value && { color: colors.primary, fontWeight: "700" }]}>{item.label}</Text>
            {item.value === value ? <Icon name="checkmark-circle" size={20} color={colors.primary} /> : null}
          </Pressable>)}</ScrollView>
      </View>
    </SheetModal>
  </View>;
}
/** Searchable vehicle select with optional create-from-search (web VehicleNumberSelect parity). */
export type CustomerOption = { id: string; name: string; phone: string; vehicle?: string };

/** Searchable optional customer picker with create-in-place (name + required mobile). */
export function SearchableCustomerSelect({
  label = "Customer (optional)",
  value,
  options,
  onChange,
  onCreate,
  disabled,
  compact,
  placeholder = "Walk-in / none",
}: {
  label?: string;
  value: string;
  options: CustomerOption[];
  onChange: (customer: CustomerOption | null) => void;
  onCreate: (input: { name: string; phone: string; vehicle?: string }) => Promise<CustomerOption>;
  disabled?: boolean;
  compact?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftPhone, setDraftPhone] = useState("");
  const [draftVehicle, setDraftVehicle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = options.find(item => item.id === value);
  const q = search.trim().toLowerCase();
  const visible = q
    ? options.filter(item => `${item.name} ${item.phone}`.toLowerCase().includes(q))
    : options;
  const canStartCreate = !!search.trim() && !options.some(item => item.name.trim().toLowerCase() === search.trim().toLowerCase());

  function closeAll() {
    setOpen(false);
    setCreating(false);
    setSearch("");
    setDraftName("");
    setDraftPhone("");
    setDraftVehicle("");
    setError(null);
  }

  async function submitCreate() {
    const name = draftName.trim();
    const phone = draftPhone.trim();
    if (!name) { setError("Customer name is required."); return; }
    if (!phone) { setError("Mobile number is required when adding a customer."); return; }
    setBusy(true); setError(null);
    try {
      const created = await onCreate({ name, phone, vehicle: draftVehicle.trim() || undefined });
      onChange(created);
      closeAll();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not add customer.");
    } finally { setBusy(false); }
  }

  return <View style={[s.field, compact && s.fieldCompact]}>
    {!compact ? <Text style={s.fieldLabel}>{label}</Text> : null}
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => { if (!disabled) setOpen(true); }}
      style={[s.input, s.picker, compact && s.pickerCompact, disabled && s.disabled]}
    >
      <Text style={[s.body, compact && s.pickerCompactText, s.flex, !selected && { color: colors.muted }]} numberOfLines={1}>
        {selected ? selected.name : placeholder}
      </Text>
      <Icon name="chevron-down" size={compact ? 14 : 16} color={colors.muted} />
    </Pressable>
    <SheetModal visible={open} onClose={closeAll} closeLabel="Close customer options">
        <View style={s.sheet}>
          {creating ? <>
            <Row>
              <Text style={[s.sectionTitle, s.flex]}>Add customer</Text>
              <Button title="Done" variant="secondary" disabled={busy} onPress={() => { setCreating(false); setError(null); }} />
            </Row>
            <ErrorNotice message={error} />
            <Field label="Customer name" value={draftName} onChangeText={setDraftName} />
            <Field label="Mobile *" value={draftPhone} keyboardType="phone-pad" onChangeText={setDraftPhone} />
            <Field label="Vehicle (optional)" value={draftVehicle} autoCapitalize="characters" onChangeText={setDraftVehicle} />
            <Button title={busy ? "Saving…" : "Save customer"} busy={busy} onPress={() => { void submitCreate(); }} />
          </> : <>
            <Row>
              <Text style={[s.sectionTitle, s.flex]}>{label}</Text>
              <Button title="Done" variant="secondary" onPress={closeAll} />
            </Row>
            <Field label="Search customer" value={search} onChangeText={setSearch} />
            <ScrollView keyboardShouldPersistTaps="handled">
              <Pressable accessibilityRole="button" onPress={() => { onChange(null); closeAll(); }} style={s.option}>
                <Text style={[s.body, s.flex, !value && { color: colors.primary, fontWeight: "700" }]}>No customer</Text>
                {!value ? <Icon name="checkmark-circle" size={20} color={colors.primary} /> : null}
              </Pressable>
              {visible.map(item => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => {
                    if (item.id === value) onChange(null);
                    else onChange(item);
                    closeAll();
                  }}
                  style={s.option}
                >
                  <View style={s.flex}>
                    <Text style={[s.body, item.id === value && { color: colors.primary, fontWeight: "700" }]}>{item.name}</Text>
                    {item.phone ? <Text style={s.subtitle}>{item.phone}{item.vehicle ? ` · ${item.vehicle}` : ""}</Text> : null}
                  </View>
                  {item.id === value ? <Icon name="checkmark-circle" size={20} color={colors.primary} /> : null}
                </Pressable>
              ))}
              {canStartCreate ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setDraftName(search.trim());
                    setDraftPhone("");
                    setDraftVehicle("");
                    setError(null);
                    setCreating(true);
                  }}
                  style={s.option}
                >
                  <Text style={[s.body, s.flex, { color: colors.primary, fontWeight: "600" }]}>
                    Add customer “{search.trim()}”
                  </Text>
                </Pressable>
              ) : null}
              {!visible.length && !canStartCreate ? (
                <Text style={s.subtitle}>{options.length ? "No customers match." : "No customers yet — type a name to add one."}</Text>
              ) : null}
            </ScrollView>
          </>}
        </View>
    </SheetModal>
  </View>;
}

export function VehicleNumberSelect({
  label = "Vehicle",
  value,
  options,
  onChange,
  onCreate,
  disabled,
  allowEmpty = true,
  placeholder = "Select vehicle",
}: {
  label?: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  onCreate?: (value: string) => void | Promise<void>;
  disabled?: boolean;
  allowEmpty?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const list = options.filter(Boolean);
  const q = search.trim().toUpperCase();
  const visible = q ? list.filter(item => item.toUpperCase().includes(q)) : list;
  const canCreate = Boolean(onCreate) && !!q && !list.some(item => item.toUpperCase() === q);
  async function create() {
    if (!onCreate || !q || busy) return;
    setBusy(true);
    try {
      await onCreate(q);
      onChange(q);
      setSearch("");
      setOpen(false);
    } finally { setBusy(false); }
  }
  return <View style={s.field}><Text style={s.fieldLabel}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={() => setOpen(true)}
      style={[s.input, s.picker, disabled && s.disabled]}>
      <Text style={[s.body, s.flex, !value && { color: colors.muted }]}>{value || placeholder}</Text>
      <Icon name="chevron-down" size={16} color={colors.muted} />
    </Pressable>
    <SheetModal visible={open} onClose={() => setOpen(false)} closeLabel="Close vehicle options">
        <View style={s.sheet}>
          <Row><Text style={[s.sectionTitle, s.flex]}>{label}</Text><Button title="Done" variant="secondary" onPress={() => setOpen(false)} /></Row>
          <Field label="Search vehicle" value={search} autoCapitalize="characters" onChangeText={setSearch} />
          <ScrollView keyboardShouldPersistTaps="handled">
            {allowEmpty ? <Pressable accessibilityRole="button" onPress={() => { onChange(""); setSearch(""); setOpen(false); }} style={s.option}>
              <Text style={[s.body, s.flex, !value && { color: colors.primary, fontWeight: "700" }]}>No vehicle</Text>
            </Pressable> : null}
            {visible.map(item => <Pressable key={item} accessibilityRole="button" onPress={() => { onChange(item); setSearch(""); setOpen(false); }} style={s.option}>
              <Text style={[s.body, s.flex, item === value && { color: colors.primary, fontWeight: "700" }]}>{item}</Text>
              {item === value ? <Icon name="checkmark-circle" size={20} color={colors.primary} /> : null}
            </Pressable>)}
            {canCreate ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => { void create(); }} style={s.option}>
              <Text style={[s.body, s.flex, { color: colors.primary, fontWeight: "600" }]}>{busy ? "Adding…" : `Add vehicle number “${q}”`}</Text>
            </Pressable> : null}
            {!visible.length && !canCreate ? <Text style={s.subtitle}>{list.length ? "No vehicle numbers match." : "No vehicles yet — type to add one."}</Text> : null}
          </ScrollView>
        </View>
    </SheetModal>
  </View>;
}
export function RecordCard({ title, subtitle, badge, badgeTone, onPress, children }: {
  title: string; subtitle?: string; badge?: string; badgeTone?: StampTone; onPress?: () => void; children?: React.ReactNode;
}) {
  const content = <><Row><View style={s.flex}><Text style={s.cardTitle}>{title}</Text>{subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}</View>{badge ? badgeTone ? <Stamp label={badge} tone={badgeTone} /> : <Badge label={badge} /> : null}{onPress ? <Icon name="chevron-forward" size={18} color={colors.muted} /> : null}</Row>{children}</>;
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.section, pressed && s.pressed]}>{content}</Pressable> : <View style={s.section}>{content}</View>;
}
export function Badge({ label }: { label: string }) { return <View style={s.badge}><Text style={s.badgeText}>{label.replace(/_/g, " ")}</Text></View>; }
export function Stat({ label, value, tone = "default" }: { label: string; value: string; tone?: "default" | "warning" | "danger" }) {
  return <View style={s.stat}><Text style={s.subtitle}>{label}</Text><Text selectable style={[s.statValue, tone === "danger" && { color: colors.danger }, tone === "warning" && { color: colors.warning }]}>{value}</Text></View>;
}
export function ErrorNotice({ message, retry }: { message: string | null | undefined; retry?: () => void }) {
  if (!message) return null;
  return <View accessibilityRole="alert" style={s.error}><Text style={s.errorText}>{message}</Text>{retry ? <Button title="Try again" onPress={retry} variant="secondary" /> : null}</View>;
}
export function Empty({ text = "No records yet." }: { text?: string }) {
  return <View style={s.empty}><Icon name="file-tray-outline" size={32} color={colors.muted} /><Text style={s.subtitle}>{text}</Text></View>;
}
export function Skeleton({ width = "100%", height = 16, radius = 8, style }: {
  width?: number | `${number}%`; height?: number; radius?: number; style?: StyleProp<ViewStyle>;
}) {
  const [pulse] = useState(() => new Animated.Value(0.45));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[{ width, height, borderRadius: radius, backgroundColor: colors.subtle, opacity: pulse }, style]} />;
}
export function Loading({ rows = 4 }: { rows?: number } = {}) {
  return <View accessibilityLabel="Loading" style={s.skeletonBlock}>
    {Array.from({ length: rows }, (_, index) => <View key={index} style={s.skeletonCard}>
      <Skeleton height={18} width="55%" />
      <Skeleton height={14} width="80%" />
      <Skeleton height={14} width="40%" />
    </View>)}
  </View>;
}
const DENOM_ASSETS: Record<string, number> = {
  "note-10": require("../../assets/denominations/note-10.png"),
  "note-20": require("../../assets/denominations/note-20.png"),
  "note-50": require("../../assets/denominations/note-50.png"),
  "note-100": require("../../assets/denominations/note-100.png"),
  "note-200": require("../../assets/denominations/note-200.png"),
  "note-500": require("../../assets/denominations/note-500.png"),
  "coin-1": require("../../assets/denominations/coin-1.png"),
  "coin-2": require("../../assets/denominations/coin-2.png"),
  "coin-5": require("../../assets/denominations/coin-5.png"),
  "coin-c10": require("../../assets/denominations/coin-c10.png"),
};
export function DenominationMark({ item, size = "md", showLabel = true }: {
  item: DenominationMeta; size?: "sm" | "md" | "lg"; showLabel?: boolean;
}) {
  const box = size === "sm" ? 18 : size === "lg" ? 32 : 24;
  const noteWidth = size === "sm" ? 38 : size === "lg" ? 68 : 54;
  const source = DENOM_ASSETS[item.assetKey];
  return <View style={s.denomRow} accessibilityLabel={item.ariaLabel}>
    {source ? <Image source={source} style={item.kind === "coin"
      ? { width: box, height: box, borderRadius: box / 2 }
      : { width: noteWidth, height: box, borderRadius: 3 }} resizeMode="contain" /> : null}
    {showLabel ? <Text style={s.body}>{item.label}</Text> : null}
  </View>;
}
export function Tabs({ value, options, onChange }: { value: string; options: { label: string; value: string }[]; onChange: (value: string) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>{options.map(option =>
    <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: option.value === value }} onPress={() => onChange(option.value)} style={[s.tab, value === option.value && s.tabActive]}>
      <Text style={[s.tabText, value === option.value && s.tabTextActive]}>{option.label}</Text>
    </Pressable>)}</ScrollView>;
}

/** Soft cream chip tabs for the attendance HRMS workspace. */
export function HrmsTabs({ value, options, onChange }: { value: string; options: { label: string; value: string }[]; onChange: (value: string) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.hrmsTabs}>{options.map(option => {
    const active = option.value === value;
    return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(option.value)}
      style={[s.hrmsTab, active && s.hrmsTabActive]}>
      <Text style={[s.hrmsTabText, active && s.hrmsTabTextActive]}>{option.label}</Text>
    </Pressable>;
  })}</ScrollView>;
}
export function Detail({ data }: { data: Record<string, unknown> }) {
  const hidden = /password|token|secret|^id$|Id$|Ids$|^profile$|^entry$/i;
  return <View style={{ gap: 12 }}>{Object.entries(data).filter(([key, value]) => value != null && !hidden.test(key)).map(([key, value]) =>
    <View key={key} style={{ gap: 3 }}><Text style={s.fieldLabel}>{key.replace(/([A-Z])/g, " $1").replace(/^./, c => c.toUpperCase())}</Text>
      {Array.isArray(value) ? value.length ? value.map((item, index) => typeof item === "object" && item !== null
        ? <Section key={index}><Detail data={item as Record<string, unknown>} /></Section>
        : <Text key={index} selectable style={s.body}>{String(item)}</Text>) : <Text style={s.subtitle}>None</Text>
        : typeof value === "object" ? <Detail data={value as Record<string, unknown>} />
        : <Text selectable style={s.body}>{typeof value === "boolean" ? value ? "Yes" : "No" : String(value)}</Text>}</View>)}</View>;
}
const s = StyleSheet.create({
  flex: { flex: 1 }, screen: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40, gap: 12, maxWidth: 920, width: "100%", alignSelf: "center" },
  heading: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 6 },
  title: { fontSize: 26, fontWeight: "600", color: colors.ink, letterSpacing: -0.5 },
  subtitle: { fontSize: 14, lineHeight: 21, color: colors.muted },
  body: { fontSize: 16, lineHeight: 24, color: colors.ink },
  section: { ...surface, padding: 16, gap: 12 },
  sectionTitle: { fontSize: 18, fontWeight: "600", color: colors.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" },
  button: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.primary, borderRadius: 6, flexDirection: "row", gap: 8, justifyContent: "center", alignItems: "center" },
  secondary: { backgroundColor: colors.secondary }, danger: { backgroundColor: colors.danger }, disabled: { opacity: 0.5 }, pressed: { opacity: 0.75 },
  buttonText: { color: "#FFFFFF", fontSize: 16, fontWeight: "500" },
  field: { gap: 7 }, fieldCompact: { gap: 0 },
  fieldLabel: { fontSize: 14, fontWeight: "500", color: colors.ink },
  fieldError: { fontSize: 13, lineHeight: 18, color: colors.danger },
  fieldIcon: { position: "absolute", left: 12, top: 0, bottom: 0, justifyContent: "center" },
  fieldTrailing: { position: "absolute", right: 0, top: 0, bottom: 0, justifyContent: "center" },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 6, minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.ink, backgroundColor: colors.surface },
  picker: { flexDirection: "row", alignItems: "center", gap: 8 },
  pickerCompact: { minHeight: 36, height: 36, paddingVertical: 0, paddingHorizontal: 8, borderRadius: 8 },
  pickerCompactText: { fontSize: 14, lineHeight: 18 },
  modal: { flex: 1, justifyContent: "flex-end", backgroundColor: "#1a1c2966" }, scrim: { flex: 1 },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 12, borderTopRightRadius: 12, padding: 24, paddingBottom: 40, gap: 16, maxHeight: "75%" },
  option: { minHeight: 52, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderColor: colors.border },
  optionIcon: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors.subtle },
  cardTitle: { fontSize: 16, fontWeight: "600", color: colors.ink },
  badge: { borderRadius: 4, backgroundColor: colors.subtle, paddingHorizontal: 9, paddingVertical: 5 },
  badgeText: { fontSize: 12, fontWeight: "500", color: colors.ink, textTransform: "capitalize" },
  stat: { flex: 1, minWidth: 120, gap: 6, paddingVertical: 4 }, statValue: { fontSize: 26, fontWeight: "600", color: colors.ink, letterSpacing: -0.5 },
  error: { borderRadius: 6, padding: 16, gap: 12, backgroundColor: colors.dangerLight }, errorText: { color: colors.danger, lineHeight: 21, fontSize: 14 },
  empty: { alignItems: "center", justifyContent: "center", padding: 36, gap: 12 },
  skeletonBlock: { gap: 12, paddingVertical: 8 },
  skeletonCard: { ...surface, padding: 16, gap: 10 },
  denomRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  tabs: { gap: 3, padding: 3, backgroundColor: colors.subtle, borderRadius: 6 }, tab: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 4 },
  tabActive: { backgroundColor: colors.background }, tabText: { color: colors.muted, fontWeight: "500", fontSize: 16 }, tabTextActive: { color: colors.ink },
  hrmsTabs: { gap: 8, paddingVertical: 4, paddingHorizontal: 2 },
  hrmsTab: {
    minHeight: 40, justifyContent: "center", paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 999, backgroundColor: hrms.surface, borderWidth: 1, borderColor: hrms.border,
  },
  hrmsTabActive: { backgroundColor: colors.secondary, borderColor: colors.secondary },
  hrmsTabText: { color: colors.muted, fontWeight: "600", fontSize: 14 },
  hrmsTabTextActive: { color: colors.secondaryForeground },
  saveShiftOverlay: { flex: 1, justifyContent: "center", paddingHorizontal: 24, backgroundColor: "#1a1c2966" },
  saveShiftScrim: { ...StyleSheet.absoluteFill },
  saveShiftCard: {
    backgroundColor: colors.surface, borderRadius: 12, paddingTop: 22, paddingHorizontal: 20, paddingBottom: 18, gap: 10,
    shadowColor: "#333333", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.18, shadowRadius: 24, elevation: 8,
  },
  saveShiftClose: { position: "absolute", top: 10, right: 10, width: 32, height: 32, alignItems: "center", justifyContent: "center", zIndex: 1 },
  saveShiftTitle: { fontSize: 18, fontWeight: "700", color: colors.ink, paddingRight: 28 },
  saveShiftBody: { fontSize: 15, lineHeight: 22, color: colors.muted },
  saveShiftActions: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 10, marginTop: 8 },
});
