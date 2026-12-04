import { Tabs } from "expo-router";
import { Icon } from "../../../ui/icon";
import { colors } from "../../../ui";
import { AppTabBar } from "../../../ui/tab-bar";
import { homeModule, modulesFor } from "../../../core/navigation";
import { useSession } from "../../../core/session";

export default function TabLayout() {
  const user = useSession(s => s.user);
  const allowed = user ? modulesFor(user) : [];
  const canBill = allowed.some(module => module.id === "billing");
  const homeTitle = user && user.role !== "owner" && user.role !== "manager" ? allowed.find(module => module.id === homeModule(user.role))?.label ?? "Overview" : "Overview";
  return <Tabs
    tabBar={props => <AppTabBar state={props.state} descriptors={props.descriptors as never} emitter={props.emitter as never} navigateToTab={props.navigateToTab} />}
    screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.muted,
      sceneStyle: { backgroundColor: colors.background },
    }}>
    <Tabs.Screen name="index" options={{ title: homeTitle, tabBarIcon: ({ color, size }) => <Icon name="layout-dashboard" size={size} color={String(color)} /> }} />
    <Tabs.Screen name="dsr" options={{ title: "DSR", href: allowed.some(m => m.id === "dsr") ? undefined : null, tabBarIcon: ({ color, size }) => <Icon name="calendar-days" size={size} color={String(color)} /> }} />
    <Tabs.Screen name="billing" options={{
      title: "Billing",
      href: canBill ? undefined : null,
      tabBarLabel: "Billing",
    }} />
    <Tabs.Screen name="shifts" options={{ title: "Shifts", href: allowed.some(m => m.id === "shifts") ? undefined : null, tabBarIcon: ({ color, size }) => <Icon name="timer" size={size} color={String(color)} /> }} />
    <Tabs.Screen name="attendance" options={{
      title: "Attendance",
      href: allowed.some(m => m.id === "attendance") ? undefined : null,
      tabBarIcon: ({ color, size }) => <Icon name="user-check" size={size} color={String(color)} />,
    }} />
    <Tabs.Screen name="more" options={{ href: null }} />
    <Tabs.Screen name="operations" options={{ href: null }} />
    <Tabs.Screen name="money" options={{ href: null }} />
  </Tabs>;
}
