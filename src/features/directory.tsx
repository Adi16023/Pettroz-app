import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "../ui/typography";
import { router } from "expo-router";
import { Icon } from "../ui/icon";
import { modulesFor, type Area } from "../core/navigation";
import { useSession } from "../core/session";
import { surface } from "../ui/theme";
import { Empty, Screen, colors } from "../ui";

const headings = { overview: "Overview", operations: "Operations", money: "Money & accounts", more: "Tools" };
export function Directory({ area }: { area: Area }) {
  const user = useSession(s => s.user);
  if (!user) return null;
  const allowed = modulesFor(user);
  const items = allowed.filter(item => allowed.length <= 3 || item.area === area);
  return <Screen title={headings[area]}>
    <View style={s.grid}>{items.map(module => <Pressable key={module.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/module/[module]", params: { module: module.id } })} style={({ pressed }) => [s.tile, pressed && { opacity: 0.7 }]}>
      <View style={s.icon}><Icon name={module.icon} size={24} color={colors.primary} /></View>
      <Text style={s.label}>{module.label}</Text><Text style={s.description}>{module.description}</Text>
      <View style={{ marginTop: 5 }}><Icon name="arrow-forward" size={17} color={colors.muted} /></View>
    </Pressable>)}</View>
    {!items.length ? <Empty text="No tools available." /> : null}
  </Screen>;
}
export function MoreDirectory() {
  const user = useSession(s => s.user);
  if (!user) return null;
  const items = modulesFor(user).filter(item => item.area === "more" && !["staff", "contacts", "attendance"].includes(item.id));
  return <Screen title="More">
    {items.length ? <View style={s.list}>{items.map(module => <Pressable key={module.id} accessibilityRole="button"
      onPress={() => router.push({ pathname: "/module/[module]", params: { module: module.id } })}
      style={({ pressed }) => [s.listItem, pressed && { opacity: 0.7 }]}>
      <View style={s.listIcon}><Icon name={module.icon} size={21} color={colors.primary} /></View>
      <Text style={s.listLabel}>{module.label}</Text>
      <Icon name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>)}</View> : <Empty text="No books tools available." />}
  </Screen>;
}
const s = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { ...surface, flexBasis: "46%", flexGrow: 1, minWidth: 130, maxWidth: 280, padding: 16, gap: 9 },
  icon: { width: 40, height: 40, backgroundColor: colors.subtle, borderRadius: 10, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  label: { fontSize: 16, fontWeight: "600", color: colors.ink }, description: { fontSize: 14, lineHeight: 21, color: colors.muted },
  list: { gap: 2 },
  listItem: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.border },
  listIcon: { width: 40, height: 40, backgroundColor: colors.primaryLight, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  listLabel: { flex: 1, fontSize: 15, fontWeight: "500", color: colors.ink },
});
