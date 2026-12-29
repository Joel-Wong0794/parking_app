/**
 * How lots free have moved over the past 30 minutes, for HDB carparks. The server reads
 * data.gov.sg's snapshot at each 10-minute boundary of that half hour; the card compares the current
 * count with the one from 30 minutes ago. Best value also uses that count to see which carparks are running
 * out (ranking.ts).
 */
export const TREND_SLOT_MS = 10 * 60_000;
/** The current 10-minute boundary and the three before it: 30 minutes of history. */
export const TREND_SLOTS = 4;
/** Most carparks one trends request may ask for (a 2 km search near the centre lists about 150). */
export const MAX_TREND_IDS = 300;

/** Slot times in ms, oldest first: the 10-minute boundaries from 30 minutes before the current one to it. */
export function trendSlots(now: number): number[] {
  const current = Math.floor(now / TREND_SLOT_MS) * TREND_SLOT_MS;
  return Array.from({ length: TREND_SLOTS }, (_, i) => current - (TREND_SLOTS - 1 - i) * TREND_SLOT_MS);
}

export type Trend = {
  direction: 'up' | 'down' | 'steady';
  /** Current lots free minus lots free 30 minutes ago. */
  change: number;
  /** Lots free fell by at least 5, and by at least 10% of the carpark's total. */
  fillingFast: boolean;
};

/**
 * Compares the current count with the one 30 minutes ago. A change smaller than 3 lots, or than 5% of
 * the total, is "steady". No count from 30 minutes ago (or no current one) means no trend.
 */
export function describeTrend(
  before: number | null | undefined,
  current: number | null,
  total: number | null,
): Trend | null {
  if (before === null || before === undefined || current === null) return null;
  const change = current - before;
  const size = total !== null && total > 0 ? total : 0;
  if (Math.abs(change) < Math.max(3, size * 0.05)) return { direction: 'steady', change, fillingFast: false };
  return {
    direction: change < 0 ? 'down' : 'up',
    change,
    fillingFast: change <= -Math.max(5, size * 0.1),
  };
}
