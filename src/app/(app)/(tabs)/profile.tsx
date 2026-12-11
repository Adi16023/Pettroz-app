import { useSession } from "../../../core/session";
import { AttendanceProfile } from "../../../features/management/attendance-profile";
import { Screen, ErrorNotice } from "../../../ui";

export default function ProfileTab() {
  const role = useSession(s => s.user?.role);
  if (role !== "attendance") {
    return <Screen title="Profile"><ErrorNotice message="Profile is available on the Attendance business workspace." /></Screen>;
  }
  return <AttendanceProfile />;
}
