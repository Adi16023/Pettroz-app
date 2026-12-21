import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import * as Location from "expo-location";
import { messageOf } from "../../core/api";
import { readFence, saveFence } from "../../core/fence-store";
import {
  checkFence, DEFAULT_RADIUS, distanceLabel, pointOf, RADIUS_CHOICES,
  type Fence, type GeoPoint,
} from "../../core/geo";
import { useSession } from "../../core/session";
import { ErrorNotice, FilterChips } from "../../ui";
import { HrmsCta, HrmsSoftCard } from "../../ui/hrms-chrome";
import { hrms } from "../../ui/hrms-theme";
import { OsmMap } from "../../ui/osm-map";
import type { MapMarker } from "../../ui/osm-map-html";
import { Text } from "../../ui/typography";
import { colors } from "../../ui/theme";
import { text, type RecordData } from "./shared";

interface Reading extends GeoPoint { accuracy: number | null; mocked: boolean }

async function readPosition(): Promise<Reading> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== "granted") throw new Error("Location permission is off. Allow it in Settings to see where you are.");
  if (!(await Location.hasServicesEnabledAsync())) throw new Error("Turn on the phone's location (GPS) and try again.");
  const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: fix.coords.latitude, lng: fix.coords.longitude, accuracy: fix.coords.accuracy ?? null, mocked: Boolean(fix.mocked) };
}

/**
 * Pump geofence on an OpenStreetMap view. Shows the fence, the phone's live position and,
 * when given, where a punch was recorded. The fence is saved on this device per outlet.
 */
export function PumpLocationCard({ punch }: { punch?: RecordData | null }) {
  const { user, outletId, outlets } = useSession();
  const canEdit = user?.role === "owner" || user?.role === "manager";
  const outletName = outlets.find(o => o.id === outletId)?.name ?? "Pump";
  const [fence, setFence] = useState<Fence | null>(null);
  const [me, setMe] = useState<Reading | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void readFence(outletId).then(value => { if (live) setFence(value); }).catch(() => undefined);
    return () => { live = false; };
  }, [outletId]);

  const locate = useCallback(async () => {
    setBusy(true); setError(null);
    try { setMe(await readPosition()); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }, []);

  async function setPumpHere() {
    setBusy(true); setError(null);
    try {
      const here = await readPosition();
      if (here.accuracy !== null && here.accuracy > 50) throw new Error(`GPS is only accurate to ${Math.round(here.accuracy)} m. Step outside or wait a moment, then try again.`);
      const next: Fence = { lat: here.lat, lng: here.lng, radius: fence?.radius ?? DEFAULT_RADIUS };
      await saveFence(outletId, next);
      setFence(next); setMe(here);
    } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }

  async function changeRadius(value: string) {
    if (!fence) return;
    const next = { ...fence, radius: Number(value) };
    setFence(next);
    await saveFence(outletId, next).catch(() => undefined);
  }

  const punchPoint = punch ? pointOf(punch) : null;
  const meCheck = me && fence ? checkFence(me, fence) : null;
  const punchCheck = punchPoint && fence ? checkFence(punchPoint, fence) : null;

  const markers = ((): MapMarker[] => {
    const list: MapMarker[] = [];
    if (fence) list.push({ lat: fence.lat, lng: fence.lng, label: outletName, color: colors.primary });
    if (me) list.push({ lat: me.lat, lng: me.lng, label: "You are here", color: "#2563eb" });
    if (punchPoint) list.push({ ...punchPoint, label: `${text(punch?.partyName) || "Punch"} checked in`, color: punchCheck?.inside === false ? colors.danger : colors.success });
    return list;
  })();

  const hasMap = Boolean(fence) || Boolean(me) || Boolean(punchPoint);
  let status = "Set the pump location to start geofencing.";
  let tone: string = hrms.muted;
  if (me?.mocked) { status = "Mock location detected. This reading can't be trusted."; tone = colors.danger; }
  else if (meCheck) {
    status = meCheck.inside ? `Inside the fence · ${distanceLabel(meCheck.distance)} from the pump` : `Outside the fence · ${distanceLabel(meCheck.distance)} from the pump`;
    tone = meCheck.inside ? colors.success : colors.danger;
  } else if (fence) status = "Tap “Locate me” to check where you are.";

  return <HrmsSoftCard style={s.card}>
    <View style={s.head}>
      <Text style={s.title}>Pump location</Text>
      {fence ? <Text style={s.meta}>{fence.radius} m fence</Text> : null}
    </View>
    {hasMap ? <OsmMap fence={fence} markers={markers} /> : null}
    <Text style={[s.status, { color: tone }]}>{status}</Text>
    {punchPoint ? <Text style={s.meta}>
      {punchCheck ? `Punch was ${punchCheck.inside ? "inside" : "outside"} the fence (${distanceLabel(punchCheck.distance)} from the pump).` : "Punch location recorded."}
    </Text> : punch ? <Text style={s.meta}>This punch has no GPS location recorded.</Text> : null}
    {me?.accuracy ? <Text style={s.meta}>GPS accuracy about {Math.round(me.accuracy)} m</Text> : null}
    <ErrorNotice message={error} />
    <HrmsCta title="Locate me" variant={fence ? "primary" : "secondary"} busy={busy} onPress={() => { void locate(); }} />
    {canEdit ? <HrmsCta title={fence ? "Move pump pin to my location" : "Set pump here"} variant="secondary" busy={busy} onPress={() => { void setPumpHere(); }} /> : null}
    {canEdit && fence ? <FilterChips value={String(fence.radius)} options={RADIUS_CHOICES.map(r => ({ value: String(r), label: `${r} m` }))} onChange={v => { void changeRadius(v); }} /> : null}
  </HrmsSoftCard>;
}

const s = StyleSheet.create({
  card: { gap: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 16, fontWeight: "700", color: hrms.ink },
  meta: { fontSize: 12, color: hrms.muted },
  status: { fontSize: 14, fontWeight: "600" },
});
