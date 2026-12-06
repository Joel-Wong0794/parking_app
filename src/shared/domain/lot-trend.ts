/**
 * How lots free have moved over the past hour, for HDB carparks. The server reads data.gov.sg's
 * snapshot at each 10-minute boundary of the past hour; the card compares the current count with the
 * one from an hour ago. Trends are shown only: they never change the order of the list.
 */
export const TREND_SLOT_MS = 10 * 60_000;
/** The current 10-minute boundary and the six before it: an hour of history. */
export const TREND_SLOTS = 7;
/** Most carparks one trends request may ask for (a 2 km search near the centre lists about 150). */
export const MAX_TREND_IDS = 300;

/** Slot times in ms, oldest first: the 10-minute boundaries from an hour before the current one to it. */
export function trendSlots(now: number): number[] {
  const current = Math.floor(now / TREND_SLOT_MS) * TREND_SLOT_MS;
  return Array.from({ length: TREND_SLOTS }, (_, i) => current - (TREND_SLOTS - 1 - i) * TREND_SLOT_MS);
}

export type Trend = {
  direction: 'up' | 'down' | 'steady';
  /** Current lots free minus lots free an hour ago. */
  change: number;
  /** Lots free fell by at least 10, and by at least 20% of the carpark's total. */
  fillingFast: boolean;
};

/**
 * Compares the current count with the one an hour ago. A change smaller than 3 lots, or than 5% of the
 * total, is "steady". No hour-ago count (or no current one) means no trend.
 */
export function describeTrend(
  hourAgo: number | null | undefined,
  current: number | null,
  total: number | null,
): Trend | null {
  if (hourAgo === null || hourAgo === undefined || current === null) return null;
  const change = current - hourAgo;
  const size = total !== null && total > 0 ? total : 0;
  if (Math.abs(change) < Math.max(3, size * 0.05)) return { direction: 'steady', change, fillingFast: false };
  return {
    direction: change < 0 ? 'down' : 'up',
    change,
    fillingFast: change <= -Math.max(10, size * 0.2),
  };
}
