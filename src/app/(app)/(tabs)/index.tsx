import { useSession } from "../../../core/session";
import { homeModule } from "../../../core/navigation";
import { ModuleScreen } from "../../../features/module-screen";
import { AttendanceHome } from "../../../features/management/attendance-home";
import { AttendancePolicies } from "../../../features/management/policies";
import { isTenantRole } from "../../../core/roles";

function businessProfileComplete(user: { businessType?: string | null; businessName?: string | null; officeAddress?: string | null }) {
  return Boolean(user.businessType?.trim() && user.businessName?.trim() && user.officeAddress?.trim());
}

export default function Home() {
  const { user, outletId } = useSession();
  if (!user) return null;
  if (isTenantRole(user.role)) {
    if (!outletId || !businessProfileComplete(user)) return <AttendancePolicies forceBusinessProfile />;
    return <AttendanceHome />;
  }
  return <ModuleScreen module={homeModule(user.role)} />;
}
