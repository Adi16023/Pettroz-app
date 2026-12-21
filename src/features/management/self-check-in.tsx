import React, { useCallback, useEffect, useState } from "react";
import { Platform, StyleSheet } from "react-native";
import { messageOf, scoped } from "../../core/api";
import { readPosition, type Reading } from "../../core/device-location";
import { distanceLabel, fenceOf, withinRange, type RangeCheck } from "../../core/geo";
import { today } from "../../core/format";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { ErrorNotice } from "../../ui";
import { HrmsCta, HrmsSoftCard } from "../../ui/hrms-chrome";
import { hrms } from "../../ui/hrms-theme";
import { Text } from "../../ui/typography";
import { colors } from "../../ui/theme";
import { attendanceDay } from "./attendance-calculations";
import { text, type RecordData } from "./shared";

const clock = (value: unknown) => new Date(text(value)).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });

const REASON: Record<string, string> = {
  outside: "You are outside the check-in area. Move closer to the pump.",
  weak: "GPS signal is too weak to confirm you're inside. Step outside or wait a moment, then refresh.",
  mocked: "A fake or mocked location was detected, so check-in is blocked.",
};

/**
 * Self check-in for the signed-in user. Shows distance only (no map). The Check in button is
 * enabled only when a fresh GPS reading puts the person safely inside the check-in area.
 */
export function SelfCheckInCard() {
  const { user, outletId } = useSession();
  const outlets = useResource<RecordData[]>("/api/outlets");
  const own = useResource<RecordData[]>(user ? scoped(`/api/attendance?partyId=${encodeURIComponent(user.id)}`, outletId) : null);
  const write = useWrite();
  const fence = fenceOf(outlets.data?.find(row => row.id === outletId));
  const [reading, setReading] = useState<Reading | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setBusy(true); setError(null);
    try { setReading(await readPosition()); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }, []);
  const hasFence = Boolean(fence);
  useEffect(() => {
    if (!hasFence) return;
    const id = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(id);
  }, [hasFence, refresh]);

  if (!user) return null;
  const punch = (own.data ?? []).find(row => attendanceDay(row.checkIn) === today());
  const check: RangeCheck | null = reading && fence ? withinRange(reading, fence, reading.accuracy, reading.mocked) : null;
  // With no area set there is nothing to lock to, so check-in stays open.
  const allowed = !fence || Boolean(check?.ok);

  async function checkIn() {
    setError(null);
    try {
      setBusy(true);
      const fresh = fence ? await readPosition() : null;
      if (fence && fresh) {
        setReading(fresh);
        const again = withinRange(fresh, fence, fresh.accuracy, fresh.mocked);
        if (!again.ok) { setError(REASON[again.reason]); return; }
      }
      await write.save("/api/attendance", {
        outletId,
        ...(fresh ? { lat: fresh.lat, lng: fresh.lng, accuracy: fresh.accuracy, mocked: fresh.mocked } : {}),
        device: Platform.OS === "ios" ? "iPhone app" : "Android app",
      });
      await own.refetch();
    } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }

  async function checkOut() {
    if (!punch) return;
    setError(null);
    try {
      await write.save(`/api/attendance/${punch.id}`, { checkOut: true, at: new Date().toISOString() }, "PATCH");
      await own.refetch();
    } catch (e) { setError(messageOf(e)); }
  }

  let status = "";
  let tone: string = hrms.muted;
  if (punch) { status = punch.checkOut ? `Checked in ${clock(punch.checkIn)} · out ${clock(punch.checkOut)}` : `Checked in at ${clock(punch.checkIn)}`; tone = colors.success; }
  else if (!fence) status = "No check-in area is set, so you can check in from anywhere.";
  else if (!reading) status = busy ? "Finding your location…" : "Tap refresh to find your location.";
  else if (check?.ok) { status = `You are inside the check-in area · ${distanceLabel(check.distance)} from the pump`; tone = colors.success; }
  else if (check) { status = `${REASON[check.reason]} (${distanceLabel(check.distance)} away)`; tone = colors.danger; }

  return <HrmsSoftCard style={s.card}>
    <Text style={s.title}>Check in at the pump</Text>
    <Text style={[s.status, { color: tone }]}>{status}</Text>
    {fence && !punch ? <Text style={s.meta}>Allowed within {fence.radius} m of the pump</Text> : null}
    <ErrorNotice message={error ?? (write.error && !error ? write.error : null)} />
    {punch && !punch.checkOut ? <HrmsCta title="Check out" busy={write.busy} onPress={() => { void checkOut(); }} /> : null}
    {!punch ? <>
      <HrmsCta title="Check in" disabled={!allowed} busy={busy || write.busy} onPress={() => { void checkIn(); }} />
      {fence ? <HrmsCta title="Refresh my location" variant="secondary" disabled={busy} onPress={() => { void refresh(); }} /> : null}
    </> : null}
  </HrmsSoftCard>;
}

const s = StyleSheet.create({
  card: { gap: 10 },
  title: { fontSize: 16, fontWeight: "700", color: hrms.ink },
  status: { fontSize: 14, fontWeight: "600" },
  meta: { fontSize: 12, color: hrms.muted },
});
