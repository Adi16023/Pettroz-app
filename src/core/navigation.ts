import type { Role, StaffType, User } from "./types";
export type Area = "overview" | "operations" | "money" | "more";
export type IconName = "grid-outline" | "today-outline" | "timer-outline" | "receipt-outline" | "water-outline" | "analytics-outline" | "basket-outline" | "people-outline" | "wallet-outline" | "card-outline" | "cash-outline" | "business-outline" | "cart-outline" | "trending-up-outline" | "document-text-outline" | "person-outline" | "calendar-outline" | "call-outline" | "pricetag-outline" | "settings-outline" | "help-buoy-outline" | "shield-checkmark-outline" | "download-outline";
export interface Module { id: string; label: string; description: string; area: Area; icon: IconName }
export const modules: Module[] = [
  { id: "dashboard", label: "Dashboard", description: "Sales, collections and your outlet at a glance", area: "overview", icon: "grid-outline" },
  { id: "dsr", label: "Daily sales report", description: "Review the day and manage DSR locks", area: "operations", icon: "today-outline" },
  { id: "my-shift", label: "My shift", description: "Your assigned shift and daily entries", area: "operations", icon: "person-outline" },
  { id: "shifts", label: "Shifts", description: "Assignments, readings and reconciliation", area: "operations", icon: "timer-outline" },
  { id: "sales", label: "Sales", description: "Fuel, product and other sales", area: "operations", icon: "trending-up-outline" },
  { id: "billing", label: "Billing", description: "Create bills and share saved receipts", area: "operations", icon: "receipt-outline" },
  { id: "dip", label: "Tank dip", description: "Record and review physical stock", area: "operations", icon: "water-outline" },
  { id: "stock-variation", label: "Stock variation", description: "Reconciliation and saved stock audits", area: "operations", icon: "analytics-outline" },
  { id: "lube", label: "Lube / Products", description: "Products, stock batches and shop sales", area: "operations", icon: "basket-outline" },
  { id: "credit", label: "Credit customers", description: "Accounts, transactions and collections", area: "money", icon: "people-outline" },
  { id: "ledger", label: "Customer ledgers", description: "Account statements and balances", area: "money", icon: "document-text-outline" },
  { id: "cash", label: "Cash", description: "Opening cash and denomination counts", area: "money", icon: "wallet-outline" },
  { id: "vendors", label: "Vendors", description: "Manage your outlet's suppliers", area: "money", icon: "business-outline" },
  { id: "purchases", label: "Purchases", description: "Fuel receipts and product stock", area: "money", icon: "cart-outline" },
  { id: "banking", label: "Banking", description: "Deposits, settlements and bank accounts", area: "money", icon: "card-outline" },
  { id: "capital", label: "Capital", description: "Investments, withdrawals and loans", area: "money", icon: "trending-up-outline" },
  { id: "expenses", label: "Expenses", description: "Expense entries and approval status", area: "money", icon: "cash-outline" },
  { id: "staff", label: "Staff", description: "Team, profiles and permissions", area: "more", icon: "people-outline" },
  { id: "attendance", label: "Attendance", description: "Attendance records and staff presence", area: "more", icon: "calendar-outline" },
  { id: "contacts", label: "Contacts", description: "Customers, businesses and website logins", area: "more", icon: "call-outline" },
  { id: "exports", label: "Exports", description: "Download and share your reports", area: "more", icon: "download-outline" },
  { id: "audit", label: "Activity log", description: "Changes, reviews and audit history", area: "more", icon: "shield-checkmark-outline" },
  { id: "offers", label: "Offers", description: "Manage existing outlet promotions", area: "more", icon: "pricetag-outline" },
  { id: "settings", label: "Settings", description: "Outlet, equipment and operating preferences", area: "more", icon: "settings-outline" },
  { id: "support", label: "Support", description: "Get help and track your requests", area: "more", icon: "help-buoy-outline" },
  { id: "admin-users", label: "Users", description: "Platform user directory", area: "more", icon: "people-outline" },
  { id: "admin-support", label: "Support", description: "Review and respond to support tickets", area: "more", icon: "help-buoy-outline" },
];
const staffDefaults: Record<StaffType, string[]> = {
  cashier: ["nozzle_readings", "fuel_sales", "payment_entry", "cash_handling", "cash_reconciliation", "credit_sale", "invoice_generation", "thermal_printing", "shift_closing", "expenses", "salary_advance"],
  pump_boy: ["customer_service"],
  supervisor: ["attendance", "customer_service", "reports"],
  air_boy: ["customer_service"],
  dsm: ["fuel_sales", "lubricant_sales", "fmcg_sales", "customer_service", "invoice_generation"],
  custom: [],
};
export function hasPermission(user: User, permission: string): boolean {
  if (["super_admin", "owner", "manager"].includes(user.role)) return true;
  if (user.role !== "staff") return false;
  return !user.permissionRevokes.includes(permission) && (user.permissionGrants.includes(permission) || staffDefaults[user.staffType ?? "custom"].includes(permission));
}
export function allowedModuleIds(user: User): string[] {
  switch (user.role) {
    case "super_admin": return ["admin-users", "admin-support"];
    case "credit_customer": return ["ledger", "support"];
    case "attendance": return ["attendance", "support"];
    case "auditor": return ["audit", "dashboard", "dsr", "shifts", "attendance", "sales", "dip", "stock-variation", "expenses", "cash", "credit", "support"];
    case "accounts_auditor": return ["sales", "vendors", "purchases", "banking", "capital", "expenses", "cash", "ledger", "exports", "support"];
  }
  const desk = user.role === "owner" || user.role === "manager";
  const ids: string[] = [];
  if (desk) ids.push("dashboard", "dsr");
  if (user.role === "staff") ids.push("my-shift");
  if (desk || hasPermission(user, "shift_closing")) ids.push("shifts");
  if (desk || ["fuel_sales", "lubricant_sales", "fmcg_sales"].some(p => hasPermission(user, p))) ids.push("sales");
  if (desk || hasPermission(user, "fuel_sales")) ids.push("billing");
  if (desk || hasPermission(user, "tank_dip")) ids.push("dip", "stock-variation");
  if (desk || ["lubricant_sales", "fmcg_sales"].some(p => hasPermission(user, p))) ids.push("lube");
  if (desk || hasPermission(user, "credit_sale")) ids.push("credit");
  if (desk) ids.push("staff", "contacts");
  if (desk || hasPermission(user, "attendance")) ids.push("attendance");
  if (desk) ids.push("cash", "vendors", "purchases");
  if (desk || ["expenses", "salary_advance"].some(p => hasPermission(user, p))) ids.push("expenses");
  if (desk) ids.push("banking", "capital");
  if (desk || hasPermission(user, "reports")) ids.push("exports");
  if (desk) ids.push("audit");
  if (user.role === "owner") ids.push("offers", "settings");
  return [...ids, "support"];
}
export function modulesFor(user: User): Module[] {
  return allowedModuleIds(user).flatMap(id => {
    const module = modules.find(item => item.id === id);
    if (!module) return [];
    if (id === "ledger" && user.role === "credit_customer") return [{ ...module, label: "My account" }];
    if (id === "audit" && user.role === "auditor") return [{ ...module, label: "SO audit" }];
    return [module];
  });
}
export const canVisit = (user: User, module: string) => allowedModuleIds(user).includes(module);
export const isReadOnly = (user: User | null) => user?.role === "auditor" || user?.role === "accounts_auditor" || user?.role === "credit_customer";
export function homeModule(role: Role): string {
  return { super_admin: "admin-users", owner: "dashboard", manager: "dashboard", staff: "my-shift", credit_customer: "ledger", auditor: "audit", accounts_auditor: "exports", attendance: "attendance" }[role];
}
export function roleLabel(role: Role): string {
  return { super_admin: "Super admin", owner: "Dealer / Owner", manager: "Site manager", staff: "Staff", credit_customer: "Credit customer", auditor: "SO auditor", accounts_auditor: "Accounts auditor", attendance: "Attendance" }[role];
}
