const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const decimal = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
export const money = (value: number | null | undefined) => currency.format(value ?? 0);
export function compactMoney(value: number | null | undefined): string {
  const amount = value ?? 0;
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(1)} Cr`;
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(1)} L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return money(amount);
}
export const quantity = (value: number | null | undefined) => decimal.format(value ?? 0);
export const dateLabel = (value: string | null | undefined) => value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "-";
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export function numberInput(value: string, label: string, allowZero = true): number {
  const number = Number(value);
  if (!value.trim() || !Number.isFinite(number) || number < 0 || (!allowZero && number === 0)) throw new Error(`${label} must be ${allowZero ? "zero or greater" : "greater than zero"}.`);
  return number;
}
export function required(value: string, label: string): string {
  if (!value.trim()) throw new Error(`${label} is required.`);
  return value.trim();
}
export function validDate(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Enter a valid date as YYYY-MM-DD.");
  return value;
}
