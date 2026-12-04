const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export type BillTaxLine = { kind?: "fuel" | "product" | string; amount: number };

export type BillTax = {
  /** Line total before added GST (fuel + products). Shown as Subtotal. */
  subtotal: number;
  /** GST taxable value — product / lube lines only. Fuel is excluded. */
  taxable: number;
  cgst: number;
  sgst: number;
  grand: number;
  rate: number;
  showBreakup: boolean;
};

/** GST applies to shop product lines only — not fuel. */
export function lineIsProduct(line: Pick<BillTaxLine, "kind">) {
  return line.kind === "product";
}

/** Total GST at `gstRate`% (split evenly into CGST + SGST) when the outlet has a GSTIN. */
export function billTax(input: {
  lines: BillTaxLine[];
  total?: number;
  gstin?: string | null;
  pricesIncludeGst?: boolean;
  showGstBreakup?: boolean;
  gstRate?: number | null;
}): BillTax {
  const rate =
    input.gstRate != null && Number.isFinite(Number(input.gstRate))
      ? Math.max(0, Number(input.gstRate))
      : 0;
  const lineSum = round2(input.lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0));
  const productSum = round2(
    input.lines.filter(line => lineIsProduct(line)).reduce((sum, line) => sum + (Number(line.amount) || 0), 0),
  );
  const fuelSum = round2(lineSum - productSum);
  const showBreakup =
    Boolean(input.gstin?.trim()) && input.showGstBreakup !== false && rate > 0 && productSum > 0;
  if (!showBreakup) {
    const grand = input.total != null && Number.isFinite(input.total) ? round2(input.total) : lineSum;
    return { subtotal: grand, taxable: grand, cgst: 0, sgst: 0, grand, rate, showBreakup: false };
  }
  function splitTax(totalTax: number): Pick<BillTax, "cgst" | "sgst"> {
    const cgst = round2(totalTax / 2);
    return { cgst, sgst: round2(totalTax - cgst) };
  }
  if (input.pricesIncludeGst) {
    const grand = input.total != null && Number.isFinite(input.total) ? round2(input.total) : lineSum;
    const taxable = round2(productSum / (1 + rate / 100));
    const { cgst, sgst } = splitTax(round2(productSum - taxable));
    const subtotal = round2(fuelSum + taxable);
    return { subtotal, taxable, cgst, sgst, grand, rate, showBreakup: true };
  }
  const taxable = productSum;
  const { cgst, sgst } = splitTax(round2(taxable * (rate / 100)));
  const computed = round2(lineSum + cgst + sgst);
  const grand = input.total != null && Number.isFinite(input.total) && Math.abs(input.total - computed) < 0.02
    ? round2(input.total)
    : computed;
  return { subtotal: lineSum, taxable, cgst, sgst, grand, rate, showBreakup: true };
}

export function halfGstRate(rate: number) {
  return round2(rate / 2);
}
