import type { CostEstimate } from './pricing.js';
import type { Status } from './status.js';

export const SORT_KEYS = ['best-value', 'closest', 'most-space', 'cheapest'] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_LABEL: Record<SortKey, string> = {
  'best-value': 'Best value',
  closest: 'Closest',
  'most-space': 'Most space',
  cheapest: 'Cheapest',
};

export type Filters = { hideFull: boolean; freeOnly: boolean; nightOnly: boolean };

export type Rankable = {
  distanceM: number;
  status: Status;
  available: number | null;
  cost: CostEstimate;
  nightParking: boolean;
};

const costOf = (item: Rankable) => (item.cost.kind === 'priced' ? item.cost.cents : Infinity);
const spaceOf = (item: Rankable) => item.available ?? -1;

type Compare = (a: Rankable, b: Rankable) => number;
const byCost: Compare = (a, b) => costOf(a) - costOf(b);
const byDistance: Compare = (a, b) => a.distanceM - b.distanceM;
const bySpace: Compare = (a, b) => spaceOf(b) - spaceOf(a);
const chain =
  (...compares: Compare[]): Compare =>
  (a, b) => {
    for (const compare of compares) {
      const result = compare(a, b);
      if (result !== 0) return result;
    }
    return 0;
  };

const COMPARATORS: Record<SortKey, Compare> = {
  // Cheapest for the visit, then nearest, then most free lots.
  'best-value': chain(byCost, byDistance, bySpace),
  closest: chain(byDistance, byCost),
  'most-space': chain(bySpace, byDistance),
  // Same price order as best value, but ties go to more free lots rather than distance.
  cheapest: chain(byCost, bySpace, byDistance),
};

/**
 * Splits carparks into the main list and a collapsed "Unavailable" group, then sorts the main list.
 * Unavailable = no current lot count, not allowed for this visit, or full while "Hide full" is on.
 * `filteredOut` counts carparks the free-only and night-parking filters removed.
 */
export function rankCarparks<T extends Rankable>(
  items: T[],
  sort: SortKey,
  filters: Filters,
): { main: T[]; unavailable: T[]; filteredOut: number } {
  const main: T[] = [];
  const unavailable: T[] = [];
  let filteredOut = 0;
  for (const item of items) {
    if ((filters.nightOnly && !item.nightParking) || (filters.freeOnly && costOf(item) !== 0)) {
      filteredOut += 1;
      continue;
    }
    const isUnavailable =
      item.status === 'unknown' ||
      item.cost.kind === 'not-allowed' ||
      (filters.hideFull && item.status === 'full');
    (isUnavailable ? unavailable : main).push(item);
  }
  return { main: main.sort(COMPARATORS[sort]), unavailable: unavailable.sort(byDistance), filteredOut };
}
