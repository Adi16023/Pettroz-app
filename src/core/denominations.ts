/** Shared note / coin ids used by shift cash count and the cash drawer page. */

export const CASH_NOTE_VALUES = [10, 20, 50, 100, 200, 500] as const;
export const CASH_COIN_VALUES = [1, 2, 5, 10] as const;

export type CashNoteValue = (typeof CASH_NOTE_VALUES)[number];
export type CashCoinValue = (typeof CASH_COIN_VALUES)[number];

export function cashCoinKey(value: CashCoinValue | number) {
  return value === 10 ? "c10" : String(value);
}

export type DenominationKind = "note" | "coin";

export type DenominationMeta = {
  id: string;
  kind: DenominationKind;
  value: number;
  label: string;
  assetKey: string;
  ariaLabel: string;
};

export const DENOMINATION_NOTES: DenominationMeta[] = CASH_NOTE_VALUES.map(value => ({
  id: String(value),
  kind: "note" as const,
  value,
  label: `₹${value}`,
  assetKey: `note-${value}`,
  ariaLabel: `₹${value} note`,
}));

export const DENOMINATION_COINS: DenominationMeta[] = CASH_COIN_VALUES.map(value => {
  const id = cashCoinKey(value);
  return {
    id,
    kind: "coin" as const,
    value,
    label: `₹${value} coin`,
    assetKey: `coin-${id}`,
    ariaLabel: `₹${value} coin`,
  };
});

export const DENOMINATIONS: DenominationMeta[] = [...DENOMINATION_NOTES, ...DENOMINATION_COINS];

export function denominationById(id: string) {
  return DENOMINATIONS.find(item => item.id === id) ?? null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Prefer per-coin keys; fall back to legacy `coins` lump total. */
export function drawerCashFromCounts(counts: Record<string, number | string> | undefined | null) {
  if (!counts) return 0;
  const notes = DENOMINATION_NOTES.reduce((sum, item) => sum + item.value * (Number(counts[item.id]) || 0), 0);
  const fromCoins = DENOMINATION_COINS.reduce((sum, item) => sum + item.value * (Number(counts[item.id]) || 0), 0);
  const hasCoinKeys = DENOMINATION_COINS.some(item => Number(counts[item.id]) > 0);
  const coins = hasCoinKeys ? fromCoins : Number(counts.coins) || 0;
  return round2(notes + coins);
}
