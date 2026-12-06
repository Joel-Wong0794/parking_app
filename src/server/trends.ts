import type { Lots } from '../shared/domain/carpark.js';
import type { Store } from './store.js';

/** Lots free per HDB carpark at one past moment. */
type PastCounts = Record<string, number>;

/**
 * A past snapshot never changes, so each 10-minute slot is fetched once and shared by every request
 * through the store. Two hours covers the oldest slot still in use (70 minutes) with room to spare.
 */
const SLOT_TTL_SECONDS = 2 * 60 * 60;

/**
 * Lots free at each slot time, in order. A slot that cannot be loaded is null and is not cached, so
 * the next request tries it again.
 */
export async function getPastCounts(
  store: Store,
  fetchLotsAt: (at: Date) => Promise<Record<string, Lots>>,
  slots: number[],
): Promise<(PastCounts | null)[]> {
  return Promise.all(
    slots.map(async (slot) => {
      const key = `lots-at:${slot}`;
      const cached = await store.get<PastCounts>(key);
      if (cached) return cached;
      try {
        const lots = await fetchLotsAt(new Date(slot));
        const counts = Object.fromEntries(Object.entries(lots).map(([id, entry]) => [id, entry.available]));
        await store.set(key, counts, SLOT_TTL_SECONDS);
        return counts;
      } catch (error) {
        console.error(`Past availability for ${new Date(slot).toISOString()} failed:`, error);
        return null;
      }
    }),
  );
}
