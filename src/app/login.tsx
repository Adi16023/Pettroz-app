import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../ui/typography";
import { Redirect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "../core/session";
import { Button, ErrorNotice, Field, Loading, colors } from "../ui";
import { Icon } from "../ui/icon";

export default function Login() {
  const { user, ready, login, busy, error } = useSession();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  if (!ready) return <Loading />;
  if (user) return <Redirect href="/" />;
  return <SafeAreaView style={s.page}><KeyboardAvoidingView style={s.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <View style={s.brand}><Image source={require("../../assets/wordmark.png")} style={{ width: 170, height: 50 }} resizeMode="contain" accessibilityLabel="Pettroz" /></View>
      <View style={s.form}><Text accessibilityRole="header" style={s.formTitle}>Sign in</Text>
        <Field label="Phone number" icon="call-outline" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" autoCapitalize="none" placeholder="Registered mobile" editable={!busy} />
        <Field label="Password" icon="lock-closed-outline" value={password} onChangeText={setPassword} secureTextEntry={!visible} autoComplete="current-password" autoCapitalize="none" placeholder="Enter your password" editable={!busy}
          trailing={<Pressable accessibilityRole="button" accessibilityLabel={visible ? "Hide password" : "Show password"} onPress={() => setVisible(!visible)} style={s.passwordToggle}><Icon name={visible ? "eye-off-outline" : "eye-outline"} size={18} color={colors.muted} /></Pressable>}
          onSubmitEditing={() => { if (phone && password && !busy) void login(phone, password).catch(() => undefined); }} />
        <Pressable disabled accessibilityRole="button" accessibilityState={{ disabled: true }} style={s.forgot}><Text style={s.forgotText}>Forgot password?</Text></Pressable>
        <ErrorNotice message={error} />
        {error?.includes("secure storage could not be cleared") ? <Button title="Remove saved login" variant="secondary" onPress={() => { void useSession.getState().logout(); }} /> : null}
        <Button title="Sign in" busy={busy} disabled={!phone.trim() || !password} onPress={() => { void login(phone, password).catch(() => undefined); }} />
      </View>
    </ScrollView>
  </KeyboardAvoidingView></SafeAreaView>;
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, padding: 24, paddingVertical: 48, justifyContent: "center", maxWidth: 448, width: "100%", alignSelf: "center", gap: 40 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  form: { gap: 24 },
  passwordToggle: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  forgot: { alignSelf: "flex-end", opacity: 0.5 },
  forgotText: { color: colors.primary, fontSize: 16 },
  formTitle: { fontSize: 32, fontWeight: "600", letterSpacing: -0.8, color: colors.ink, marginBottom: 8 },
});
