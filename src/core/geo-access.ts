import type { Role } from "./types";

/** Only the dealer (owner) and managers may see the check-in map. Everyone else gets distance text only. */
export function canViewMap(role: Role | null | undefined): boolean {
  return role === "owner" || role === "manager";
}
