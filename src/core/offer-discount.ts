const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export type OfferDiscountInput = {
  id: string;
  name: string;
  type: string;
  applicable: string;
  discount: "litre" | "fixed" | "percent";
  value: number;
  minimum: number;
  maximum: number;
  enabled: boolean;
  start: string;
  end: string;
};

export function offerIsActive(offer: Pick<OfferDiscountInput, "enabled" | "start" | "end">, day: string) {
  if (!offer.enabled) return false;
  if (!day || offer.start > day || offer.end < day) return false;
  return true;
}

export function offerAppliesToFuel(offer: Pick<OfferDiscountInput, "type" | "applicable">, fuel: string) {
  if (offer.type !== "fuel" && offer.type !== "product") return false;
  const applicable = offer.applicable.trim();
  if (!applicable) return false;
  if (applicable === "All products / fuel") return true;
  const needle = fuel.trim().toLowerCase();
  return applicable.split(",").some(part => part.trim().toLowerCase() === needle);
}

export function discountForSale(
  offer: Pick<OfferDiscountInput, "type" | "discount" | "value" | "minimum" | "maximum">,
  qty: number,
  gross: number,
) {
  const litres = Math.max(0, qty);
  const amount = Math.max(0, gross);
  if (!(litres > 0) && !(amount > 0)) return 0;
  if (offer.type === "fuel" && offer.minimum > 0 && litres < offer.minimum) return 0;
  if (offer.type === "product" && offer.minimum > 0 && amount < offer.minimum) return 0;
  let waived = 0;
  if (offer.discount === "litre") waived = round2(offer.value * litres);
  else if (offer.discount === "percent") waived = round2(amount * (offer.value / 100));
  else waived = round2(offer.value);
  if (offer.maximum > 0) waived = Math.min(waived, offer.maximum);
  return Math.min(waived, amount);
}

export function saleAfterDiscount(gross: number, discount: number) {
  return round2(Math.max(0, gross - Math.max(0, discount)));
}
