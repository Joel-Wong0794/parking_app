import { formatPrice } from '../format';
import type { ResultRow } from './useCarparkResults';

/** Big price text and the line under it. */
export function describeCost(row: ResultRow, hours: number): { price: string; note: string } {
  const { cost } = row;
  if (cost.kind === 'priced') return { price: formatPrice(cost.cents), note: `Estimated · ${hours}h` };
  if (cost.kind === 'not-allowed') return { price: 'Not allowed', note: cost.reason };
  if (row.source !== 'hdb' && row.rates) return { price: 'See rates', note: 'Listed in Details' };
  return { price: 'Not listed', note: 'No published rate' };
}

/** A count that exists but is too old to trust: getStatus already made it "unknown". */
export const hasStaleCount = (row: ResultRow): boolean =>
  row.lots !== null && row.lots.total !== 0 && row.status === 'unknown';
