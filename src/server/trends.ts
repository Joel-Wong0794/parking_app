import type { Lots, OtherCarpark } from '../shared/domain/carpark.js';
import { TREND_SLOT_MS } from '../shared/domain/lot-trend.js';
import type { Store } from './store.js';

/** Lots free per HDB carpark at one past moment. */
type PastCounts = Record<string, number>;

/**
 * A past snapshot never changes, so each 10-minute slot is fetched once and shared by every request
 * through the store. An hour covers the oldest slot still in use (40 minutes) with room to spare.
 */
const SLOT_TTL_SECONDS = 60 * 60;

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

/**
 * LTA DataMall (malls, developments, URA carparks) keeps no history, so the server records its own:
 * the first count taken in each 10-minute slot, by carpark id. Refreshes record as they happen, and a
 * QStash schedule calls /api/record so slots fill in while nobody has the app open.
 */
const recordedKey = (slot: number) => `others-at:${slot}`;
const slotOf = (at: number) => Math.floor(at / TREND_SLOT_MS) * TREND_SLOT_MS;

/** Saves these counts for the slot `at` falls in, unless that slot already has a recording. */
export async function recordOtherCounts(store: Store, others: OtherCarpark[], at: number): Promise<void> {
  const counts = Object.fromEntries(others.map((carpark) => [carpark.id, carpark.lots.available]));
  await store.setIfAbsent(recordedKey(slotOf(at)), counts, SLOT_TTL_SECONDS);
}

export async function hasRecording(store: Store, at: number): Promise<boolean> {
  return (await store.get(recordedKey(slotOf(at)))) !== null;
}

/** Recorded counts at each slot time, in order; null where nothing was recorded. */
export function getRecordedCounts(store: Store, slots: number[]): Promise<(PastCounts | null)[]> {
  return Promise.all(slots.map((slot) => store.get<PastCounts>(recordedKey(slot))));
}
