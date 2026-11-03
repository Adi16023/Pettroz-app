import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "../ui/typography";
import { router } from "expo-router";
import { Icon as Ionicons } from "../ui/icon";
import { modulesFor, type Area } from "../core/navigation";
import { useSession } from "../core/session";
import { Empty, Field, Screen, colors } from "../ui";

const headings = { overview: "Overview", operations: "Operations", money: "Money & accounts", more: "Tools" };
export function Directory({ area }: { area: Area }) {
  const user = useSession(s => s.user);
  const [search, setSearch] = useState("");
  if (!user) return null;
  const allowed = modulesFor(user);
  const items = allowed.filter(item => (allowed.length <= 3 || item.area === area) && `${item.label} ${item.description}`.toLowerCase().includes(search.toLowerCase()));
  return <Screen title={headings[area]}>
    <Field label="Find a tool" placeholder="Search your tools" value={search} onChangeText={setSearch} autoCapitalize="none" />
    <View style={s.grid}>{items.map(module => <Pressable key={module.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/module/[module]", params: { module: module.id } })} style={({ pressed }) => [s.tile, pressed && { opacity: 0.7 }]}>
      <View style={s.icon}><Ionicons name={module.icon} size={24} color={colors.primary} /></View>
      <Text style={s.label}>{module.label}</Text><Text style={s.description}>{module.description}</Text>
      <Ionicons name="arrow-forward" size={17} color={colors.muted} style={{ marginTop: 5 }} />
    </Pressable>)}</View>
    {!items.length ? <Empty text="No matching tools." /> : null}
  </Screen>;
}
const s = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { flexBasis: "46%", flexGrow: 1, minWidth: 130, maxWidth: 280, padding: 16, backgroundColor: colors.surface, borderRadius: 8, borderWidth: 1, borderColor: colors.border, gap: 9 },
  icon: { width: 40, height: 40, backgroundColor: colors.subtle, borderRadius: 6, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  label: { fontSize: 16, fontWeight: "600", color: colors.ink }, description: { fontSize: 14, lineHeight: 21, color: colors.muted },
});
