import { Tabs } from "expo-router";
import { Pressable } from "react-native";
import { Icon } from "../../../ui/icon";
import { colors } from "../../../ui";
import { homeModule, modulesFor } from "../../../core/navigation";
import { useSession } from "../../../core/session";
import { fonts } from "../../../ui/theme";

export default function TabLayout() {
  const user = useSession(s => s.user);
  const allowed = user ? modulesFor(user) : [];
  const homeTitle = user && user.role !== "owner" && user.role !== "manager" ? allowed.find(module => module.id === homeModule(user.role))?.label ?? "Overview" : "Overview";
  return <Tabs screenOptions={{
    headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted,
    tabBarActiveBackgroundColor: "transparent", tabBarInactiveBackgroundColor: "transparent",
    tabBarStyle: { backgroundColor: "#FFFFFF", borderTopWidth: 0, paddingTop: 8, elevation: 0, shadowColor: "transparent", shadowOpacity: 0 },
    tabBarButton: ({ ref: animatedRef, ...props }) => {
      void animatedRef;
      return <Pressable {...props} android_ripple={{ color: "transparent", borderless: false }} />;
    },
    tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 12 }, sceneStyle: { backgroundColor: colors.background },
  }}>
    <Tabs.Screen name="index" options={{ title: homeTitle, tabBarIcon: ({ focused, size }) => <Icon name="grid-outline" size={size} color={focused ? colors.primary : colors.muted} /> }} />
    <Tabs.Screen name="dsr" options={{ title: "DSR", href: allowed.some(m => m.id === "dsr") ? undefined : null, tabBarIcon: ({ focused, size }) => <Icon name="today-outline" size={size} color={focused ? colors.primary : colors.muted} /> }} />
    <Tabs.Screen name="shifts" options={{ title: "Shifts", href: allowed.some(m => m.id === "shifts") ? undefined : null, tabBarIcon: ({ focused, size }) => <Icon name="timer-outline" size={size} color={focused ? colors.primary : colors.muted} /> }} />
    <Tabs.Screen name="more" options={{ title: "More", tabBarIcon: ({ focused, size }) => <Icon name="apps-outline" size={size} color={focused ? colors.primary : colors.muted} /> }} />
    <Tabs.Screen name="operations" options={{ href: null }} />
    <Tabs.Screen name="money" options={{ href: null }} />
  </Tabs>;
}
