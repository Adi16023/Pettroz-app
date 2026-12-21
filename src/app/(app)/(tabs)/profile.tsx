import { useSession } from "../../../core/session";
import { AttendanceProfile } from "../../../features/management/attendance-profile";
import { Screen, ErrorNotice } from "../../../ui";
import { isTenantRole } from "../../../core/roles";

export default function ProfileTab() {
  const role = useSession(s => s.user?.role);
  if (!isTenantRole(role)) {
    return <Screen title="Profile"><ErrorNotice message="Profile is available on the Attendance business workspace." /></Screen>;
  }
  return <AttendanceProfile />;
}
