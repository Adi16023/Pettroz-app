export type ReadingCandidate = { value: number; text: string; valid: boolean };

const TOKEN = /\d[\d,]*(?:\.\d+)?/g;

/**
 * Pulls numeric meter-reading candidates out of raw OCR text from a bill, slip or pump display.
 * Candidates at or above the opening reading come first (closest to opening first), because a closing
 * reading can never be lower than the opening. IDs and phone numbers (>10 digits) are ignored.
 */
export function readingCandidates(text: string, opening: number, limit = 12): ReadingCandidate[] {
  const seen = new Set<number>();
  const found: ReadingCandidate[] = [];
  for (const raw of text.match(TOKEN) ?? []) {
    const clean = raw.replace(/,/g, "");
    const digits = clean.replace(".", "").length;
    if (digits < 3 || digits > 10) continue;
    const value = Number(clean);
    if (!Number.isFinite(value) || seen.has(value)) continue;
    seen.add(value);
    found.push({ value, text: clean, valid: Number.isFinite(opening) ? value >= opening : true });
  }
  const base = Number.isFinite(opening) ? opening : 0;
  // A value equal to the opening is almost always the printed opening reading, so it goes last.
  const rank = (c: ReadingCandidate) => (c.value === base ? Infinity : c.value - base);
  const valid = found.filter(c => c.valid).sort((a, b) => rank(a) - rank(b));
  const rest = found.filter(c => !c.valid);
  return [...valid, ...rest].slice(0, limit);
}
