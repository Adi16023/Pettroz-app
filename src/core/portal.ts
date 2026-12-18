import type { Role } from "./types";

/** Petrozz mirrors the web dealer app: attendance accounts belong to Amigozz and cannot sign in here. */
export function roleAllowed(role: Role): boolean {
  return role !== "attendance";
}

export function roleLoginError(role: Role): string | null {
  if (roleAllowed(role)) return null;
  return "Attendance accounts sign in on the Amigozz app. Use Amigozz to continue.";
}
