import { canVisit } from "../core/navigation";
import { useSession } from "../core/session";
import { Screen, ErrorNotice } from "../ui";
import { DashboardScreen } from "./overview";
import { OperationsScreen } from "./operations";
import { FinanceScreen } from "./finance";
import { ManagementScreen } from "./management";

const operations = new Set(["dsr", "my-shift", "shifts", "sales", "billing", "dip", "stock-variation", "lube"]);
const finance = new Set(["cash", "credit", "ledger", "vendors", "purchases", "banking", "capital", "expenses", "exports"]);
export function ModuleScreen({ module }: { module: string }) {
  const { user, outletId } = useSession();
  if (!user) return null;
  if (!canVisit(user, module)) return <Screen title="Access restricted"><ErrorNotice message="This tool is not available for your role." /></Screen>;
  if (!outletId && user.role !== "super_admin" && module !== "support" && module !== "attendance") return <Screen title="No outlet assigned"><ErrorNotice message="Your account has no available outlet. Contact your dealer or administrator." /></Screen>;
  if (module === "dashboard") return <DashboardScreen />;
  if (operations.has(module)) return <OperationsScreen module={module} />;
  if (finance.has(module)) return <FinanceScreen module={module} />;
  return <ManagementScreen module={module} />;
}
