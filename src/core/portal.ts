import type { Role } from "./types";
import { isTenantRole } from "./roles";

/** Petrozz mirrors the web dealer app: admin, HR and employee accounts belong to Amigozz and cannot sign in here. */
export function roleAllowed(role: Role): boolean {
  return !isTenantRole(role);
}

export function roleLoginError(role: Role): string | null {
  if (roleAllowed(role)) return null;
  return "Admin, HR and employee accounts sign in on the Amigozz app. Use Amigozz to continue.";
}
