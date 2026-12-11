import { useSession } from "../../../core/session";
import { AttendanceLeaveScreen } from "../../../features/management/attendance";
import { AttendancePolicies } from "../../../features/management/policies";

function businessProfileComplete(user: { businessType?: string | null; businessName?: string | null; officeAddress?: string | null }) {
  return Boolean(user.businessType?.trim() && user.businessName?.trim() && user.officeAddress?.trim());
}

export default function LeaveTab() {
  const { user, outletId } = useSession();
  if (!user) return null;
  if (user.role === "attendance" && (!outletId || !businessProfileComplete(user))) return <AttendancePolicies forceBusinessProfile />;
  return <AttendanceLeaveScreen />;
}
