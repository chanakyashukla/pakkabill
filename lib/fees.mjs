/**
 * PakkaBill — versioned platform fee rules.
 *
 * Product decision (founder, 2026-12-02): "3% up to ₹1,000, above ₹1,000 5%".
 * Boundary: exactly ₹1,000 falls in the 3% slab ("1000 tak").
 *
 * Rules are effective-dated: documents keep the fee calculation that applied
 * when they were issued — historical records are never recomputed.
 */
export const FEE_RULES = [
  {
    id: 'FR-2026-12',
    effectiveFrom: '2026-12-02',
    upTo: 1000, upToPct: 0.03,   // ₹1,000 and below
    abovePct: 0.05,              // above ₹1,000
    label: '3% up to ₹1,000 · 5% above ₹1,000',
  },
  {
    id: 'FR-2026-01',
    effectiveFrom: '2026-01-01',
    upTo: 999.99, upToPct: 0.03, // legacy: below ₹1,000
    abovePct: 0.02,              // legacy: ₹1,000 and above
    label: '3% below ₹1,000 · 2% from ₹1,000 (superseded)',
    superseded: true,
  },
];

/** The rule in force on `date` (ISO yyyy-mm-dd). */
export function ruleFor(date = new Date().toISOString().slice(0, 10)) {
  const sorted = [...FEE_RULES].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  for (const r of sorted) if (r.effectiveFrom <= date) return r;
  return sorted[sorted.length - 1];
}

/** Platform fee on the actual amount received. Exact to paise. */
export function feeFor(amount, date) {
  const a = Math.max(0, Number(amount) || 0);
  const rule = ruleFor(date);
  const pct = a > rule.upTo ? rule.abovePct : rule.upToPct;
  return { pct, fee: Math.round(a * pct * 100) / 100, ruleId: rule.id };
}
