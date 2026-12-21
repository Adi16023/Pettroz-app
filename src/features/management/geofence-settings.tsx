import React, { useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { messageOf } from "../../core/api";
import { readPosition } from "../../core/device-location";
import { DEFAULT_RADIUS, distanceLabel, distanceMeters, fenceOf, RADIUS_CHOICES, type Fence } from "../../core/geo";
import { canViewMap } from "../../core/geo-access";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { Button, ErrorNotice, FilterChips, Label, Loading, Screen, Section } from "../../ui";
import { OsmMap } from "../../ui/osm-map";
import { Text } from "../../ui/typography";
import { colors } from "../../ui/theme";
import { hrms } from "../../ui/hrms-theme";
import { confirmAction, type RecordData } from "./shared";

/** Settings: where staff may check in. Saved on the outlet so every device sees the same area. */
export function GeofenceSettings() {
  const { user, outletId } = useSession();
  const canEdit = user?.role === "owner" || user?.role === "manager";
  const outlets = useResource<RecordData[]>("/api/outlets");
  const write = useWrite();
  const saved = fenceOf(outlets.data?.find(row => row.id === outletId));
  const [draft, setDraft] = useState<Fence | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const fence = draft === undefined ? saved : draft;
  const dirty = draft !== undefined;

  async function pinHere() {
    setBusy(true); setError(null); setDone(false);
    try {
      const here = await readPosition();
      if (here.mocked) throw new Error("A mock location was detected. Turn off fake GPS and try again.");
      if (here.accuracy !== null && here.accuracy > 50) throw new Error(`GPS is only accurate to ${Math.round(here.accuracy)} m. Step outside or wait a moment, then try again.`);
      setDraft({ lat: here.lat, lng: here.lng, radius: fence?.radius ?? DEFAULT_RADIUS, enforce: fence?.enforce ?? false });
    } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }

  async function persist(geo: Fence | null) {
    setError(null);
    try {
      await write.save(`/api/outlets/${outletId}`, { geo: geo ? { lat: geo.lat, lng: geo.lng, radius: geo.radius, enforce: geo.enforce === true } : null }, "PATCH");
      await outlets.refetch();
      setDraft(undefined); setDone(true);
    } catch (e) { setError(messageOf(e)); }
  }

  const moved = saved && fence ? distanceMeters(saved, fence) : 0;
  return <Screen title="Check-in area" subtitle="Where staff can check in" refreshing={outlets.isRefetching} onRefresh={() => { void outlets.refetch(); }}>
    <ErrorNotice message={error ?? (outlets.error ? messageOf(outlets.error) : null)} retry={() => { void outlets.refetch(); }} />
    {outlets.isLoading ? <Loading /> : <>
      {fence && canViewMap(user?.role) ? <OsmMap fence={fence} markers={[{ lat: fence.lat, lng: fence.lng, label: "Pump", color: colors.primary }]} />
        : fence ? null : <Section><Label muted>No check-in area is set. Staff can check in from anywhere until you set one.</Label></Section>}
      {fence ? <Text style={s.meta}>{fence.radius} m around the pump{moved > 1 ? ` · pin moved ${distanceLabel(moved)}` : ""}</Text> : null}
      {canEdit ? <>
        <Button title={fence ? "Move pin to my location" : "Use my current location"} variant="secondary" busy={busy} onPress={() => { void pinHere(); }} />
        {fence ? <>
          <Text style={s.heading}>Radius</Text>
          <FilterChips value={String(fence.radius)} options={RADIUS_CHOICES.map(r => ({ value: String(r), label: `${r} m` }))}
            onChange={v => { setDraft({ ...fence, radius: Number(v) }); setDone(false); }} />
          <View style={s.switchRow}>
            <View style={s.flex}>
              <Text style={s.heading}>Block check-in outside the area</Text>
              <Text style={s.meta}>Off: outside punches are allowed but marked. On: they are rejected.</Text>
            </View>
            <Switch accessibilityLabel="Block check-in outside the area" value={fence.enforce === true} onValueChange={v => { setDraft({ ...fence, enforce: v }); setDone(false); }} />
          </View>
        </> : null}
        {dirty && fence ? <Button title="Save check-in area" busy={write.busy} onPress={() => { void persist(fence); }} /> : null}
        {dirty ? <Button title="Discard changes" variant="secondary" onPress={() => setDraft(undefined)} /> : null}
        {saved && !dirty ? <Button title="Remove check-in area" variant="secondary" busy={write.busy}
          onPress={() => confirmAction("Remove the check-in area?", "Staff will be able to check in from anywhere.", () => { void persist(null); }, true)} /> : null}
        {done ? <Section><Label>Check-in area saved.</Label></Section> : null}
      </> : <Section><Label muted>Only the dealer or a manager can change this area.</Label></Section>}
    </>}
  </Screen>;
}

const s = StyleSheet.create({
  heading: { fontSize: 15, fontWeight: "600", color: hrms.ink },
  meta: { fontSize: 12, color: hrms.muted },
  flex: { flex: 1, gap: 2 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
});
