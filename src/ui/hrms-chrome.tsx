import React, { useEffect, useId, useLayoutEffect, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { FilterButton, QueryFilterChrome, useQueryToolbar } from "./query-toolbar";
import Svg, { Circle } from "react-native-svg";
import { Icon, type IconName } from "./icon";
import { Text, TextInput } from "./typography";
import { colors } from "./theme";
import { hrms, hrmsSurface } from "./hrms-theme";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Page title block used across attendance tabs (Home-matched typography). */
export function HrmsPageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={s.header}>
      {title ? (
        <View style={s.headerRow}>
          <View style={s.flex}>
            <Text style={s.title}>{title}</Text>
            {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
          </View>
          {action}
        </View>
      ) : action ? <View style={s.headerRow}>{action}</View> : null}
    </View>
  );
}

export function HrmsSearch({
  value,
  onChangeText,
  placeholder = "Search",
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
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

  const field = (
    <View style={[s.search, { flex: 1 }]}>
      <Icon name="search" size={16} color={hrms.muted} />
      <TextInput
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={hrms.muted}
        style={s.searchInput}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {value ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => onChangeText("")}>
        <Icon name="close" size={16} color={hrms.muted} />
      </Pressable> : null}
    </View>
  );
  if (!toolbar || (toolbar.searches[0] && toolbar.searches[0] !== id) || !toolbar.filters.length) return field;
  const count = toolbar.filters.filter(group => group.value !== group.defaultValue).length;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {field}
        <FilterButton count={count} onPress={() => toolbar.setOpen(true)} />
      </View>
      <QueryFilterChrome />
    </View>
  );
}

export function HrmsListCard({
  title,
  subtitle,
  meta,
  badge,
  icon,
  avatarText,
  onPress,
  children,
  style,
}: {
  title: string;
  subtitle?: string;
  meta?: string;
  badge?: string;
  icon?: IconName;
  avatarText?: string;
  onPress?: () => void;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const mark = avatarText ? (
    <View style={s.avatar}><Text style={s.avatarText}>{avatarText.slice(0, 1).toUpperCase()}</Text></View>
  ) : icon ? (
    <View style={s.iconWash}><Icon name={icon} size={20} color={hrms.ink} /></View>
  ) : null;

  const body = (
    <>
      <View style={s.row}>
        {mark}
        <View style={s.flex}>
          <Text style={s.cardTitle}>{title}</Text>
          {subtitle ? <Text style={s.cardSubtitle}>{subtitle}</Text> : null}
          {meta ? <Text style={s.cardMeta}>{meta}</Text> : null}
        </View>
        {badge ? <View style={s.badge}><Text style={s.badgeText}>{badge.replace(/_/g, " ")}</Text></View> : null}
        {onPress ? <Icon name="chevron-forward" size={18} color={hrms.muted} /> : null}
      </View>
      {children}
    </>
  );

  if (onPress) {
    return (
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { opacity: 0.8 }]}>
        {body}
      </Pressable>
    );
  }
  return <View style={[s.card, style]}>{body}</View>;
}

export function HrmsSummaryCard({
  eyebrow,
  title,
  meta,
  onPress,
}: {
  eyebrow: string;
  title: string;
  meta?: string;
  onPress?: () => void;
}) {
  const body = (
    <>
      <Text style={s.summaryEyebrow}>{eyebrow}</Text>
      <View style={s.summaryRow}>
        <View style={s.summaryBadge}><Icon name="timer" size={20} color={hrms.ink} /></View>
        <View style={s.flex}>
          <Text style={s.summaryTitle}>{title}</Text>
          {meta ? <Text style={s.summaryMeta}>{meta}</Text> : null}
        </View>
        {onPress ? <Icon name="chevron-forward" size={18} color={hrms.cardDarkMuted} /> : null}
      </View>
    </>
  );
  if (onPress) {
    return (
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.summary, pressed && { opacity: 0.85 }]}>
        {body}
      </Pressable>
    );
  }
  return <View style={s.summary}>{body}</View>;
}

export function HrmsCta({
  title,
  onPress,
  busy,
  disabled,
  variant = "primary",
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary";
}) {
  const blocked = Boolean(disabled) || Boolean(busy);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: blocked, busy: Boolean(busy) }}
      disabled={Boolean(disabled) && !busy}
      onPress={() => { if (!blocked) onPress(); }}
      style={({ pressed }) => [
        s.cta,
        variant === "secondary" && s.ctaSecondary,
        blocked && !busy && { opacity: 0.5 },
        pressed && !blocked && { opacity: 0.85 },
      ]}
    >
      <Text style={[s.ctaText, variant === "secondary" && s.ctaTextSecondary]}>{busy ? "Working…" : title}</Text>
      {!busy ? <Icon name="arrow-forward" size={18} color={variant === "secondary" ? colors.secondary : "#FFFFFF"} /> : null}
    </Pressable>
  );
}

export function HrmsSoftCard({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.softCard, style]}>{children}</View>;
}

export function HrmsSegmented({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <View style={s.segmented}>
      {options.map(option => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={[s.segment, active && s.segmentActive]}
          >
            <Text style={[s.segmentText, active && s.segmentTextActive]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function HrmsProgressRing({
  progress,
  label,
  size = 96,
  color = colors.primary,
}: {
  progress: number;
  label: string;
  size?: number;
  color?: string;
}) {
  const stroke = 8;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, progress));
  const [animated] = useState(() => new Animated.Value(0));
  const [labelOpacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    animated.setValue(0);
    labelOpacity.setValue(0);
    Animated.parallel([
      Animated.timing(animated, {
        toValue: clamped,
        duration: 900,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(labelOpacity, {
        toValue: 1,
        duration: 450,
        delay: 220,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  }, [animated, clamped, labelOpacity]);

  const strokeDashoffset = animated.interpolate({
    inputRange: [0, 1],
    outputRange: [circumference, 0],
  });

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={hrms.border} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          rotation="-90"
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <Animated.View style={{ opacity: labelOpacity }}>
        <Text style={s.ringLabel}>{label}</Text>
      </Animated.View>
    </View>
  );
}

export type HrmsStatusTone = "present" | "absent" | "late" | "pending" | "holiday" | "neutral";

const STATUS_CHIP: Record<HrmsStatusTone, { bg: string; fg: string }> = {
  present: { bg: "#ecfdf5", fg: "#047857" },
  absent: { bg: "#fef2f2", fg: "#b91c1c" },
  late: { bg: "#fff7ed", fg: "#c2410c" },
  pending: { bg: "#f1f5f9", fg: "#475569" },
  holiday: { bg: colors.subtle, fg: colors.muted },
  neutral: { bg: hrms.iconWash, fg: hrms.ink },
};

export function HrmsStatusDot({ tone }: { tone: HrmsStatusTone }) {
  const map = {
    present: colors.success,
    absent: colors.danger,
    late: colors.orange,
    pending: hrms.muted,
    holiday: colors.muted,
    neutral: hrms.border,
  } as const;
  return <View style={[s.dot, { backgroundColor: map[tone] }]} />;
}

export function HrmsStatusChip({ label, tone = "neutral" }: { label: string; tone?: HrmsStatusTone }) {
  const palette = STATUS_CHIP[tone];
  return (
    <View style={[s.statusChip, { backgroundColor: palette.bg }]}>
      <Text style={[s.statusChipText, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

export function HrmsTimeline({
  items,
}: {
  items: { key: string; title: string; time: string; meta?: string; tone?: "present" | "absent" | "late" | "pending" | "neutral" }[];
}) {
  return (
    <View style={s.timeline}>
      {items.map((item, index) => (
        <View key={item.key} style={s.timelineRow}>
          <View style={s.timelineRail}>
            <HrmsStatusDot tone={item.tone ?? "neutral"} />
            {index < items.length - 1 ? <View style={s.timelineLine} /> : null}
          </View>
          <View style={s.timelineBody}>
            <Text style={s.cardTitle}>{item.title}</Text>
            <Text style={s.cardSubtitle}>{item.time}{item.meta ? ` · ${item.meta}` : ""}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function HrmsWeekStrip({
  days,
  selected,
  onSelect,
}: {
  days: { key: string; label: string; day: string; tone: "present" | "absent" | "late" | "pending" | "neutral" }[];
  selected: string;
  onSelect: (key: string) => void;
}) {
  return (
    <View style={s.weekStrip}>
      {days.map(day => {
        const active = day.key === selected;
        return (
          <Pressable
            key={day.key}
            accessibilityRole="button"
            onPress={() => onSelect(day.key)}
            style={[s.weekDay, active && s.weekDayActive]}
          >
            <Text style={[s.weekLabel, active && s.weekLabelActive]}>{day.label}</Text>
            <Text style={[s.weekNum, active && s.weekLabelActive]}>{day.day}</Text>
            <HrmsStatusDot tone={day.tone} />
          </Pressable>
        );
      })}
    </View>
  );
}

export function HrmsQuickGrid({
  items,
}: {
  items: { key: string; label: string; icon: IconName; onPress: () => void }[];
}) {
  return (
    <View style={s.quickGrid}>
      {items.map(item => (
        <Pressable
          key={item.key}
          accessibilityRole="button"
          onPress={item.onPress}
          style={({ pressed }) => [s.quickTile, pressed && { opacity: 0.75 }]}
        >
          <View style={s.iconWash}><Icon name={item.icon} size={20} color={hrms.ink} /></View>
          <Text style={s.quickLabel}>{item.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function HrmsStatRow({
  items,
}: {
  items: { label: string; value: string; tone?: HrmsStatusTone }[];
}) {
  return (
    <View style={s.statRow}>
      {items.map(item => (
        <View key={item.label} style={s.statChip}>
          <HrmsStatusChip label={item.label} tone={item.tone ?? "neutral"} />
          <Text style={s.statChipValue}>{item.value}</Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: 10, marginBottom: 4 },
  headerRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: "700", color: hrms.ink, letterSpacing: -0.6 },
  subtitle: { fontSize: 14, lineHeight: 20, color: hrms.muted, marginTop: 4 },
  search: {
    ...hrmsSurface,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    minHeight: 48,
    marginBottom: 4,
  },
  searchInput: { flex: 1, fontSize: 16, color: hrms.ink, paddingVertical: 10 },
  card: {
    ...hrmsSurface,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 10,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: hrms.soft,
    alignItems: "center", justifyContent: "center",
  },
  avatarText: { fontWeight: "700", color: hrms.ink },
  iconWash: {
    width: 42, height: 42, borderRadius: 14, backgroundColor: hrms.iconWash,
    alignItems: "center", justifyContent: "center",
  },
  cardTitle: { fontSize: 16, fontWeight: "700", color: hrms.ink },
  cardSubtitle: { fontSize: 13, color: hrms.muted, marginTop: 2 },
  cardMeta: { fontSize: 12, color: hrms.taupe, marginTop: 2 },
  badge: {
    borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: hrms.iconWash,
  },
  badgeText: { fontSize: 11, fontWeight: "700", color: hrms.ink, textTransform: "capitalize" },
  summary: {
    ...hrmsSurface,
    backgroundColor: hrms.cardDark,
    borderRadius: 26,
    padding: 18,
    gap: 14,
    marginBottom: 4,
  },
  summaryEyebrow: { color: hrms.cardDarkMuted, fontSize: 13, fontWeight: "600" },
  summaryRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  summaryBadge: {
    width: 42, height: 42, borderRadius: 14, backgroundColor: hrms.soft,
    alignItems: "center", justifyContent: "center",
  },
  summaryTitle: { color: hrms.cardDarkText, fontSize: 17, fontWeight: "700" },
  summaryMeta: { color: hrms.cardDarkMuted, fontSize: 12, marginTop: 3 },
  cta: {
    minHeight: 52,
    borderRadius: 999,
    backgroundColor: colors.secondary,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  ctaSecondary: {
    backgroundColor: hrms.surface,
    borderWidth: 1,
    borderColor: hrms.border,
  },
  ctaText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  ctaTextSecondary: { color: colors.secondary },
  softCard: {
    ...hrmsSurface,
    padding: 16,
    gap: 12,
  },
  segmented: {
    flexDirection: "row",
    backgroundColor: hrms.iconWash,
    borderRadius: 999,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  segmentActive: { backgroundColor: colors.secondary },
  segmentText: { fontSize: 13, fontWeight: "600", color: hrms.muted },
  segmentTextActive: { color: "#FFFFFF" },
  ringLabel: { fontSize: 14, fontWeight: "700", color: hrms.ink, textAlign: "center" },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusChipText: { fontSize: 11, fontWeight: "700" },
  timeline: { gap: 0 },
  timelineRow: { flexDirection: "row", gap: 12, minHeight: 56 },
  timelineRail: { width: 16, alignItems: "center" },
  timelineLine: { flex: 1, width: 2, backgroundColor: hrms.border, marginTop: 4 },
  timelineBody: { flex: 1, paddingBottom: 16 },
  weekStrip: { flexDirection: "row", gap: 8 },
  weekDay: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: hrms.surface,
  },
  weekDayActive: { backgroundColor: hrms.soft },
  weekLabel: { fontSize: 11, color: hrms.muted, fontWeight: "600" },
  weekNum: { fontSize: 15, fontWeight: "700", color: hrms.ink },
  weekLabelActive: { color: hrms.ink },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  quickTile: {
    ...hrmsSurface,
    width: "47%",
    flexGrow: 1,
    minWidth: 140,
    padding: 14,
    gap: 10,
  },
  quickLabel: { fontSize: 14, fontWeight: "600", color: hrms.ink },
  statRow: { flexDirection: "row", gap: 8 },
  statChip: {
    ...hrmsSurface,
    flex: 1,
    padding: 12,
    gap: 8,
  },
  statChipValue: { fontSize: 18, fontWeight: "700", color: hrms.ink },
});
