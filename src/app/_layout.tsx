import { useEffect, useState } from "react";
import { ActivityIndicator, AppState, Platform, View } from "react-native";
import { useFonts } from "expo-font";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Inter_800ExtraBold } from "@expo-google-fonts/inter/800ExtraBold";
import { Inter_900Black } from "@expo-google-fonts/inter/900Black";
import { Stack, ErrorBoundaryProps } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClientProvider, focusManager, useIsFetching } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { queryClient } from "../core/query";
import { useSession } from "../core/session";
import { sessionExpiresAt } from "../core/session-time";
import { Button, colors } from "../ui";
import { Text } from "../ui/typography";
import { BrandLoader, LANDING_SPLASH_MIN_MS } from "../ui/brand-loader";
import { ConfirmProvider } from "../ui/confirm";

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <View style={{ flex: 1, justifyContent: "center", padding: 28, gap: 20, backgroundColor: colors.background }}>
    <Text style={{ color: colors.ink, fontSize: 24, fontWeight: "700" }}>Let&apos;s try that again</Text>
    <Text style={{ color: colors.muted }}>{error.message}</Text><Button title="Reload screen" onPress={retry} />
  </View>;
}

function RootNavigator() {
  const landingSplash = useSession(s => s.landingSplash);
  const brandSplash = useSession(s => s.brandSplash);
  const finishLandingSplash = useSession(s => s.finishLandingSplash);
  const fetching = useIsFetching();
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const showSplash = landingSplash || brandSplash;

  const [splashActive, setSplashActive] = useState(landingSplash);
  if (splashActive !== landingSplash) {
    setSplashActive(landingSplash);
    setMinimumElapsed(false);
  }

  useEffect(() => {
    if (!landingSplash) return;
    const timer = setTimeout(() => setMinimumElapsed(true), LANDING_SPLASH_MIN_MS);
    return () => clearTimeout(timer);
  }, [landingSplash]);

  useEffect(() => {
    if (landingSplash && minimumElapsed && fetching === 0) finishLandingSplash();
  }, [landingSplash, minimumElapsed, fetching, finishLandingSplash]);

  return <View style={{ flex: 1 }}>
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: "slide_from_right" }} />
    {showSplash ? <BrandLoader /> : null}
  </View>;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold,
    Inter_700Bold, Inter_800ExtraBold, Inter_900Black,
  });
  const token = useSession(s => s.token);
  useEffect(() => { void useSession.getState().restore(); }, []);
  useEffect(() => {
    const check = () => {
      if (token && useSession.getState().token === token && sessionExpiresAt(token) <= Date.now()) {
        void useSession.getState().logout("Your session has expired. Please sign in again.");
      }
    };
    const wait = token ? sessionExpiresAt(token) - Date.now() : Number.POSITIVE_INFINITY;
    const timeout = Number.isFinite(wait) ? setTimeout(check, Math.max(0, wait)) : undefined;
    const listener = AppState.addEventListener("change", state => {
      if (Platform.OS !== "web") focusManager.setFocused(state === "active");
      if (state === "active") check();
    });
    return () => { clearTimeout(timeout); listener.remove(); };
  }, [token]);
  if (fontError) throw fontError;
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center" }}><ActivityIndicator color={colors.primary} accessibilityLabel="Loading application fonts" /></View>;
  return <SafeAreaProvider><QueryClientProvider client={queryClient}>
    <StatusBar style="dark" />
    <RootNavigator />
  </QueryClientProvider></SafeAreaProvider>;
}
