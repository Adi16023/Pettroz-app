/** Match Petroz web `lubeLineAmount`: (qty × rate − discount) × (1 + GST%). */
export function roundMoney(n: number) {
  return Math.round(n * 100) / 100;
}

export function lubeLineAmount(
  qty: string | number,
  rate: string | number,
  gst: string | number = 0,
  discount: string | number = 0,
) {
  const net = Math.max(0, (Number(qty) || 0) * (Number(rate) || 0) - (Number(discount) || 0));
  return roundMoney(net * (1 + (Number(gst) || 0) / 100));
}
