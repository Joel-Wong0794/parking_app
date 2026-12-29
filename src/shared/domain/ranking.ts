import { WALK_METERS_PER_MINUTE } from './geo.js';
import type { CostEstimate } from './pricing.js';
import { getStatus, type Status } from './status.js';

export const SORT_KEYS = ['best-value', 'closest', 'most-space', 'cheapest'] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_LABEL: Record<SortKey, string> = {
  'best-value': 'Best value',
  closest: 'Closest',
  'most-space': 'Most space',
  cheapest: 'Cheapest',
};

/**
 * What a minute of walking is worth in Best value. S$3.00 at the destination is preferred to S$1.20 with
 * a 6-minute walk, so it is at least 30 cents. Used for sorting only, never shown as a price.
 */
export const WALK_CENTS_PER_MINUTE = 40;

/** In Best value the searched place's own carpark is never listed below this many others. */
const PINNED_MAX_INDEX = 2;

export type Filters = { hideFull: boolean; freeOnly: boolean; nightOnly: boolean };

export type Rankable = {
  distanceM: number;
  status: Status;
  available: number | null;
  total: number | null;
  /** Lots free 30 minutes ago; null when unknown. */
  lotsBefore: number | null;
  cost: CostEstimate;
  nightParking: boolean;
};

/** 'uncounted': no feed covers the carpark, so it may or may not have space. */
export type SpaceGroup = 'clear' | 'unpriced' | 'uncounted' | 'doubt';

export type Ranked<T> = {
  main: T[];
  unavailable: T[];
  /** Carparks the free-only and night-parking filters removed. */
  filteredOut: number;
  /** The searched place's own carpark, when it is among the results. */
  pinnedId: string | null;
  /** True when that carpark was moved up the list, or kept despite its status or the filters. */
  pinnedMoved: boolean;
};

const costOf = (item: Rankable) => (item.cost.kind === 'priced' ? item.cost.cents : Infinity);
const spaceOf = (item: Rankable) => item.available ?? -1;

/** True when losing as many lots again in the next 30 minutes would leave it almost full or full. */
export function isRunningOut({ available, total, lotsBefore }: Rankable): boolean {
  if (available === null || lotsBefore === null || available >= lotsBefore) return false;
  const projected = Math.max(0, available - (lotsBefore - available));
  // Without an update time the count is never stale, so the date does not matter.
  const status = getStatus({ available: projected, total }, new Date(0));
  return status === 'almost-full' || status === 'full';
}

/** `checkSpace` is false for a scheduled start: lots free now say little about a later visit. */
export function spaceGroup(item: Rankable, checkSpace: boolean): SpaceGroup {
  if (checkSpace && (item.status === 'almost-full' || item.status === 'full' || isRunningOut(item)))
    return 'doubt';
  if (checkSpace && item.status === 'no-live-count') return 'uncounted';
  return item.cost.kind === 'priced' ? 'clear' : 'unpriced';
}

/** True when nothing shows it has space now: almost full, running out, or never counted. */
export function mayBeFull(item: Rankable, checkSpace: boolean): boolean {
  const group = spaceGroup(item, checkSpace);
  return group === 'doubt' || group === 'uncounted';
}

/** Not full, not unknown, and allowed for this visit. */
export const isUsable = (item: Rankable): boolean =>
  item.status !== 'full' && item.status !== 'unknown' && item.cost.kind !== 'not-allowed';

type Compare<T> = (a: T, b: T) => number;
const byCost: Compare<Rankable> = (a, b) => (costOf(a) === costOf(b) ? 0 : costOf(a) - costOf(b));
const byDistance: Compare<Rankable> = (a, b) => a.distanceM - b.distanceM;
const bySpace: Compare<Rankable> = (a, b) => spaceOf(b) - spaceOf(a);
const byId: Compare<{ id: string }> = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const chain =
  <T>(...compares: Compare<T>[]): Compare<T> =>
  (a, b) => {
    for (const compare of compares) {
      const result = compare(a, b);
      if (result !== 0) return result;
    }
    return 0;
  };

const weightedCost = (item: Rankable) =>
  costOf(item) + (item.distanceM / WALK_METERS_PER_MINUTE) * WALK_CENTS_PER_MINUTE;

const GROUP_ORDER: Record<SpaceGroup, number> = { clear: 0, unpriced: 1, uncounted: 2, doubt: 3 };
const WITHIN_GROUP: Record<SpaceGroup, Compare<Rankable>> = {
  clear: chain((a, b) => weightedCost(a) - weightedCost(b), bySpace, byDistance),
  unpriced: byDistance,
  uncounted: byDistance,
  doubt: chain(bySpace, byDistance),
};

const byBestValue =
  (checkSpace: boolean): Compare<Rankable> =>
  (a, b) => {
    const group = spaceGroup(a, checkSpace);
    return GROUP_ORDER[group] - GROUP_ORDER[spaceGroup(b, checkSpace)] || WITHIN_GROUP[group](a, b);
  };

const COMPARATORS: Record<Exclude<SortKey, 'best-value'>, Compare<Rankable>> = {
  closest: chain(byDistance, byCost),
  'most-space': chain(bySpace, byDistance),
  // Price alone: ties go to more free lots rather than distance.
  cheapest: chain(byCost, bySpace, byDistance),
};

/**
 * Splits carparks into the main list and a collapsed "Unavailable" group, then sorts the main list.
 * Unavailable = no current lot count, not allowed for this visit, or full while "Hide full" is on.
 * A carpark no feed covers ('no-live-count') stays in the main list: having no counter says nothing about
 * whether it is usable.
 *
 * `pinnedId` is the searched place's own carpark, always kept in the main list so the user sees it. In
 * Best value it takes its ranked place, but never lower than third. In the other sorts it leads.
 */
export function rankCarparks<T extends Rankable & { id: string }>(
  items: T[],
  sort: SortKey,
  filters: Filters,
  pinnedId: string | null = null,
  checkSpace = true,
): Ranked<T> {
  const main: T[] = [];
  const unavailable: T[] = [];
  let pinned: T | null = null;
  let filteredOut = 0;
  for (const item of items) {
    const isPinned = item.id === pinnedId;
    if (isPinned) pinned = item;
    if ((filters.nightOnly && !item.nightParking) || (filters.freeOnly && costOf(item) !== 0)) {
      if (!isPinned) filteredOut += 1;
      continue;
    }
    const isUnavailable =
      item.status === 'unknown' ||
      item.cost.kind === 'not-allowed' ||
      (filters.hideFull && item.status === 'full');
    if (!isUnavailable) main.push(item);
    else if (!isPinned) unavailable.push(item);
  }
  main.sort(sort === 'best-value' ? chain<T>(byBestValue(checkSpace), byId) : COMPARATORS[sort]);

  let pinnedMoved = false;
  if (pinned) {
    const rankedAt = main.indexOf(pinned);
    const target = sort === 'best-value' ? PINNED_MAX_INDEX : 0;
    if (rankedAt === -1 || rankedAt > target) {
      if (rankedAt !== -1) main.splice(rankedAt, 1);
      main.splice(target, 0, pinned);
      pinnedMoved = true;
    }
  }
  return {
    main,
    unavailable: unavailable.sort(byDistance),
    filteredOut,
    pinnedId: pinned?.id ?? null,
    pinnedMoved,
  };
}
