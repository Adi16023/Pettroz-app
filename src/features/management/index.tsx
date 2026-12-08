import React from "react";
import { useSession } from "../../core/session";
import { Empty, Label, Screen, Section } from "../../ui";
import { AttendanceScreen } from "./attendance";
import { AttendancePolicies } from "./policies";
import { AdminUsersScreen, AuditScreen, ContactsScreen, OffersScreen, StaffScreen, SupportScreen } from "./people";
import { SettingsScreen } from "./settings";
import { canOpenManagement } from "./model";
export { canOpenManagement } from "./model";

function businessProfileComplete(user: { businessType?: string | null; businessName?: string | null; officeAddress?: string | null }) {
  return Boolean(user.businessType?.trim() && user.businessName?.trim() && user.officeAddress?.trim());
}

export function ManagementScreen({ module }: { module: string }) {
  const { user, outletId } = useSession();
  if (!user || !canOpenManagement(module, user)) return <Screen title="Access restricted"><Section><Label>This module is not available for your role.</Label></Section></Screen>;
  if (!outletId && user.role === "attendance" && module === "attendance") {
    return <AttendancePolicies forceBusinessProfile />;
  }
  if (!outletId && !["support", "admin-support", "admin-users"].includes(module)) return <Screen title="Select an outlet">
    <Empty text="Choose an outlet to view this module." />
  </Screen>;
  if (module === "attendance" && user.role === "attendance" && !businessProfileComplete(user)) {
    return <AttendancePolicies forceBusinessProfile />;
  }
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
