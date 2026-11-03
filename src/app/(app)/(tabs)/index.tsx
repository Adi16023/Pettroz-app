import { useSession } from "../../../core/session";
import { homeModule } from "../../../core/navigation";
import { ModuleScreen } from "../../../features/module-screen";
export default function Home() {
  const user = useSession(s => s.user);
  return user ? <ModuleScreen module={homeModule(user.role)} /> : null;
}
