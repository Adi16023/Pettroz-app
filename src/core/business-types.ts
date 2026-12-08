/** Attendance business types aligned with SalaryBox company categories. */
export const BUSINESS_TYPES = [
  "Construction",
  "Printing",
  "Manufacturing",
  "Restaurant / Dhaba / Sweet Shop",
  "Logistics / Transport",
  "Garments / Textile",
  "Jewellery",
  "Showroom / Outlet",
  "Educational Institute",
  "Heavy Machinery",
  "Security Services",
  "Hospital / Clinic",
  "Supermarket",
  "Agriculture / Farming",
  "Contractor / Manpower Agency",
  "Hotel / Lodge",
  "Tailoring / Boutique",
  "Saloon",
  "Grocery / Kirana / General Store",
  "School",
  "Distribution",
  "Financial Services",
  "Call Center",
  "NGO / Non-profit",
  "News Channel",
  "Cable Service Provider",
  "Internet Service Provider",
  "Automobile Workshop",
  "IT Software",
  "Pest Control",
  "Pharmacy Store / Medical Store",
  "Gym/Health/Fitness",
  "Others",
] as const;

export function isKnownBusinessType(value: string): boolean {
  return (BUSINESS_TYPES as readonly string[]).includes(value);
}

export function splitBusinessType(value: string | null | undefined): { selected: string; custom: string } {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return { selected: "", custom: "" };
  if (isKnownBusinessType(trimmed) && trimmed !== "Others") return { selected: trimmed, custom: "" };
  if (trimmed === "Others") return { selected: "Others", custom: "" };
  return { selected: "Others", custom: trimmed };
}

export function resolveBusinessType(selected: string, custom = ""): string {
  const choice = selected.trim();
  if (!choice) return "";
  if (choice !== "Others") return choice;
  return custom.trim() || "Others";
}

export const BUSINESS_TYPE_OPTIONS = BUSINESS_TYPES.map(value => ({ value, label: value }));
