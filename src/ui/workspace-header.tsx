import { Alert, Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { Text } from "./typography";
import { Icon as Ionicons } from "./icon";
import { useSession } from "../core/session";
import { roleLabel } from "../core/navigation";
import { Picker } from "./index";
import { colors } from "./theme";

export function WorkspaceHeader() {
  const { user, outlets, outletId, setOutlet, logout } = useSession();
  const switchOutlet = (id: string) => {
    if (id === outletId) return;
    const message = "Unsaved entries will be discarded. Saved records stay in their original outlet.";
    if (Platform.OS === "web") {
      if (window.confirm(message)) setOutlet(id);
    } else Alert.alert("Switch outlet?", message, [{ text: "Stay here", style: "cancel" }, { text: "Switch", onPress: () => setOutlet(id) }]);
  };
  const signOut = () => {
    if (Platform.OS === "web") {
      if (window.confirm("Sign out of Petroz?")) void logout();
    } else Alert.alert("Sign out?", "Unsaved entries will be discarded. You can sign back in using your existing account.", [{ text: "Cancel", style: "cancel" }, { text: "Sign out", style: "destructive", onPress: () => { void logout(); } }]);
  };
  return <View style={s.header}>
    <View style={{ gap: 5 }}><Image source={require("../../assets/wordmark.png")} style={{ width: 100, height: 27 }} resizeMode="contain" accessibilityLabel="Pettroz" /><Text style={s.pillText}>{user ? roleLabel(user.role) : ""}</Text></View>
    <View style={{ flex: 1 }}>{user?.role !== "super_admin" && outlets.length ? <Picker compact label="OUTLET" value={outletId} options={outlets.map(outlet => ({ label: outlet.name, value: outlet.id }))} onChange={switchOutlet} /> : <Text style={s.caption}>{user?.name}</Text>}</View>
    <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={signOut} hitSlop={8} style={s.account}><Ionicons name="log-out-outline" size={22} color={colors.ink} /></Pressable>
  </View>;
}
const s = StyleSheet.create({
  header: { flexDirection: "row", paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, gap: 14, alignItems: "center", backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderColor: colors.border },
  top: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8, flexWrap: "wrap" },
  brand: { fontWeight: "900", fontSize: 25, letterSpacing: -1, color: colors.ink },
  pill: { borderRadius: 6, backgroundColor: colors.primaryLight, padding: 5, paddingHorizontal: 8 },
  pillText: { color: colors.primary, fontSize: 10, fontWeight: "700" },
  account: { width: 44, height: 44, borderRadius: 6, backgroundColor: colors.subtle, justifyContent: "center", alignItems: "center" },
  caption: { color: colors.muted, fontSize: 12 },
});
