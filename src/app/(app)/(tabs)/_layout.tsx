import { Tabs } from "expo-router";
import { Icon as Ionicons } from "../../../ui/icon";
import { colors } from "../../../ui";
import { homeModule, modulesFor } from "../../../core/navigation";
import { useSession } from "../../../core/session";
import { fonts } from "../../../ui/theme";

export default function TabLayout() {
  const user = useSession(s => s.user);
  const allowed = user ? modulesFor(user) : [];
  const broad = allowed.length > 3;
  const homeTitle = user && user.role !== "owner" && user.role !== "manager" ? allowed.find(module => module.id === homeModule(user.role))?.label ?? "Overview" : "Overview";
  return <Tabs screenOptions={{
    headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted,
    tabBarStyle: { backgroundColor: "#FFFFFF", borderTopColor: colors.border, paddingTop: 8 },
    tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 12 }, sceneStyle: { backgroundColor: colors.background },
  }}>
    <Tabs.Screen name="index" options={{ title: homeTitle, tabBarIcon: ({ focused, size }) => <Ionicons name="grid-outline" size={size} color={focused ? colors.primary : colors.muted} /> }} />
    <Tabs.Screen name="operations" options={{ title: "Operations", href: broad && allowed.some(m => m.area === "operations") ? undefined : null, tabBarIcon: ({ focused, size }) => <Ionicons name="flash-outline" size={size} color={focused ? colors.primary : colors.muted} /> }} />
    <Tabs.Screen name="money" options={{ title: "Money", href: broad && allowed.some(m => m.area === "money") ? undefined : null, tabBarIcon: ({ focused, size }) => <Ionicons name="wallet-outline" size={size} color={focused ? colors.primary : colors.muted} /> }} />
    <Tabs.Screen name="more" options={{ title: broad ? "More" : "Tools", tabBarIcon: ({ focused, size }) => <Ionicons name="apps-outline" size={size} color={focused ? colors.primary : colors.muted} /> }} />
  </Tabs>;
}
