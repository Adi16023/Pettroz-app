import type { Role } from "./types";

/** Roles that belong to a business workspace (Amigozz): the admin, plus HR and employees under them. */
export const isTenantRole = (role: Role | null | undefined): boolean => role === "admin" || role === "hr" || role === "employee";
/** Admin and HR run the workspace; employees only use their own check-in. */
export const isTenantManager = (role: Role | null | undefined): boolean => role === "admin" || role === "hr";
