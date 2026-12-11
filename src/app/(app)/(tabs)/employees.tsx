import { useSession } from "../../../core/session";
import { EmployeesHub } from "../../../features/management/employees-hub";
import { AttendancePolicies } from "../../../features/management/policies";
import { HrmsWorkspace } from "../../../features/management/hrms-mode";

function businessProfileComplete(user: { businessType?: string | null; businessName?: string | null; officeAddress?: string | null }) {
  return Boolean(user.businessType?.trim() && user.businessName?.trim() && user.officeAddress?.trim());
}

export default function EmployeesTab() {
  const { user, outletId } = useSession();
  if (!user) return null;
  if (user.role === "attendance" && (!outletId || !businessProfileComplete(user))) return <AttendancePolicies forceBusinessProfile />;
  return <HrmsWorkspace><EmployeesHub /></HrmsWorkspace>;
}
