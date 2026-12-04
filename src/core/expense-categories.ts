import { useMemo } from "react";
import { useResource } from "./query";
import { scoped } from "./api";
import { useSession } from "./session";
import type { IconName } from "../ui/icon";

type ExpenseCategoriesResponse = { categories: string[] };

/** Shared defaults — keep in sync with Petroz web `DEFAULT_EXPENSE_CATEGORIES`. */
export const FALLBACK_EXPENSE_CATEGORIES = [
  "Tea / Water",
  "Electricity",
  "Maintenance / Repair",
  "Cleaning",
  "Transport",
  "Office / Stationery",
  "Vendor Payment",
  "Fleet Expense",
  "Nozzle Adjustment",
  "Tyre Air / Washer",
  "Maintenance",
  "Miscellaneous",
  "Salary advance",
] as const;

export type ExpenseCategoryVisual = {
  icon: IconName;
  fg: string;
  bg: string;
};

const DEFAULT_EXPENSE_VISUAL: ExpenseCategoryVisual = {
  icon: "wallet",
  fg: "#9f1239",
  bg: "#fecdd3",
};

/** Exact visuals for known types (normalized key → look). */
const EXACT: Record<string, ExpenseCategoryVisual> = {
  "tea / water": { icon: "cup", fg: "#9a3412", bg: "#ffedd5" },
  "tea / snacks": { icon: "cup", fg: "#9a3412", bg: "#ffedd5" },
  electricity: { icon: "activity-outline", fg: "#92400e", bg: "#fde68a" },
  "maintenance / repair": { icon: "settings", fg: "#5b21b6", bg: "#ddd6fe" },
  maintenance: { icon: "settings", fg: "#5b21b6", bg: "#ddd6fe" },
  cleaning: { icon: "droplets", fg: "#155e75", bg: "#cffafe" },
  transport: { icon: "truck", fg: "#1e40af", bg: "#bfdbfe" },
  "office / stationery": { icon: "document-text-outline", fg: "#3730a3", bg: "#c7d2fe" },
  "office / stationary": { icon: "document-text-outline", fg: "#3730a3", bg: "#c7d2fe" },
  stationary: { icon: "document-text-outline", fg: "#3730a3", bg: "#c7d2fe" },
  stationery: { icon: "document-text-outline", fg: "#3730a3", bg: "#c7d2fe" },
  "vendor payment": { icon: "store", fg: "#5d4037", bg: "#efebe9" },
  "fleet expense": { icon: "fuel", fg: "#075985", bg: "#bae6fd" },
  "nozzle adjustment": { icon: "gauge", fg: "#0f766e", bg: "#ccfbf1" },
  "tyre air / washer": { icon: "droplet", fg: "#0369a1", bg: "#e0f2fe" },
  miscellaneous: { icon: "more", fg: "#455a64", bg: "#eceff1" },
  "salary advance": { icon: "person-outline", fg: "#065f46", bg: "#a7f3d0" },
  utilities: { icon: "activity-outline", fg: "#92400e", bg: "#fde68a" },
};

function normalizeCategory(category: string) {
  return category.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Pick a mark icon/colour from the category label. */
export function expenseCategoryVisual(category: string | null | undefined): ExpenseCategoryVisual {
  const key = normalizeCategory(category ?? "");
  if (!key) return DEFAULT_EXPENSE_VISUAL;
  const exact = EXACT[key];
  if (exact) return exact;
  if (/tea|snack|coffee|food/.test(key)) return EXACT["tea / water"]!;
  if (/electric|utilit|power/.test(key)) return EXACT.electricity!;
  if (/mainten|repair|service/.test(key)) return EXACT.maintenance!;
  if (/clean/.test(key)) return EXACT.cleaning!;
  if (/tyre|tire|washer|air/.test(key)) return EXACT["tyre air / washer"]!;
  if (/transport|travel/.test(key)) return EXACT.transport!;
  if (/fleet/.test(key)) return EXACT["fleet expense"]!;
  if (/office|stationar/.test(key)) return EXACT["office / stationery"]!;
  if (/vendor|supplier|purchase/.test(key)) return EXACT["vendor payment"]!;
  if (/nozzle|pump/.test(key)) return EXACT["nozzle adjustment"]!;
  if (/fuel/.test(key)) return EXACT["fleet expense"]!;
  if (/salary|advance|staff|wage|payroll/.test(key)) return EXACT["salary advance"]!;
  if (/misc|other|general/.test(key)) return EXACT.miscellaneous!;
  return DEFAULT_EXPENSE_VISUAL;
}

export function useExpenseCategories() {
  const outletId = useSession(s => s.outletId);
  const query = useResource<ExpenseCategoriesResponse>(outletId ? scoped("/api/expense-categories", outletId) : null);
  const names = useMemo(() => {
    const fromApi = (query.data?.categories ?? [])
      .map(name => name.trim())
      .filter(Boolean);
    return fromApi.length ? [...new Set(fromApi)] : [...FALLBACK_EXPENSE_CATEGORIES];
  }, [query.data]);
  return {
    ...query,
    names,
    options: names.map(name => {
      const visual = expenseCategoryVisual(name);
      return { label: name, value: name, icon: visual.icon, iconColor: visual.fg };
    }),
  };
}
