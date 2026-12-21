import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSession } from "../../core/session";
import { Screen } from "../../ui";
import { HrmsCta, HrmsListCard, HrmsPageHeader, HrmsSoftCard } from "../../ui/hrms-chrome";
import { Text } from "../../ui/typography";
import { hrms } from "../../ui/hrms-theme";
import { AttendancePolicies } from "./policies";
import { GeofenceSettings } from "./geofence-settings";
import { useNestedDismiss } from "./shared";
import type { IconName } from "../../ui/icon";

type Pane = "menu" | "business" | "policies" | "geofence";

export function SettingsHub() {
  const user = useSession(s => s.user);
  const [pane, setPane] = useState<Pane>("menu");
  useNestedDismiss(pane !== "menu", () => setPane("menu"));

  if (pane === "policies" || pane === "business") {
    return <View style={{ flex: 1 }}>
      <AttendancePolicies forceBusinessProfile={pane === "business"} />
    </View>;
  }

  if (pane === "geofence") return <View style={{ flex: 1 }}><GeofenceSettings /></View>;

  const items: { key: Pane | "profile"; label: string; hint: string; icon: IconName; onPress: () => void }[] = [
    {
      key: "business",
      label: "Business profile",
      hint: user?.businessName || "Type, name and office address",
      icon: "business-outline",
      onPress: () => setPane("business"),
    },
    {
      key: "policies",
      label: "Attendance policies",
      hint: "General, leave, payroll and user preferences",
      icon: "settings-outline",
      onPress: () => setPane("policies"),
    },
    {
      key: "geofence",
      label: "Check-in area",
      hint: "Pump location and radius for staff check-in",
      icon: "map-pin",
      onPress: () => setPane("geofence"),
    },
  ];

  return <Screen title="" showHeading={false}>
    <HrmsPageHeader title="Settings" subtitle="Workspace preferences" />
    <HrmsSoftCard style={s.hero}>
      <Text style={s.heroTitle}>{user?.businessName || "Attendance workspace"}</Text>
      <Text style={s.heroMeta}>{user?.businessType || "Business type not set"}</Text>
      <Text style={s.heroMeta}>{user?.officeAddress || "Office address not set"}</Text>
      <HrmsCta title="Edit business profile" onPress={() => setPane("business")} />
    </HrmsSoftCard>
    <View style={s.list}>
      {items.map(item => (
        <HrmsListCard
          key={item.key}
          title={item.label}
          subtitle={item.hint}
          icon={item.icon}
          onPress={item.onPress}
        />
      ))}
    </View>
  </Screen>;
}

const s = StyleSheet.create({
  hero: { gap: 8 },
  heroTitle: { fontSize: 20, fontWeight: "700", color: hrms.ink },
  heroMeta: { fontSize: 13, color: hrms.muted },
  list: { gap: 10 },
});
