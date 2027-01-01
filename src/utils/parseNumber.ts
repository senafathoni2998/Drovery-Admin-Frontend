/**
 * The number somebody typed. "4,5" and "4.5" are the same number: Indonesian writes a comma
 * where English writes a point.
 *
 * Null for anything else, blank included. Do not pass that on as "no number": a refund without
 * an amount is a full refund, and a promo without a cap is uncapped.
 *
 * `decimals` is how many digits may follow the separator. Give it for money (2) and counts (0):
 * "1.000" is then refused instead of read as 1.
 */
export function parseNumber(text: string, decimals = Infinity): number | null {
  const typed = text.trim().replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(typed)) return null;

  const fraction = typed.split('.')[1] ?? '';
  return fraction.length <= decimals ? Number(typed) : null;
}
