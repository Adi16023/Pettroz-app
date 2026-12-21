import React, { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../core/api";
import { readPosition, type Reading } from "../../core/device-location";
import { checkFence, distanceLabel, fenceOf, pointOf } from "../../core/geo";
import { canViewMap } from "../../core/geo-access";
import { useResource } from "../../core/query";
import { useSession } from "../../core/session";
import { ErrorNotice } from "../../ui";
import { HrmsCta, HrmsSoftCard } from "../../ui/hrms-chrome";
import { hrms } from "../../ui/hrms-theme";
import { OsmMap } from "../../ui/osm-map";
import type { MapMarker } from "../../ui/osm-map-html";
import { Text } from "../../ui/typography";
import { colors } from "../../ui/theme";
import { text, type RecordData } from "./shared";

/**
 * The outlet's check-in area (set in Settings) on an OpenStreetMap view, with the phone's live
 * position and, when given, where a punch was recorded.
 */
export function PumpLocationCard({ punch }: { punch?: RecordData | null }) {
  const outletId = useSession(s => s.outletId);
  const role = useSession(s => s.user?.role);
  const outlets = useResource<RecordData[]>("/api/outlets");
  const outlet = outlets.data?.find(row => row.id === outletId);
  const fence = fenceOf(outlet);
  const [me, setMe] = useState<Reading | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locate = useCallback(async () => {
    setBusy(true); setError(null);
    try { setMe(await readPosition()); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }, []);

  const punchPoint = punch ? pointOf(punch) : null;
  const meCheck = me && fence ? checkFence(me, fence) : null;
  const punchCheck = punchPoint && fence ? checkFence(punchPoint, fence) : null;
  const markers: MapMarker[] = [];
  if (fence) markers.push({ lat: fence.lat, lng: fence.lng, label: text(outlet?.name) || "Pump", color: colors.primary });
  if (me) markers.push({ lat: me.lat, lng: me.lng, label: "You are here", color: "#2563eb" });
  if (punchPoint) markers.push({ ...punchPoint, label: `${text(punch?.partyName) || "Punch"} checked in`, color: punchCheck?.inside === false ? colors.danger : colors.success });

  let status = "No check-in area yet. Set one in Settings → Check-in area.";
  let tone: string = hrms.muted;
  if (me?.mocked) { status = "Mock location detected. This reading can't be trusted."; tone = colors.danger; }
  else if (meCheck) {
    status = `${meCheck.inside ? "Inside" : "Outside"} the area · ${distanceLabel(meCheck.distance)} from the pump`;
    tone = meCheck.inside ? colors.success : colors.danger;
  } else if (fence) status = "Tap “Locate me” to check where you are.";

  if (!canViewMap(role)) return null;

  return <HrmsSoftCard style={s.card}>
    <View style={s.head}>
      <Text style={s.title}>Check-in area</Text>
      {fence ? <Text style={s.meta}>{fence.radius} m{fence.enforce ? " · enforced" : ""}</Text> : null}
    </View>
    {fence || me || punchPoint ? <OsmMap fence={fence} markers={markers} /> : null}
    <Text style={[s.status, { color: tone }]}>{status}</Text>
    {punchPoint ? <Text style={s.meta}>
      {punchCheck ? `Punch was ${punchCheck.inside ? "inside" : "outside"} the area (${distanceLabel(punchCheck.distance)} from the pump).` : "Punch location recorded."}
    </Text> : punch ? <Text style={s.meta}>This punch has no GPS location recorded.</Text> : null}
    {me?.accuracy ? <Text style={s.meta}>GPS accuracy about {Math.round(me.accuracy)} m</Text> : null}
    <ErrorNotice message={error ?? (outlets.error ? messageOf(outlets.error) : null)} />
    <HrmsCta title="Locate me" variant={fence ? "primary" : "secondary"} busy={busy} onPress={() => { void locate(); }} />
  </HrmsSoftCard>;
}

const s = StyleSheet.create({
  card: { gap: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 16, fontWeight: "700", color: hrms.ink },
  meta: { fontSize: 12, color: hrms.muted },
  status: { fontSize: 14, fontWeight: "600" },
});
