import React, { useCallback, useEffect, useState } from "react";
import { Alert, BackHandler } from "react-native";
import { usePreventRemove, useNavigation } from "expo-router/react-navigation";
import { Button, ErrorNotice, Field, Label, Loading, Row, Section } from "../../ui";
import { messageOf } from "../../core/api";
import type { User } from "../../core/types";

export const managers = (user: User | null) => !!user && ["owner", "manager", "super_admin"].includes(user.role);
const defaults: Record<string, string[]> = {
  cashier: ["nozzle_readings", "fuel_sales", "payment_entry", "cash_handling", "cash_reconciliation", "credit_sale", "invoice_generation", "thermal_printing", "shift_closing", "expenses", "salary_advance"],
  pump_boy: ["customer_service"], supervisor: ["attendance", "customer_service", "reports"],
  air_boy: ["customer_service"], dsm: ["fuel_sales", "lubricant_sales", "fmcg_sales", "customer_service", "invoice_generation"],
};
export function permitted(user: User | null, permission: string) {
  if (managers(user)) return true;
  return user?.role === "staff" && !user.permissionRevokes.includes(permission)
    && (user.permissionGrants.includes(permission) || (defaults[user.staffType ?? "custom"] ?? []).includes(permission));
}
export function useFormBack(back: () => void, dirty: boolean, busy = false, active = true) {
  const navigation = useNavigation();
  const close = useCallback(() => {
    if (busy) return;
    if (!dirty) return back();
    Alert.alert("Discard changes?", "Unsaved changes will be lost.", [
      { text: "Keep editing", style: "cancel" }, { text: "Discard", style: "destructive", onPress: back },
    ]);
  }, [back, busy, dirty]);
  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { close(); return true; });
    return () => subscription.remove();
  }, [close, active]);
  usePreventRemove(active && (dirty || busy), ({ data }) => {
    if (busy) return;
    Alert.alert("Discard changes?", "Unsaved changes will be lost.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  return close;
}
export function useClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
export function useDirtyGuard(dirty: boolean, busy = false) {
  const navigation = useNavigation();
  usePreventRemove(dirty || busy, ({ data }) => {
    if (busy) return;
    Alert.alert("Discard changes?", "Unsaved changes will be lost.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ]);
  });
}
export function Numeric({ label, value, onChange, disabled = false }: { label: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return <Field label={label} value={value} onChangeText={onChange} keyboardType="decimal-pad" editable={!disabled} />;
}
export function CheckList({ title, options, value, onChange }: { title: string; options: { id: string; name: string }[]; value: string[]; onChange: (ids: string[]) => void }) {
  return <Section title={title}>{options.map(option => <Button key={option.id} title={`${value.includes(option.id) ? "✓ " : ""}${option.name}`}
    variant="secondary" onPress={() => onChange(value.includes(option.id) ? value.filter(id => id !== option.id) : [...value, option.id])} />)}
    {!options.length && <Label muted>No available choices.</Label>}</Section>;
}
export function QueryState({ query }: { query: { isLoading?: boolean; isPending?: boolean; error: unknown; refetch: () => unknown } }) {
  if (query.isPending || query.isLoading) return <Loading />;
  if (query.error) return <ErrorNotice message={messageOf(query.error)} retry={() => { void query.refetch(); }} />;
  return null;
}
export function useFeedback() {
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return { notice, error, setNotice, setError, fail: (failure: unknown) => setError(messageOf(failure)) };
}
export function FormActions({ busy, close, save, title = "Save" }: { busy: boolean; close: () => void; save: () => void; title?: string }) {
  return <Row><Button title="Cancel" variant="secondary" disabled={busy} onPress={close} /><Button title={title} busy={busy} onPress={save} /></Row>;
}
