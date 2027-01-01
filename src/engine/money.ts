const WORDS: [RegExp, number][] = [[/^(k|hazar|hazaar|thousand)$/i, 1e3], [/^(l|lac|lakh|lacs|lakhs)$/i, 1e5], [/^(cr|crore)$/i, 1e7]];
const AMOUNT = /(₹|\brs\.?|\binr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|hazaa?r|thousand|lakhs?|lacs?|l|crore|cr)?(?![\w%])/gi;

/** Every sum of money written in a line: ₹80,000, Rs.80000, 80k, 1.5 lakh. */
export function amountsIn(text: string): number[] {
  const found: number[] = [];
  for (const match of text.matchAll(AMOUNT)) {
    const [, currency, digits, unit] = match;
    // Digits that run on from a letter, a date or a clock are not money: XX4471, 14/08, 10:32.
    const before = text[match.index + match[0].search(/\d/) - 1] ?? "";
    if (!currency && /[\p{L}\d/:.\-]/u.test(before)) continue;
    let value = Number(digits.replace(/,/g, ""));
    if (unit) value *= WORDS.find(([pattern]) => pattern.test(unit))?.[1] ?? 1;
    if (!currency && !unit && !/,\d/.test(digits) && (value < 100 || (value >= 2015 && value <= 2035))) continue;
    if (Number.isFinite(value) && value > 0) found.push(Math.round(value));
  }
  return [...new Set(found)];
}

export const rupees = (value: number): string => `₹${Math.round(value).toLocaleString("en-IN")}`;
