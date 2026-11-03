import { Stack, useLocalSearchParams } from "expo-router";
import { modulesFor } from "../../../core/navigation";
import { useSession } from "../../../core/session";
import { ModuleScreen } from "../../../features/module-screen";
export default function ModuleRoute() {
  const params = useLocalSearchParams<{ module: string }>();
  const user = useSession(s => s.user);
  const module = typeof params.module === "string" ? params.module : "";
  const title = user ? modulesFor(user).find(item => item.id === module)?.label : undefined;
  return <><Stack.Screen options={{ title: title ?? "Workspace" }} /><ModuleScreen key={module} module={module} /></>;
}
