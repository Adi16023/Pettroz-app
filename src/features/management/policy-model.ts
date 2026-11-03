import type { FormField, RecordData } from "./shared";
// The web SaveRow stores controls by their exact visible label and duplicate-label array slot.
// Keep these identifiers aligned with Petroz/src/components/attendance/settings.tsx.
type Store = "fields" | "checks" | "toggles" | "permissions";
export type PolicyControl = FormField & { store: Store; source: string; index: number; fallback: unknown };
export type PolicyGroup = { title: string; controls: PolicyControl[] };
const choice = (values: string[]) => values.map(value => ({ label: value, value }));
const f = (source: string, fallback = "", values?: string[], kind?: FormField["kind"], index = 0, label = source): PolicyControl =>
  ({ key: `fields:${source}:${index}`, label, source, index, store: "fields", fallback: values ? fallback || values[0] : fallback, options: values ? choice(values) : undefined, kind });
const n = (source: string, fallback = "", index = 0, label = source) => f(source, fallback, undefined, "number", index, label);
const t = (source: string, fallback = true): PolicyControl => ({ key: `toggles:${source}:0`, label: source, source, index: 0, store: "toggles", fallback, kind: "boolean" });
const c = (source: string, fallback = false): PolicyControl => ({ key: `checks:${source}:0`, label: source, source, index: 0, store: "checks", fallback, kind: "boolean" });
const g = (title: string, controls: PolicyControl[]): PolicyGroup => ({ title, controls });
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const POLICY_MODULES = ["Dashboard", "Attendance", "Employees", "Shifts & Rosters", "Leave", "Payroll", "Reports", "Settings"];
const p = (source: string, fallback: boolean, label: string): PolicyControl => ({ key: `permissions:${source}:0`, source, label, index: 0, store: "permissions", fallback, kind: "boolean" });
export const POLICY_GROUPS: Record<string, PolicyGroup[]> = {
  general: [
    g("Company information", [f("Company name"), f("Email address", "", undefined, "email"), f("Phone number", "", undefined, "phone"), f("Website"), f("Company address", "", undefined, "multiline")]),
    g("Business and locale", [f("Timezone", "", ["(GMT+5:30) Asia/Kolkata"]), f("Date format", "", ["DD MMM YYYY", "DD/MM/YYYY", "MM/DD/YYYY"]), f("Time format", "", ["24 Hours", "12 Hours"]), f("Currency", "", ["INR — Indian Rupee"]), f("Language", "", ["English"])]),
    g("Working preferences", [
      ...["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, i) => c(day, i < 5)), f("Default weekly off", "", ["Sunday", "Saturday", "None"]),
      f("Standard hours from", "09:00", undefined, "time"), f("To", "18:00", undefined, "time"),
      n("Late mark grace (minutes)", "15"), n("Early leave grace (minutes)", "15"), n("Full day working hours", "9"), n("Minimum overtime threshold (minutes)", "30"),
    ]),
    g("Attendance and payroll year", [f("Financial year start month", "April", MONTHS), f("Attendance year start month", "January", MONTHS)]),
    g("System preferences", ["Enable employee self service", "Enable leave approval workflow", "Enable payroll processing", "Enable email notifications", "Enable SMS notifications", "Show biometric device logs", "Allow employees to apply for overtime", "Enable audit logs"].map(label => t(label, label !== "Enable SMS notifications"))),
  ],
  attendance: [
    g("Selfie verification policy", [t("Enable selfie"), c("Require selfie during check-in", true), c("Require selfie during check-out", true), t("Face matching"), f("Image quality", "", ["Standard (Recommended)", "High", "Low"])]),
    g("Biometric device configuration", [t("Enable biometric devices", false), f("Device type", "", ["Fingerprint & Face", "Fingerprint", "Face"]), f("Connection type", "", ["LAN (IP Address)", "USB", "Cloud"]), f("Device IP address", "192.168.1.201"), n("Port", "4370")]),
    g("Attendance rules", [f("Start", "09:00", undefined, "time"), f("End", "18:00", undefined, "time"), n("Late mark threshold (minutes)", "15"), n("Early leave threshold (minutes)", "15"), n("Minimum working hours per day", "8"), n("Half day if working less than (hours)", "4"), n("Mark absent if working less than (hours)", "2")]),
    g("Overtime", [t("Enable overtime"), n("Overtime eligible after (minutes)", "30"), f("Calculation type", "", ["Based on Actual Hours", "Fixed"]), n("Overtime multiplier", "1.5"), c("Include overtime in payroll calculation", true), c("Require manager approval for overtime")]),
    g("Shift and roster", [f("Default shift type", "", ["Fixed Shift", "Rotating Shift", "Open Shift"]), t("Auto assign shift"), t("Allow shift swapping"), t("Mark absent on no shift", false)]),
    g("Holiday and weekly off", [f("Weekly off treatment", "", ["Exclude from working days", "Count as paid"]), f("Holiday treatment", "", ["Exclude from working days", "Count as paid"]), c("Allow attendance on weekly off (mark as extra)", true), c("Allow attendance on holidays (mark as extra)", true)]),
  ],
  payroll: [
    g("Payroll configuration", [t("Enable payroll"), f("Payroll frequency", "", ["Monthly", "Weekly"]), f("Payroll month start date", "", ["1st of the month", "26th of previous month"]), f("Salary calculation basis", "", ["Actual Days", "Fixed 30 days", "Working Days"]), f("Payslip generation", "", ["Auto-generate after payroll run", "Manual"]), f("Payment processing", "", ["Manual (Mark as Paid)", "Auto on payment date"]), f("Rounding off", "", ["Nearest Rupee", "No rounding"])]),
    g("Provident fund", [t("Provident fund"), n("Employee contribution %", "12", 0, "PF employee contribution %"), n("Employer contribution %", "12", 0, "PF employer contribution %"), n("PF wage limit", "15000")]),
    g("Employee state insurance", [t("Employee state insurance"), n("Employee contribution %", "0.75", 1, "ESI employee contribution %"), n("Employer contribution %", "3.25", 1, "ESI employer contribution %"), n("ESI wage limit", "21000"), t("Professional tax")]),
    g("Payment settings", [f("Payment method", "", ["Bank Transfer", "Cash", "Cheque"]), f("Payment date", "", ["Last Working Day", "1st of next month"]), f("Salary bank account"), f("Bank name"), f("Account number"), f("IFSC code")]),
    g("Leave and deduction rules", [t("Deduct for unpaid leave"), t("Deduct for absent days"), t("Count week off if LOP", false), f("Deduction basis", "", ["Daily Rate (Basic / Working Days)", "Fixed"]), f("Count week off in LOP", "", ["No", "Yes"]), f("Count holidays in LOP", "", ["No", "Yes"])]),
    g("Payslip", ["Show company logo", "Show company address", "Show employee photo", "Show statutory details (PF, ESI, PT)", "Show leave balance", "Show salary breakup", "Show attendance summary", "Show manager name"].map(label => c(label, !label.includes("manager")))),
    g("Overtime and allowance", [t("Enable overtime"), f("Calculation type", "", ["Based on Actual Hours", "Fixed"]), n("Overtime rate", "1.5"), n("Minimum overtime threshold (minutes)", "30")]),
    g("Tax and compliance", [f("Income tax regime", "", ["Old Regime (with exemptions)", "New Regime"]), f("TDS calculation", "", ["Monthly", "Yearly"]), t("Generate Form 16"), t("Enable gratuity")]),
  ],
  leave: [
    g("Leave types", [t("Enable leave")]),
    g("Leave type configuration", [f("Leave type name", "Casual Leave"), f("Leave code", "CL"), f("Leave category", "", ["Paid Leave", "Unpaid Leave"]), n("Annual entitlement (days)", "12"), f("Accrual frequency", "", ["Yearly (Jan 1)", "Monthly"]), f("Carry forward", "", ["Not Allowed", "Allowed"]), f("Encashment", "", ["Not Allowed", "Allowed"]), n("Minimum leave days", "0.5"), n("Maximum leave days per request", "10"), f("Applicable for", "", ["All Employees", "Staff", "Managers"]), f("Probation eligibility", "", ["After 3 Months", "Immediate", "After probation"]), f("Gender restriction", "", ["None", "Female", "Male"]), c("Count weekends in leave duration"), c("Allow attachment", true)]),
    g("Leave approval", [f("Approval workflow", "", ["Manager Approval", "HR Approval", "Auto approve"]), t("Multi-level approval"), n("HR approval above (days)", "5"), n("Future leave requests, max days", "60"), n("Past leave requests, max days", "7"), c("Allow employees to cancel leave", true), c("Require reason for leave", true), c("Allow half day leave", true), c("Restrict leave during blackout dates", true)]),
    g("Yearly leave reset", [f("Leave year start month", "January", MONTHS), f("Reset leave balance on", "", ["1st of January", "1st of April"]), n("Carry forward expiry (months)", "3"), c("Auto carry forward eligible leaves")]),
  ],
  users: POLICY_MODULES.map(module => g(module, ["Owner", "Manager", "Employee"].map(role => p(`${module}|${role}`, role === "Owner" || (role === "Manager" ? module !== "Settings" : ["Dashboard", "Attendance", "Leave"].includes(module)), `${role}: ${module}`)))),
  roles: [
    g("Role details", [f("Role name", "Department Manager"), f("Role type", "", ["Custom Role", "System Role"]), f("Description", "Can manage employees in their department, view reports, and approve leaves.", undefined, "multiline")]),
    ...POLICY_MODULES.map(module => g(module, ["View", "Add", "Edit", "Delete", "Approve", "Export"].map(right => p(`${module}|${right}`, right === "View" || (module === "Attendance" && right === "Edit") || (module === "Leave" && right === "Approve"), `${right}: ${module}`)))),
    g("Additional permissions", ["Allow access to all branches", "Can manage own department only", "Allow data export (Excel/PDF)", "Can approve leaves up to 5 days", "Allow bulk actions", "Can view employee salary details"].map(label => c(label, ["Can manage own department only", "Allow data export (Excel/PDF)", "Can approve leaves up to 5 days"].includes(label)))),
  ],
};
const obj = (value: unknown): RecordData => value && typeof value === "object" && !Array.isArray(value) ? value as RecordData : {};
export function readPolicy(saved: RecordData, controls: PolicyControl[]) {
  return Object.fromEntries(controls.map(control => {
    const stored = obj(saved[control.store])[control.source];
    const value = control.store === "fields" || control.store === "checks"
      ? Array.isArray(stored) ? stored[control.index] : control.index === 0 ? stored : undefined : stored;
    return [control.key, value ?? control.fallback];
  }));
}
export function patchPolicy(saved: RecordData, controls: PolicyControl[], draft: RecordData, sectionControls = controls): RecordData {
  const result = { ...saved };
  for (const control of controls) {
    const store = { ...obj(result[control.store]) };
    if (control.store === "fields" || control.store === "checks") {
      const old = store[control.source];
      const values = Array.isArray(old) ? [...old] : old == null ? [] : [old];
      while (values.length <= control.index) {
        const sibling = sectionControls.find(item => item.store === control.store && item.source === control.source && item.index === values.length);
        values.push(sibling?.fallback ?? (control.store === "checks" ? false : ""));
      }
      values[control.index] = control.store === "checks" ? draft[control.key] === true : String(draft[control.key] ?? "");
      store[control.source] = values;
    } else store[control.source] = draft[control.key] === true;
    result[control.store] = store;
  }
  return result;
}
export const SALARY_COMPONENTS = [
  ["Basic Salary", "Earning", "Fixed Amount", "Yes"], ["House Rent Allowance (HRA)", "Earning", "Percentage of Basic (40%)", "Yes"],
  ["Conveyance Allowance", "Earning", "Fixed Amount", "Yes"], ["Special Allowance", "Earning", "Fixed Amount", "Yes"],
  ["Performance Bonus", "Earning", "Fixed Amount", "Yes"], ["Provident Fund (PF)", "Deduction", "12% of Basic", "Yes"],
  ["Employee State Insurance (ESI)", "Deduction", "0.75% of Gross", "Yes"], ["Professional Tax", "Deduction", "Fixed Amount", "Yes"],
];
export const LEAVE_TYPES = [
  ["Casual Leave", "CL", "12 days", "No", "No"], ["Sick Leave", "SL", "12 days", "Yes (Max 15)", "No"],
  ["Annual Leave", "AL", "18 days", "Yes (Max 10)", "Yes"], ["Maternity Leave", "ML", "180 days", "No", "No"],
  ["Paternity Leave", "PL", "15 days", "No", "No"], ["Compensatory Off", "CO", "As per policy", "Yes (Max 6)", "No"],
  ["Unpaid Leave", "UL", "Unlimited", "No", "No"],
];
