import { parseSgTimestamp } from './sg-time.js';

/** A lot count older than this says nothing about the lots free now. */
export const STALE_LOTS_MS = 60 * 60 * 1000;

export type Status = 'plenty' | 'limited' | 'almost-full' | 'full' | 'unknown';

export const STATUS_LABEL: Record<Status, string> = {
  plenty: 'Plenty',
  limited: 'Limited',
  'almost-full': 'Almost full',
  full: 'Full',
  unknown: 'Unknown',
};

type LotCount = { available: number; total: number; updatedAt?: string };

/** True when the count is too old to trust, or its time can't be read. */
export function isLotCountStale(lots: LotCount, now: Date): boolean {
  if (lots.updatedAt === undefined) return false;
  const updated = parseSgTimestamp(lots.updatedAt);
  return updated === null || now.getTime() - updated.getTime() > STALE_LOTS_MS;
}

/**
 * Availability status from car lots. A total of 0 means "no data", not "full".
 * A count more than 60 minutes old is "unknown": it no longer describes the carpark now.
 */
export function getStatus(lots: LotCount | null, now: Date): Status {
  if (!lots || lots.total <= 0 || isLotCountStale(lots, now)) return 'unknown';
  const { available, total } = lots;
  if (available <= 0) return 'full';
  if (available < 5 || available / total < 0.05) return 'almost-full';
  if (available >= 20 && available / total >= 0.2) return 'plenty';
  return 'limited';
}

/** Share of lots free, 0–1, clamped so odd feed counts never overflow the bar. */
export function freeShare({ available, total }: { available: number; total: number }): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, available / total));
}
