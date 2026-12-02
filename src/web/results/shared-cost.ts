import type { CostEstimate } from '../../shared/domain/pricing';

/**
 * The price every carpark in the list shares, or null when they differ.
 * HDB rates are flat, so most lists share one price: shown once, it stops filling every card with
 * the same number and leaves room for what does differ (lots free, walking time).
 */
export function sharedCents(rows: readonly { cost: CostEstimate }[]): number | null {
  if (rows.length < 2) return null;
  const [first] = rows;
  if (first?.cost.kind !== 'priced') return null;
  const cents = first.cost.cents;
  return rows.every((row) => row.cost.kind === 'priced' && row.cost.cents === cents) ? cents : null;
}
