import React from "react";
import { router } from "expo-router";
import { useSession } from "../../core/session";
import { Button, Empty, Label, Screen, Section } from "../../ui";
import { AttendanceScreen } from "./attendance";
import { AdminUsersScreen, AuditScreen, ContactsScreen, OffersScreen, StaffScreen, SupportScreen } from "./people";
import { SettingsScreen } from "./settings";
import { canOpenManagement } from "./model";
export { canOpenManagement } from "./model";

export function ManagementScreen({ module }: { module: string }) {
  const { user, outletId } = useSession();
  if (!user || !canOpenManagement(module, user)) return <Screen title="Access restricted"><Section><Label>This module is not available for your role.</Label></Section></Screen>;
  if (!outletId && !["support", "admin-support", "admin-users"].includes(module)) return <Screen title={user.role === "attendance" ? "Attendance workspace" : "Select an outlet"}>
    <Empty text={user.role === "attendance" ? "This standalone attendance login has no outlet workspace. The web app also skips loading workforce and punches for this role. The current backend returns no accessible outlets and requires an authorized outlet for attendance records. Contact your administrator or use Support; no global workforce data is exposed." : "Choose an outlet to view this module."} />
    {user.role === "attendance" ? <Button title="Contact support" onPress={() => router.push({ pathname: "/module/[module]", params: { module: "support" } })} /> : null}
  </Screen>;
  switch (module) {
    case "staff": return <StaffScreen />;
    case "attendance": return <AttendanceScreen />;
    case "contacts": return <ContactsScreen />;
    case "offers": return <OffersScreen />;
    case "settings": return <SettingsScreen />;
    case "support": return <SupportScreen />;
    case "audit": return <AuditScreen />;
    case "admin-users": return <AdminUsersScreen />;
    case "admin-support": return <SupportScreen admin />;
    default: return <Screen title="Unavailable"><Empty text="Unknown management module." /></Screen>;
  }
}
