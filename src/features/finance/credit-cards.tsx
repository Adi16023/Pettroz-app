import React, { useEffect, useRef, useState } from "react";
import { Animated, Dimensions, Easing, Image, Modal, Pressable, StyleSheet, View } from "react-native";
import { money } from "../../core/format";
import { Icon, type IconName } from "../../ui/icon";
import { Stamp } from "../../ui";
import { Text } from "../../ui/typography";
import { colors, surface } from "../../ui/theme";
import { creditHealthLabel, creditHealthOf, creditHealthTone, type CreditCustomer, type CreditDriver, type TempCustomer } from "./credit-model";

export function customerPhoto(account: { photoUrl?: string | null; profile?: Record<string, unknown> | null }) {
  const fromProfile = account.profile && typeof account.profile.photoUrl === "string" ? account.profile.photoUrl : "";
  const url = account.photoUrl || fromProfile;
  return url || null;
}

export function CustomerMark({ uri, name, size = 52 }: { uri?: string | null; name?: string; size?: number }) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const radius = size >= 68 ? 18 : 14;
  if (uri && failedUri !== uri) {
    return <Image source={{ uri }} accessibilityLabel={name ? `${name} photo` : "Customer photo"} onError={() => setFailedUri(uri)}
      style={{ width: size, height: size, borderRadius: radius, backgroundColor: colors.subtle }} resizeMode="cover" />;
  }
  return <View style={[s.mark, { width: size, height: size, borderRadius: radius }]}>
    <Icon name="person-outline" size={Math.round(size * 0.46)} color={colors.primary} />
  </View>;
}

export function CreditSectionTabs({ value, onChange, options }: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  const index = Math.max(0, options.findIndex(option => option.value === value));
  const [width, setWidth] = useState(0);
  const [slide] = useState(() => new Animated.Value(index));
  const tabWidth = width > 0 ? (width - 6) / options.length : 0;

  useEffect(() => {
    Animated.timing(slide, {
      toValue: index,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [index, slide]);

  const translateX = slide.interpolate({
    inputRange: [0, Math.max(options.length - 1, 1)],
    outputRange: [0, tabWidth * Math.max(options.length - 1, 0)],
  });

  return <View style={s.tabs} accessibilityRole="tablist" onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {tabWidth > 0 ? <Animated.View pointerEvents="none" style={[s.tabIndicator, { width: tabWidth, transform: [{ translateX }] }]} /> : null}
    {options.map(option => {
      const active = option.value === value;
      return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(option.value)}
        style={({ pressed }) => [s.tab, pressed && s.pressed]}>
        <Text style={[s.tabText, options.length > 3 && s.tabTextCompact, active && s.tabTextActive]} numberOfLines={1} adjustsFontSizeToFit>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

export function CreditAddMenu({ onCredit, onTemp, label = "Add new" }: { onCredit: () => void; onTemp: () => void; label?: string }) {
  const anchor = useRef<{ measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void } | null>(null);
  const closedAt = useRef(0);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, left: 0 });
  const actions = [
    { label: "Add new credit customer", icon: "person-outline" as IconName, onPress: onCredit },
    { label: "Add new temporary credit customer", icon: "users" as IconName, onPress: onTemp },
  ];

  function close() {
    closedAt.current = Date.now();
    setOpen(false);
  }

  function toggle() {
    if (Date.now() - closedAt.current < 350) return;
    if (open) {
      close();
      return;
    }
    anchor.current?.measureInWindow((x, y, width, height) => {
      const window = Dimensions.get("window");
      const menuWidth = 280;
      const menuHeight = actions.length * 46 + 8;
      const left = Math.max(12, Math.min(x + width - menuWidth, window.width - menuWidth - 12));
      const below = y + height + 6;
      const top = below + menuHeight > window.height - 12 ? Math.max(12, y - menuHeight - 6) : below;
      setPlace({ top, left });
      setOpen(true);
    });
  }

  return <>
    <View ref={node => { anchor.current = node as typeof anchor.current; }} collapsable={false}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={toggle}
        style={({ pressed }) => [s.addButton, label === "Add" && s.addBeside, pressed && s.pressed]}>
        <Text style={s.addLabel}>{label}</Text>
        <Icon name="chevron-down" size={16} color="#ffffff" />
      </Pressable>
    </View>
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <View style={s.menuRoot} pointerEvents="box-none">
        <Pressable accessibilityRole="button" accessibilityLabel="Close add menu" pointerEvents="auto" onPress={close} onPressIn={close} style={s.backdrop} />
        <View style={[s.menu, { top: place.top, left: place.left }]}>
          {actions.map((action, index) => <Pressable key={action.label} accessibilityRole="button" onPress={() => { close(); action.onPress(); }}
            style={({ pressed }) => [s.menuItem, index > 0 && s.menuSplit, pressed && s.pressed]}>
            <Icon name={action.icon} size={16} color={colors.primary} />
            <Text style={s.menuLabel}>{action.label}</Text>
          </Pressable>)}
        </View>
      </View>
    </Modal>
  </>;
}

export function CreditActions({ actions }: { actions: { label: string; icon: IconName; onPress: () => void }[] }) {
  const anchor = useRef<{ measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void } | null>(null);
  const closedAt = useRef(0);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, left: 0 });
  if (!actions.length) return null;

  function close() {
    closedAt.current = Date.now();
    setOpen(false);
  }

  function toggle() {
    if (Date.now() - closedAt.current < 350) return;
    if (open) {
      close();
      return;
    }
    anchor.current?.measureInWindow((x, y, width, height) => {
      const window = Dimensions.get("window");
      const menuWidth = 210;
      const menuHeight = actions.length * 46 + 8;
      const left = Math.max(12, Math.min(x + width - menuWidth, window.width - menuWidth - 12));
      const below = y + height + 6;
      const top = below + menuHeight > window.height - 12 ? Math.max(12, y - menuHeight - 6) : below;
      setPlace({ top, left });
      setOpen(true);
    });
  }

  return <>
    <View ref={node => { anchor.current = node as typeof anchor.current; }} collapsable={false}>
      <Pressable accessibilityRole="button" accessibilityLabel="Actions" accessibilityState={{ expanded: open }} onPress={toggle}
        style={({ pressed }) => [s.actionsButton, pressed && s.pressed]}>
        <Text style={s.actionsLabel}>Actions</Text>
        <Icon name="chevron-down" size={16} color={colors.ink} />
      </Pressable>
    </View>
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <View style={s.menuRoot} pointerEvents="box-none">
        <Pressable accessibilityRole="button" accessibilityLabel="Close actions" pointerEvents="auto" onPress={close} onPressIn={close} style={s.backdrop} />
        <View style={[s.menu, s.actionsMenu, { top: place.top, left: place.left }]}>
          {actions.map((action, index) => <Pressable key={action.label} accessibilityRole="button" onPress={() => { close(); action.onPress(); }}
            style={({ pressed }) => [s.menuItem, index > 0 && s.menuSplit, pressed && s.pressed]}>
            <Icon name={action.icon} size={16} color={colors.primary} />
            <Text style={s.menuLabel}>{action.label}</Text>
          </Pressable>)}
        </View>
      </View>
    </Modal>
  </>;
}

export function VehicleMark({ size = 52 }: { size?: number }) {
  const radius = size >= 68 ? 18 : 14;
  return <View style={[s.mark, { width: size, height: size, borderRadius: radius }]}>
    <Icon name="truck" size={Math.round(size * 0.46)} color={colors.primary} />
  </View>;
}

export function VehicleCard({ vehicle, detail, onPress }: { vehicle: string; detail?: string; onPress?: () => void }) {
  const body = <>
    <VehicleMark size={52} />
    <View style={s.flex}>
      <Text style={s.name} numberOfLines={1}>{vehicle}</Text>
      <Text style={s.meta}>{detail || "Linked vehicle"}</Text>
    </View>
    {onPress ? <Icon name="chevron-forward" size={18} color={colors.muted} /> : null}
  </>;
  if (!onPress) return <View style={[s.card, s.vehicleCard]}>{body}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${vehicle} vehicle activity`} onPress={onPress}
    style={({ pressed }) => [s.card, s.vehicleCard, pressed && s.pressed]}>{body}</Pressable>;
}

export function DriverCard({ driver, photoUrl, onPress }: { driver: CreditDriver; photoUrl?: string | null; onPress?: () => void }) {
  const body = <>
    <CustomerMark uri={photoUrl || driver.photoUrl} name={driver.name} size={52} />
    <View style={s.flex}>
      <Text style={s.name} numberOfLines={2}>{driver.name}</Text>
      <Text style={s.meta}>{driver.phone || "No mobile"}{driver.vehicle ? ` · ${driver.vehicle}` : ""}</Text>
      <View style={s.stamps}>
        <Stamp label={driver.active === false ? "Inactive" : "Active"} tone={driver.active === false ? "warn" : "ok"} />
      </View>
    </View>
    {onPress ? <Icon name="chevron-forward" size={18} color={colors.muted} /> : null}
  </>;
  if (!onPress) return <View style={[s.card, s.driverCard]}>{body}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${driver.name} driver activity`} onPress={onPress}
    style={({ pressed }) => [s.card, s.driverCard, pressed && s.pressed]}>{body}</Pressable>;
}

export function CreditCustomerCard({ account, onPress }: { account: CreditCustomer; onPress: () => void }) {
  const health = creditHealthOf(account.outstanding ?? 0, account.creditLimit ?? 0);
  const outstanding = account.outstanding ?? 0;
  const limit = account.creditLimit ?? 0;
  const usedPct = limit > 0 ? Math.min(100, Math.round((outstanding / limit) * 100)) : 0;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${account.name} customer details`} onPress={onPress}
    style={({ pressed }) => [s.card, s.creditCard, pressed && s.pressed]}>
    <CustomerMark uri={customerPhoto(account)} name={account.name} size={56} />
    <View style={s.flex}>
      <Text style={s.name} numberOfLines={2}>{account.name}</Text>
      <Text style={s.meta}>{account.phone || "No mobile"} · {account.customerType || "Credit customer"}</Text>
      <View style={s.stamps}>
        <Stamp label={account.virtual ? "Shift book" : creditHealthLabel(health)} tone={account.virtual ? "ink" : creditHealthTone(health)} />
        {(account.overdue ?? 0) > 0 ? <Stamp label={`Overdue ${money(account.overdue)}`} tone="bad" /> : <Stamp label="Credit" tone="ink" />}
      </View>
      {limit > 0 ? <View style={s.track}>
        <View style={[s.fill, { width: `${usedPct}%` }, health === "critical" ? s.fillBad : health === "watch" ? s.fillWatch : null]} />
      </View> : null}
    </View>
    <View style={s.side}>
      <Text style={[s.amount, outstanding > 0 && s.amountDue]}>{money(outstanding)}</Text>
      <Text style={s.amountHint}>{limit > 0 ? `${usedPct}% of limit` : "Outstanding"}</Text>
      <Icon name="chevron-forward" size={18} color={colors.muted} />
    </View>
  </Pressable>;
}

export function TempCustomerCard({ person, onPress }: { person: TempCustomer; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${person.name} temporary customer details`} onPress={onPress}
    style={({ pressed }) => [s.card, s.tempCard, pressed && s.pressed]}>
    <CustomerMark name={person.name} size={56} />
    <View style={s.flex}>
      <Text style={s.name} numberOfLines={2}>{person.name}</Text>
      <Text style={s.meta}>{person.phone || "No mobile"}{person.vehicle ? ` · ${person.vehicle}` : ""}</Text>
      <View style={s.stamps}>
        <Stamp label="Temporary credit" tone="warn" />
        {person.virtual ? <Stamp label="Shift book" tone="ink" /> : null}
      </View>
    </View>
    <View style={s.side}>
      <Text style={[s.amount, person.outstanding > 0 && s.amountDue]}>{money(person.outstanding)}</Text>
      <Text style={s.amountHint}>Outstanding</Text>
      <Icon name="chevron-forward" size={18} color={colors.muted} />
    </View>
  </Pressable>;
}

const s = StyleSheet.create({
  mark: { backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  tabs: { flexDirection: "row", backgroundColor: "#ece7e2", borderRadius: 12, padding: 3 },
  tabIndicator: { position: "absolute", top: 3, bottom: 3, left: 3, borderRadius: 10, backgroundColor: colors.secondary },
  tab: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 2, zIndex: 1 },
  tabText: { fontSize: 14, fontWeight: "600", color: colors.muted },
  tabTextCompact: { fontSize: 12 },
  tabTextActive: { color: colors.secondaryForeground },
  pressed: { opacity: 0.75 },
  addButton: { minHeight: 44, borderRadius: 6, backgroundColor: colors.primary, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 4 },
  addBeside: { minHeight: 48, borderRadius: 12 },
  addLabel: { color: "#ffffff", fontSize: 16, fontWeight: "500" },
  actionsButton: { minHeight: 36, borderRadius: 10, backgroundColor: colors.subtle, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 4 },
  actionsLabel: { fontSize: 13, fontWeight: "700", color: colors.ink },
  menuRoot: { flex: 1, width: "100%", height: "100%" },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  menu: { position: "absolute", width: 280, backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 4, shadowColor: "#333333", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.14, shadowRadius: 18, elevation: 8, borderWidth: 1, borderColor: colors.border },
  actionsMenu: { width: 210 },
  menuItem: { minHeight: 46, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  menuSplit: { borderTopWidth: 1, borderTopColor: colors.border },
  menuLabel: { fontSize: 14, fontWeight: "600", color: colors.ink, flexShrink: 1 },
  card: { ...surface, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  creditCard: { backgroundColor: "#fffafa" },
  tempCard: { backgroundColor: "#fffbeb" },
  vehicleCard: { backgroundColor: colors.surface },
  driverCard: { backgroundColor: colors.surface },
  track: { height: 6, borderRadius: 999, backgroundColor: colors.subtle, overflow: "hidden", marginTop: 8 },
  fill: { height: 6, borderRadius: 999, backgroundColor: colors.success },
  fillWatch: { backgroundColor: colors.orange },
  fillBad: { backgroundColor: colors.primary },
  flex: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: "600", color: colors.ink },
  meta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  stamps: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  side: { alignItems: "flex-end", gap: 2 },
  amount: { fontSize: 14, fontWeight: "700", color: colors.ink },
  amountDue: { color: colors.primary },
  amountHint: { fontSize: 11, color: colors.muted },
});
