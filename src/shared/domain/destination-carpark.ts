import { normalizeName } from './mall-rates.js';

/** A carpark this close to the searched place counts as the place's own carpark (about a minute's walk). */
export const AT_DESTINATION_M = 100;

type Candidate = { distanceM: number };

/** "Blk 285E Toh Guan Road" and "285E TOH GUAN ROAD" compare equal; "IMM Building" matches "IMM". */
const nameKey = (name: string) => normalizeName(name.replace(/^\s*blk\s+/i, ''));

/**
 * Finds the carpark that belongs to a searched place: the nearest whose name matches the place's name,
 * otherwise the nearest within AT_DESTINATION_M. Null when neither exists.
 */
export function findDestinationCarpark<T extends Candidate>(
  items: readonly T[],
  placeLabel: string,
  nameOf: (item: T) => string,
): T | null {
  const nearest = (candidates: T[]) =>
    candidates.reduce<T | null>(
      (best, item) => (!best || item.distanceM < best.distanceM ? item : best),
      null,
    );
  const place = nameKey(placeLabel);
  const named = place ? nearest(items.filter((item) => nameKey(nameOf(item)) === place)) : null;
  return named ?? nearest(items.filter((item) => item.distanceM <= AT_DESTINATION_M));
}
