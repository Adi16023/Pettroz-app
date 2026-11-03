export function interpolateDip(value: number, points: { mm: number; litres: number }[], input: "mm" | "litres"): number {
  const output = input === "mm" ? "litres" : "mm";
  const sorted = points.filter(p => Number.isFinite(p.mm) && Number.isFinite(p.litres)).sort((a, b) => a[input] - b[input]);
  if (!sorted.length || !Number.isFinite(value)) throw new Error("A configured tank dip chart is required for conversion.");
  if (value < sorted[0][input] || value > sorted[sorted.length - 1][input]) throw new Error("Reading is outside the configured tank dip chart.");
  if (value === sorted[0][input]) return sorted[0][output];
  for (let i = 1; i < sorted.length; i++) {
    if (value <= sorted[i][input]) {
      const span = sorted[i][input] - sorted[i - 1][input];
      return span === 0 ? sorted[i][output] : sorted[i - 1][output] + (value - sorted[i - 1][input]) / span * (sorted[i][output] - sorted[i - 1][output]);
    }
  }
  return sorted[sorted.length - 1][output];
}
