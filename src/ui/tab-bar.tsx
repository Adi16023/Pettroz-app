import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, LayoutChangeEvent, Pressable, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTabBarCompact } from "../core/tab-bar";
import { useSession } from "../core/session";
import { useAttendanceNav } from "../features/management/attendance-nav";
import { Icon } from "./icon";
import { Text } from "./typography";
import { colors, fonts } from "./theme";
import { hrms } from "./hrms-theme";
import { isTenantRole } from "../core/roles";

const FAB_SIZE = 56;
/** Compact: no tile — just a 24px glyph tinted with secondary (same slot as other tabs). */
const FAB_COMPACT = 24;
/** Same layout height as other tab icons so the bill glyph sits on one baseline. */
const ICON_SLOT = 24;
/** Extra white padding above the dark circle so the bar covers it from the top. */
const TOP_COVER = 10;
/** How far the white dome rises into the screen above the flat bar. */
const DOME_RISE = FAB_SIZE / 2 + TOP_COVER;
const CONTENT_HEIGHT = 60;
const HALO = FAB_SIZE / 2 + 10;

type TabRoute = { key: string; name: string };
type TabOptions = {
  title?: string;
  href?: string | null;
  tabBarLabel?: string | ReactNode;
  tabBarIcon?: (props: { focused: boolean; color: string; size: number }) => ReactNode;
};
type TabBarProps = {
  state: { index: number; routes: TabRoute[] };
  descriptors: Record<string, { options: TabOptions }>;
  emitter: { emit: (event: { type: "tabPress"; target: string; canPreventDefault: true }) => { defaultPrevented: boolean } };
  navigateToTab: (routeKey: string) => void;
};

/**
 * Flat white menu bar only claims layout height. Billing rises as a dome on
 * root tabs and animates down (still on the dark circle) on nested screens.
 * Admin, HR and employee roles use a Nexora-style flat bar with no billing dome.
 */
export function AppTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const role = useSession(s => s.user?.role);
  const openAttendance = useAttendanceNav(s => s.open);
  const showAttendanceHome = useAttendanceNav(s => s.showHome);
  const hrmsMode = isTenantRole(role);
  const compact = useTabBarCompact();
  const [width, setWidth] = useState(0);
  const [progress] = useState(() => new Animated.Value(compact || hrmsMode ? 1 : 0));
  const bottomPad = Math.max(insets.bottom, 8);
  const barHeight = CONTENT_HEIGHT + bottomPad;
  const svgHeight = DOME_RISE + barHeight;
  const visibleRoutes = state.routes.filter(route => descriptors[route.key]?.options.href !== null);
  const hasBilling = !hrmsMode && visibleRoutes.some(route => route.name === "billing");

  useEffect(() => {
    Animated.timing(progress, {
      toValue: compact || hrmsMode ? 1 : 0,
      duration: compact || hrmsMode ? 320 : 280,
      easing: compact || hrmsMode ? Easing.inOut(Easing.cubic) : Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [compact, hrmsMode, progress]);

  function onLayout(event: LayoutChangeEvent) {
    setWidth(event.nativeEvent.layout.width);
  }

  function pressTab(route: TabRoute, focused: boolean) {
    const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (route.name === "attendance" && !hrmsMode) showAttendanceHome();
    if (!focused && !event.defaultPrevented) {
      if (hrmsMode && route.name === "attendance") openAttendance("records");
      navigateToTab(route.key);
    }
  }

  const domeOpacity = progress.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 0.35, 0] });
  const flatBarOpacity = progress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 0.55, 1] });
  const fabSize = progress.interpolate({ inputRange: [0, 1], outputRange: [FAB_SIZE, FAB_COMPACT] });
  const fabRadius = progress.interpolate({ inputRange: [0, 1], outputRange: [FAB_SIZE / 2, FAB_COMPACT / 2] });
  const fabLift = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-(FAB_SIZE / 2 + TOP_COVER), 0],
  });
  const fabBgOpacity = progress.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 0.2, 0] });
  const haloOpacity = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.35, 0] });
  const haloPad = progress.interpolate({ inputRange: [0, 1], outputRange: [FAB_SIZE + 12, FAB_COMPACT] });
  const iconOnFabOpacity = progress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [1, 0.4, 0] });
  const iconFlatOpacity = progress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 0.4, 1] });

  const activeColor = colors.primary;
  const idleColor = colors.muted;
  const barFill = hrmsMode ? hrms.surface : "#FFFFFF";

  return <View
    style={[s.wrap, { height: barHeight, paddingBottom: bottomPad }, hrmsMode && s.hrmsWrap]}
    onLayout={onLayout}
    pointerEvents="box-none"
  >
    {width > 0 ? <>
      {!hrmsMode ? <Animated.View
        style={[s.chrome, { height: svgHeight, top: -DOME_RISE, opacity: domeOpacity }]}
        pointerEvents="none"
      >
        <Svg width={width} height={svgHeight}>
          <Path d={domeOverCirclePath(width, svgHeight, hasBilling)} fill="#FFFFFF" />
        </Svg>
      </Animated.View> : null}
      <Animated.View
        style={[s.chrome, { height: barHeight, top: 0, opacity: hrmsMode ? 1 : flatBarOpacity }]}
        pointerEvents="none"
      >
        <View style={[s.flatFill, { backgroundColor: barFill }]} />
      </Animated.View>
    </> : <View style={[StyleSheet.absoluteFill, { backgroundColor: barFill }]} />}

    <View style={s.row} pointerEvents="box-none">
      {visibleRoutes.map(route => {
        const routeIndex = state.routes.findIndex(item => item.key === route.key);
        const focused = state.index === routeIndex;
        const { options } = descriptors[route.key];
        const label = typeof options.tabBarLabel === "string"
          ? options.tabBarLabel
          : options.title ?? route.name;
        const onPress = () => pressTab(route, focused);
        const color = focused ? activeColor : idleColor;

        if (route.name === "billing") {
          const flatColor = focused ? colors.primary : colors.secondary;
          return <Pressable key={route.key} accessibilityRole="button" accessibilityState={{ selected: focused }}
            accessibilityLabel="Billing" onPress={onPress} style={s.billingSlot}>
            <View style={s.billingIcons}>
              <Animated.View style={[s.billingWrap, { marginTop: fabLift, width: haloPad, height: haloPad }]} pointerEvents="none">
                <Animated.View style={[s.billingHaloFill, { opacity: haloOpacity, borderRadius: fabRadius }]} />
                <Animated.View style={[s.billingFab, { width: fabSize, height: fabSize, borderRadius: fabRadius, opacity: fabBgOpacity }]} />
                <View style={s.billingGlyph}>
                  <Animated.View style={[s.billingGlyphLayer, { opacity: iconOnFabOpacity }]}>
                    <Icon name="bill" size={24} color="#FFFFFF" />
                  </Animated.View>
                  <Animated.View style={[s.billingGlyphLayer, { opacity: iconFlatOpacity }]}>
                    <Icon name="bill" size={24} color={flatColor} />
                  </Animated.View>
                </View>
              </Animated.View>
            </View>
            <Text style={[s.label, focused && s.labelActive]}>{label}</Text>
          </Pressable>;
        }

        const icon = options.tabBarIcon?.({ focused, color, size: 24 });
        return <Pressable key={route.key} accessibilityRole="button" accessibilityState={{ selected: focused }}
          accessibilityLabel={label} onPress={onPress} style={s.item}>
          {icon}
          <Text style={[s.label, focused && s.labelActive]}>{label}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

/**
 * White fill for the flat bar; with Billing, a dome rises above y=DOME_RISE
 * so only the circle bump is opaque above the menu — not the side shoulders.
 */
function domeOverCirclePath(width: number, height: number, withDome: boolean) {
  const flat = DOME_RISE;
  if (!withDome) return `M0 ${flat} H${width} V${height} H0 Z`;
  const cx = width / 2;
  const r = HALO;
  const peak = flat - r;
  return [
    `M0 ${flat}`,
    `H${cx - r - 16}`,
    `C${cx - r - 4} ${flat} ${cx - r} ${flat} ${cx - r} ${flat - 4}`,
    `C${cx - r} ${peak + r * 0.35} ${cx - r * 0.55} ${peak} ${cx} ${peak}`,
    `C${cx + r * 0.55} ${peak} ${cx + r} ${peak + r * 0.35} ${cx + r} ${flat - 4}`,
    `C${cx + r} ${flat} ${cx + r + 4} ${flat} ${cx + r + 16} ${flat}`,
    `H${width}`,
    `V${height}`,
    `H0`,
    `Z`,
  ].join(" ");
}

const s = StyleSheet.create({
  wrap: {
    backgroundColor: "transparent",
  },
  chrome: {
    position: "absolute",
    left: 0,
    right: 0,
  },
  flatFill: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    minHeight: CONTENT_HEIGHT,
    paddingTop: 10,
    paddingBottom: 6,
  },
  billingSlot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    minHeight: CONTENT_HEIGHT,
    paddingTop: 10,
    paddingBottom: 6,
    gap: 4,
  },
  billingIcons: {
    height: ICON_SLOT,
    width: FAB_SIZE + 12,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  billingWrap: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  billingHaloFill: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#FFFFFF",
  },
  billingFab: {
    backgroundColor: colors.secondary,
    zIndex: 1,
  },
  billingGlyph: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  billingGlyphLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
  },
  labelActive: {
    color: colors.primary,
  },
  hrmsWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: hrms.border,
  },
});
