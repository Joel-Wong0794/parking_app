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
 * A carpark no feed covers ('no-live-count') stays in the main list: having no counter says nothing about
 * whether it is usable.
 * `filteredOut` counts carparks the free-only and night-parking filters removed.
 *
 * `pinnedId` is the searched place's own carpark: it always leads the main list, whatever its status
 * and the filters, so the user sees it before the alternatives. The rest keep the chosen sort.
 */
export function rankCarparks<T extends Rankable & { id: string }>(
  items: T[],
  sort: SortKey,
  filters: Filters,
  pinnedId: string | null = null,
): { main: T[]; unavailable: T[]; filteredOut: number; pinnedId: string | null } {
  const main: T[] = [];
  const unavailable: T[] = [];
  let pinned: T | null = null;
  let filteredOut = 0;
  for (const item of items) {
    if (item.id === pinnedId) {
      pinned = item;
      continue;
    }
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
  main.sort(COMPARATORS[sort]);
  if (pinned) main.unshift(pinned);
  return { main, unavailable: unavailable.sort(byDistance), filteredOut, pinnedId: pinned?.id ?? null };
}
