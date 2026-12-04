import { Redirect, Stack } from "expo-router";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "../../core/session";
import { WorkspaceHeader } from "../../ui/workspace-header";
import { colors, Loading } from "../../ui";
import { fonts } from "../../ui/theme";

export default function AppLayout() {
  const { user, ready, outletId } = useSession();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/login" />;
  return <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.background }}>
    <WorkspaceHeader />
    <View key={`${user.id}:${outletId}`} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, headerShadowVisible: false, headerTintColor: colors.ink, headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { fontFamily: fonts.semibold, fontWeight: "normal", fontSize: 18 }, headerBackButtonDisplayMode: "minimal" }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="module/[module]" options={{ title: "Workspace" }} />
      </Stack>
    </View>
  </SafeAreaView>;
}
