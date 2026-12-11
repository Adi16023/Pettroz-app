import { createContext, useContext, type ReactNode } from "react";
import { useSession } from "../../core/session";

const HrmsWorkspaceContext = createContext(false);

/** Marks attendance workspace screens so dealer roles get the same HRMS chrome. */
export function HrmsWorkspace({ children }: { children: ReactNode }) {
  return <HrmsWorkspaceContext.Provider value={true}>{children}</HrmsWorkspaceContext.Provider>;
}

export function useHrmsMode() {
  const workspace = useContext(HrmsWorkspaceContext);
  const role = useSession(s => s.user?.role);
  return workspace || role === "attendance";
}
