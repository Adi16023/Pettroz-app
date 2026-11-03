import React, { useState } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable,
  RefreshControl, ScrollView, StyleSheet, View,
  type TextInputProps, type StyleProp, type ViewStyle,
} from "react-native";
import { Icon } from "./icon";
import { Stamp, type StampTone } from "./charts";
import { Text, TextInput } from "./typography";
import { colors, surface } from "./theme";
export { colors } from "./theme";
export { ChartCard, HorizontalBars, KpiCard, KpiGrid, MoneyBars, Stamp, TankGauges, productColor } from "./charts";
export type { BarItem, KpiWash, StampTone } from "./charts";

export function Screen({ title, subtitle, action, children, refreshing, onRefresh, showHeading = true }: {
  title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode;
  refreshing?: boolean; onRefresh?: () => void; showHeading?: boolean;
}) {
  return <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.screen}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined}>
      {showHeading ? <View style={s.heading}><View style={s.flex}><Text accessibilityRole="header" style={s.title}>{title}</Text>{subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}</View>{action}</View> : null}
      {children}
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
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [s.button, variant === "secondary" && s.secondary, variant === "danger" && s.danger, (disabled || busy) && s.disabled, pressed && s.pressed]}>
    {busy ? <ActivityIndicator color={variant === "secondary" ? colors.secondaryForeground : "#FFF"} /> : null}
    <Text style={[s.buttonText, variant === "secondary" && { color: colors.secondaryForeground }]}>{title}</Text>
  </Pressable>;
}
export function Field({ label, icon, trailing, onFocus, onBlur, ...props }: TextInputProps & {
  label: string; icon?: React.ComponentProps<typeof Icon>["name"]; trailing?: React.ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  return <View style={s.field}><Text style={s.fieldLabel}>{label}</Text><View><TextInput
    accessibilityLabel={label} placeholderTextColor={colors.muted} autoCapitalize="sentences" {...props}
    onFocus={event => { setFocused(true); onFocus?.(event); }}
    onBlur={event => { setFocused(false); onBlur?.(event); }}
    style={[s.input, icon && { paddingLeft: 40 }, !!trailing && { paddingRight: 48 }, props.multiline && { minHeight: 90, textAlignVertical: "top" }, props.editable === false && { backgroundColor: colors.background, color: colors.muted }, focused && { borderColor: colors.primary }, props.style]} />
    {icon ? <View pointerEvents="none" style={s.fieldIcon}><Icon name={icon} size={16} color={colors.muted} /></View> : null}
    {trailing ? <View style={s.fieldTrailing}>{trailing}</View> : null}
  </View></View>;
}
export function Picker({ label, value, options, onChange, disabled, compact }: {
  label: string; value: string; options: { label: string; value: string }[]; onChange: (value: string) => void; disabled?: boolean; compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  return <View style={s.field}>{!compact ? <Text style={s.fieldLabel}>{label}</Text> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={() => setOpen(true)} style={[s.input, s.picker, compact && { minHeight: 44, paddingVertical: 8, paddingHorizontal: 10 }, disabled && s.disabled]}>
      <Text style={[s.body, s.flex]}>{options.find(item => item.value === value)?.label ?? "Select..."}</Text><Icon name="chevron-down" size={16} color={colors.muted} />
    </Pressable>
    <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
      <View style={s.modal}><Pressable style={s.scrim} accessibilityLabel="Close options" onPress={() => setOpen(false)} /><View style={s.sheet}>
        <Row><Text style={[s.sectionTitle, s.flex]}>{label}</Text><Button title="Done" variant="secondary" onPress={() => setOpen(false)} /></Row>
        {options.length > 8 ? <Field label="Search" value={search} onChangeText={setSearch} /> : null}
        <ScrollView keyboardShouldPersistTaps="handled">{options.filter(item => item.label.toLowerCase().includes(search.toLowerCase())).map(item =>
          <Pressable key={item.value} accessibilityRole="button" onPress={() => { onChange(item.value); setSearch(""); setOpen(false); }} style={s.option}>
            <Text style={[s.body, s.flex, item.value === value && { color: colors.primary, fontWeight: "700" }]}>{item.label}</Text>
            {item.value === value ? <Icon name="checkmark-circle" size={20} color={colors.primary} /> : null}
          </Pressable>)}</ScrollView>
      </View></View>
    </Modal>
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
export function Loading() { return <View accessibilityLabel="Loading" style={s.empty}><ActivityIndicator size="large" color={colors.primary} /></View>; }
export function Tabs({ value, options, onChange }: { value: string; options: { label: string; value: string }[]; onChange: (value: string) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>{options.map(option =>
    <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: option.value === value }} onPress={() => onChange(option.value)} style={[s.tab, value === option.value && s.tabActive]}>
      <Text style={[s.tabText, value === option.value && s.tabTextActive]}>{option.label}</Text>
    </Pressable>)}</ScrollView>;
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
  flex: { flex: 1 }, screen: { padding: 20, paddingBottom: 40, gap: 14, maxWidth: 920, width: "100%", alignSelf: "center" },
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
  field: { gap: 7 }, fieldLabel: { fontSize: 14, fontWeight: "500", color: colors.ink },
  fieldIcon: { position: "absolute", left: 12, top: 0, bottom: 0, justifyContent: "center" },
  fieldTrailing: { position: "absolute", right: 0, top: 0, bottom: 0, justifyContent: "center" },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 6, minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.ink, backgroundColor: colors.surface },
  picker: { flexDirection: "row", alignItems: "center", gap: 8 },
  modal: { flex: 1, justifyContent: "flex-end", backgroundColor: "#1a1c2966" }, scrim: { flex: 1 },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 12, borderTopRightRadius: 12, padding: 24, paddingBottom: 40, gap: 16, maxHeight: "75%" },
  option: { minHeight: 52, paddingVertical: 12, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: colors.border },
  cardTitle: { fontSize: 16, fontWeight: "600", color: colors.ink },
  badge: { borderRadius: 4, backgroundColor: colors.subtle, paddingHorizontal: 9, paddingVertical: 5 },
  badgeText: { fontSize: 12, fontWeight: "500", color: colors.ink, textTransform: "capitalize" },
  stat: { flex: 1, minWidth: 120, gap: 6, paddingVertical: 4 }, statValue: { fontSize: 26, fontWeight: "600", color: colors.ink, letterSpacing: -0.5 },
  error: { borderRadius: 6, padding: 16, gap: 12, backgroundColor: colors.dangerLight }, errorText: { color: colors.danger, lineHeight: 21, fontSize: 14 },
  empty: { alignItems: "center", justifyContent: "center", padding: 36, gap: 12 },
  tabs: { gap: 3, padding: 3, backgroundColor: colors.subtle, borderRadius: 6 }, tab: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 4 },
  tabActive: { backgroundColor: colors.background }, tabText: { color: colors.muted, fontWeight: "500", fontSize: 16 }, tabTextActive: { color: colors.ink },
});
