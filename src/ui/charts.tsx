import React, { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { ClipPath, Defs, G, Path, Rect } from "react-native-svg";
import { Icon } from "./icon";
import { Text } from "./typography";
import { colors, surface } from "./theme";
import { compactMoney } from "../core/format";

type IconName = React.ComponentProps<typeof Icon>["name"];
const AnimatedGroup = Animated.createAnimatedComponent(G);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** Status stamp, same tones as the web desk. */
export type StampTone = "ink" | "ok" | "warn" | "bad";
const STAMP: Record<StampTone, { bg: string; fg: string }> = {
  ink: { bg: colors.subtle, fg: colors.ink },
  ok: { bg: "#ecfdf5", fg: "#047857" },
  warn: { bg: "#fffbeb", fg: "#92400e" },
  bad: { bg: "#fef2f2", fg: "#b91c1c" },
};
export function Stamp({ label, tone = "ink" }: { label: string; tone?: StampTone }) {
  return <View style={[s.stamp, { backgroundColor: STAMP[tone].bg }]}><Text style={[s.stampText, { color: STAMP[tone].fg }]}>{label}</Text></View>;
}

/** KPI washes: the dashboard metric palette plus the web kpi-card palette. */
const WASH = {
  emerald: { bg: "#b7e6cb", border: "#6ee7b7", chip: "#6ee7b7", icon: "#065f46" },
  sky: { bg: "#c5dcff", border: "#7dd3fc", chip: "#7dd3fc", icon: "#075985" },
  violet: { bg: "#d4c6fb", border: "#c4b5fd", chip: "#c4b5fd", icon: "#5b21b6" },
  amber: { bg: "#ffe0a3", border: "#fcd34d", chip: "#fcd34d", icon: "#92400e" },
  rose: { bg: "#ffd0d6", border: "#fda4af", chip: "#fda4af", icon: "#9f1239" },
  fuel: { bg: "#bae6fd", border: "#bae6fd", chip: "#7dd3fc", icon: "#075985" },
  shop: { bg: "#ddd6fe", border: "#ddd6fe", chip: "#c4b5fd", icon: "#5b21b6" },
  credit: { bg: "#fde68a", border: "#fde68a", chip: "#fcd34d", icon: "#92400e" },
  cash: { bg: "#a7f3d0", border: "#a7f3d0", chip: "#6ee7b7", icon: "#065f46" },
  upi: { bg: "#bfdbfe", border: "#bfdbfe", chip: "#93c5fd", icon: "#1e40af" },
  expense: { bg: "#fecdd3", border: "#fecdd3", chip: "#fda4af", icon: "#9f1239" },
  net: { bg: "#99f6e4", border: "#99f6e4", chip: "#5eead4", icon: "#115e59" },
  pos: { bg: "#c7d2fe", border: "#c7d2fe", chip: "#a5b4fc", icon: "#3730a3" },
  fleet: { bg: "#a5f3fc", border: "#a5f3fc", chip: "#67e8f9", icon: "#155e75" },
  alert: { bg: "#fecdd3", border: "#fecdd3", chip: "#fda4af", icon: "#9f1239" },
  clear: { bg: "#a7f3d0", border: "#a7f3d0", chip: "#6ee7b7", icon: "#065f46" },
} as const;
export type KpiWash = keyof typeof WASH;
export function KpiGrid({ children }: { children: React.ReactNode }) {
  return <View style={s.kpiGrid}>{children}</View>;
}
export function KpiCard({ label, value, hint, icon, wash, featured, trend, span }: {
  label: string; value: string; hint?: string; icon?: IconName; wash?: KpiWash; featured?: boolean;
  trend?: { tone: StampTone; label: string };
  /** `half` = two equal cards on a row; default icon cards share a row in equal thirds. */
  span?: "third" | "half";
}) {
  const tone = wash ? WASH[wash] : undefined;
  const slot = span === "half" ? s.kpiHalf : icon ? s.kpiCompact : undefined;
  // Web MetricCard layout: circular icon → label → large value (washed dashboard cards).
  if (tone && icon && !featured) {
    return <View style={[s.kpi, slot, { backgroundColor: tone.bg, borderColor: tone.border, borderWidth: 1 }]}>
      <View style={[s.kpiChip, s.kpiChipCompact, { backgroundColor: tone.chip }]}>
        <Icon name={icon} size={14} color={tone.icon} />
      </View>
      <Text style={[s.kpiLabel, s.kpiLabelCompact]}>{label}</Text>
      <Text selectable style={[s.kpiValue, s.kpiValueCompact]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {hint ? <Text style={[s.kpiHint, s.kpiHintCompact]} numberOfLines={1}>{hint}</Text> : null}
    </View>;
  }
  return <View style={[s.kpi, slot, featured ? s.kpiFeatured : tone ? { backgroundColor: tone.bg, borderColor: tone.border, borderWidth: 1 } : s.kpiPlain]}>
    <View style={s.kpiTop}>
      <Text style={[s.kpiLabel, featured && { color: "#ffffffb3" }]}>{label}</Text>
      {icon ? <View style={[s.kpiChip, { backgroundColor: featured ? "#ffffff1f" : tone?.chip ?? colors.primaryLight }]}>
        <Icon name={icon} size={20} color={featured ? "#ffffff" : tone?.icon ?? colors.primary} />
      </View> : null}
    </View>
    <Text selectable style={[s.kpiValue, featured && { color: "#ffffff" }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    {trend || hint ? <View style={s.kpiFoot}>
      {trend ? <Stamp tone={trend.tone} label={trend.label} /> : null}
      {hint ? <Text style={[s.kpiHint, featured && { color: "#ffffff8c" }]} numberOfLines={1}>{hint}</Text> : null}
    </View> : null}
  </View>;
}

/** Card frame for charts and forms, same surface as the web desk cards. */
export function ChartCard({ title, hint, aside, children, style }: {
  title?: string; hint?: string; aside?: React.ReactNode; children: React.ReactNode; style?: StyleProp<ViewStyle>;
}) {
  return <View style={[s.card, style]}>
    {title || hint || aside ? <View style={s.cardHead}>
      <View style={s.flex}>{title ? <Text style={s.cardTitle}>{title}</Text> : null}{hint ? <Text style={s.cardHint}>{hint}</Text> : null}</View>
      {aside}
    </View> : null}
    {children}
  </View>;
}

export type BarItem = { key: string; label: string; value: number; display: string; color?: string };

/** Horizontal product bars, as on the web "What we sold" card. */
export function HorizontalBars({ items }: { items: BarItem[] }) {
  const max = Math.max(...items.map(item => item.value), 1);
  return <View style={{ gap: 16 }}>{items.map(item => <View key={item.key} style={{ gap: 6 }}>
    <View style={s.barHead}><Text style={s.barLabel}>{item.label}</Text><Text style={s.barValue}>{item.value > 0 ? item.display : "None"}</Text></View>
    <View style={s.barTrack}><View style={[s.barFill, { width: `${item.value > 0 ? Math.max(item.value / max * 100, 2) : 0}%`, backgroundColor: item.color ?? colors.primary }]} /></View>
  </View>)}</View>;
}

/** Vertical money bars with a rupee axis and grid lines, as on the web sales charts. */
export function MoneyBars({ items, format = compactMoney }: { items: BarItem[]; format?: (value: number) => string }) {
  const max = Math.max(...items.map(item => item.value), 1);
  const ticks = [1, 0.75, 0.5, 0.25, 0];
  return <View>
    <View style={s.plotRow}>
      <View style={s.axis}>{ticks.map(share => <Text key={share} style={s.tick}>{format(max * share)}</Text>)}</View>
      <View style={s.plot}>
        {ticks.map(share => <View key={share} style={[s.gridLine, { bottom: `${share * 100}%` }]} />)}
        <View style={s.bars}>{items.map(item => <View key={item.key} style={s.barSlot}>
          <View style={[s.moneyBar, { height: `${item.value > 0 ? Math.max(item.value / max * 100, 2) : 0}%`, backgroundColor: item.color ?? colors.primary }]} />
        </View>)}</View>
      </View>
    </View>
    <View style={s.plotLabels}><View style={s.axis} />{items.map(item => <Text key={item.key} style={s.plotLabel}>{item.label}</Text>)}</View>
  </View>;
}

/** Tank level gauges, as on the web "Fuel left in the tanks" card. */
export function TankGauges({ tanks }: {
  tanks: { id: string; label: string; product?: string | null; live: number | null; capacity: number | null; unit?: string }[];
}) {
  if (!tanks.length) return <Text style={s.cardHint}>No tanks on this outlet yet.</Text>;
  return <View style={s.tanks}>{tanks.map(tank => {
    const pct = tank.capacity && tank.live != null ? Math.min(1, Math.max(0, tank.live / tank.capacity)) : null;
    const low = pct != null && pct < 0.4;
    const color = low ? colors.danger : productColor(tank.product ?? tank.label);
    return <View key={tank.id} style={s.tankItem}>
      <Text style={s.barLabel}>{tank.label}</Text>
      <TankSvg id={tank.id} pct={pct ?? 0} color={color} />
      <Text style={s.tankPct}>{pct == null ? "—" : `${Math.round(pct * 100)}%`}</Text>
      <View style={s.tankMeta}>
        <Text style={s.tankQty}>{tank.live == null ? "Not measured" : `${trunc2(tank.live)} / ${trunc2(tank.capacity ?? 0)} ${tank.unit ?? "KL"}`}</Text>
        {low ? <Stamp tone="bad" label="Low" /> : null}
      </View>
    </View>;
  })}</View>;
}
const trunc2 = (value: number) => (Math.trunc((value + Number.EPSILON) * 100) / 100).toFixed(2);

const TANK_OUTLINE =
  "M963.06,397.9h-252.77v-32.82c0-22.36-18.19-40.55-40.55-40.55h-139.5c-22.36,0-40.55,18.19-40.55,40.55v32.82H226.31c-97.73,0-177.25,79.51-177.25,177.25v47.37c0,97.73,79.51,177.25,177.25,177.25h26.37v32.11c0,2.85,2.31,5.17,5.17,5.17h56.15c2.85,0,5.17-2.31,5.17-5.17v-32.11h561.66v32.11c0,2.85,2.31,5.17,5.17,5.17h56.15c2.85,0,5.17-2.31,5.17-5.17v-32.11h15.75c103.59,0,187.87-84.28,187.87-187.87v-26.12c0-103.59-84.28-187.87-187.87-187.87ZM500.03,365.08c0-16.66,13.55-30.21,30.21-30.21h139.5c16.66,0,30.21,13.55,30.21,30.21v32.82h-199.92v-32.82ZM59.4,622.52v-47.37c0-90.74,72.8-164.75,163.05-166.81-21.65,126.42-21.77,254.54-.39,380.99-90.08-2.27-162.67-76.19-162.67-166.8ZM308.84,826.7h-45.82v-26.94h45.82v26.94ZM936.98,826.7h-45.82v-26.94h45.82v26.94ZM963.06,789.43H229.93c-21.56-126.5-21.44-254.71.38-381.19h732.75c2.23,0,4.44.09,6.65.17,21.79,126.37,21.9,254.46.39,380.84-2.34.09-4.67.18-7.03.18ZM1140.6,611.89c0,92.85-71.66,169.23-162.57,176.86,21.26-126.07,21.14-253.81-.39-379.87,91.1,7.44,162.96,83.91,162.96,176.89v26.12Z";
const TANK_CAVITY =
  "M59.4,622.52v-47.37c0-90.74,72.8-164.75,163.05-166.81-21.65,126.42-21.77,254.54-.39,380.99-90.08-2.27-162.67-76.19-162.67-166.8ZM963.06,789.43H229.93c-21.56-126.5-21.44-254.71.38-381.19h732.75c2.23,0,4.44.09,6.65.17,21.79,126.37,21.9,254.46.39,380.84-2.34.09-4.67.18-7.03.18ZM1140.6,611.89c0,92.85-71.66,169.23-162.57,176.86,21.26-126.07,21.14-253.81-.39-379.87,91.1,7.44,162.96,83.91,162.96,176.89v26.12Z";
const TANK_FLOOR = 789.43;
const TANK_CEILING = 408.24;
const TANK_WAVE_PERIOD = 1105;
const TANK_BOUNDS = { left: 45, top: TANK_CEILING, width: TANK_WAVE_PERIOD, bottom: TANK_FLOOR };

function liquidPath(surface: number, amplitude: number) {
  const start = TANK_BOUNDS.left;
  const end = start + TANK_BOUNDS.width * 2;
  const steps = 48;
  let d = "";
  for (let i = 0; i <= steps; i += 1) {
    const x = start + ((end - start) * i) / steps;
    const y = surface + Math.sin(((x - start) / TANK_BOUNDS.width) * Math.PI * 2) * amplitude;
    d += `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return `${d}L${end},${TANK_FLOOR}L${start},${TANK_FLOOR}Z`;
}

function crestPath(surface: number, amplitude: number) {
  const start = TANK_BOUNDS.left;
  const end = start + TANK_BOUNDS.width * 2;
  const steps = 48;
  const band = Math.max(TANK_BOUNDS.width * (12 / TANK_WAVE_PERIOD), amplitude * 0.65);
  let d = "";
  for (let i = 0; i <= steps; i += 1) {
    const x = start + ((end - start) * i) / steps;
    const y = surface + Math.sin(((x - start) / TANK_BOUNDS.width) * Math.PI * 2) * amplitude;
    d += `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  for (let i = steps; i >= 0; i -= 1) {
    const x = start + ((end - start) * i) / steps;
    const y = surface + band + Math.sin(((x - start) / TANK_BOUNDS.width) * Math.PI * 2) * amplitude;
    d += `L${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return `${d}Z`;
}

function TankSvg({ id, pct, color }: { id: string; pct: number; color: string }) {
  const [progress] = useState(() => new Animated.Value(0));
  const waveX = progress.interpolate({ inputRange: [0, 1], outputRange: [0, -TANK_WAVE_PERIOD * 0.92] });
  const waveOpacity = progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] });
  const liquid = (TANK_FLOOR - TANK_CEILING) * pct;
  const surfaceY = TANK_FLOOR - liquid;
  const fillY = progress.interpolate({ inputRange: [0, 1], outputRange: [TANK_FLOOR, surfaceY] });
  const fillHeight = progress.interpolate({ inputRange: [0, 1], outputRange: [0, liquid] });
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 850,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [progress]);
  const amplitude = Math.min(TANK_BOUNDS.width * (46 / TANK_WAVE_PERIOD), liquid * 0.2);
  const clipId = `tank-cavity-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return <Svg viewBox="45 318 1105 520" style={s.tankSvg} accessibilityLabel={`${Math.round(pct * 100)} percent full`} accessibilityRole="image">
    <Defs><ClipPath id={clipId}><Path d={TANK_CAVITY} /></ClipPath></Defs>
    <G clipPath={`url(#${clipId})`}>
      <Rect x={45} y={318} width={1105} height={520} fill={colors.subtle} />
      {liquid > 0 ? <>
        <AnimatedRect x={TANK_BOUNDS.left} y={fillY} width={TANK_BOUNDS.width} height={fillHeight} fill={color} />
        <AnimatedGroup translateX={waveX} opacity={waveOpacity}>
          <Path d={liquidPath(surfaceY, amplitude)} fill={color} />
          <Path d={crestPath(surfaceY, amplitude * 0.72)} fill="#ffffff" fillOpacity={0.34} />
        </AnimatedGroup>
      </> : null}
    </G>
    <Path d={TANK_OUTLINE} fill={colors.ink} />
  </Svg>;
}

/** Product colors matching the web chart palette. */
export function productColor(name: string | null | undefined): string {
  const text = (name ?? "").toLowerCase();
  if (/premium|xtra|power|speed|xp\d+/.test(text)) return "#EA580C";
  if (/diesel|hsd/.test(text)) return "#16A34A";
  if (/petrol|\bms\b/.test(text)) return "#F97316";
  if (/lube|oil/.test(text)) return "#6366f1";
  if (/fmcg|shop/.test(text)) return "#10b981";
  return colors.primary;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  stamp: { borderRadius: 999, paddingHorizontal: 10, height: 24, justifyContent: "center", alignSelf: "flex-start" },
  stampText: { fontSize: 12, fontWeight: "500" },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, width: "100%" },
  kpi: { flexBasis: "46%", flexGrow: 1, minWidth: 150, borderRadius: 16, padding: 16, overflow: "hidden" },
  // Equal shares in a row (home uses a dedicated KpiGrid per row so edges line up).
  kpiCompact: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: "30%", borderRadius: 12, padding: 8 },
  kpiHalf: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: "46%", borderRadius: 12, padding: 10 },
  kpiPlain: surface,
  kpiFeatured: { backgroundColor: colors.secondary },
  kpiTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 },
  kpiChip: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  kpiChipCompact: { width: 26, height: 26, borderRadius: 13 },
  kpiLabel: { flex: 1, fontSize: 14, lineHeight: 20, color: "#4b4b4b" },
  kpiLabelCompact: { flex: 0, marginTop: 6, fontSize: 10, lineHeight: 12 },
  kpiValue: { marginTop: 10, fontSize: 24, fontWeight: "600", color: colors.ink, letterSpacing: 0.5, fontVariant: ["tabular-nums"] },
  kpiValueCompact: { marginTop: 2, fontSize: 14, letterSpacing: -0.2 },
  kpiFoot: { marginTop: 8, flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  kpiHint: { flexShrink: 1, fontSize: 13, color: colors.muted },
  kpiHintCompact: { marginTop: 2, fontSize: 10 },
  card: { ...surface, padding: 20, gap: 0 },
  cardHead: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 20 },
  cardTitle: { fontSize: 18, fontWeight: "600", color: colors.ink, letterSpacing: -0.3 },
  cardHint: { marginTop: 2, fontSize: 14, lineHeight: 20, color: colors.muted },
  barHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  barLabel: { fontSize: 14, color: colors.ink },
  barValue: { fontSize: 14, color: colors.muted, fontVariant: ["tabular-nums"] },
  barTrack: { height: 16, borderRadius: 999, backgroundColor: colors.subtle, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 999 },
  plotRow: { flexDirection: "row", gap: 10, height: 176 },
  axis: { width: 52, justifyContent: "space-between", paddingVertical: 1 },
  tick: { fontSize: 11, color: colors.muted, fontVariant: ["tabular-nums"] },
  plot: { flex: 1 },
  gridLine: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: "#33333318" },
  bars: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 4 },
  barSlot: { flex: 1, height: "100%", justifyContent: "flex-end" },
  moneyBar: { borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  plotLabels: { flexDirection: "row", gap: 8, marginTop: 8, paddingHorizontal: 4 },
  plotLabel: { flex: 1, textAlign: "center", fontSize: 11, color: colors.muted },
  tanks: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-evenly", gap: 20 },
  tankItem: { alignItems: "center", gap: 6, minWidth: 180 },
  tankSvg: { width: 176, height: 83, marginTop: 6 },
  tankPct: { fontSize: 14, fontWeight: "600", color: colors.ink, fontVariant: ["tabular-nums"] },
  tankMeta: { flexDirection: "row", alignItems: "center", gap: 6 },
  tankQty: { fontSize: 12, color: colors.muted, fontVariant: ["tabular-nums"] },
});
