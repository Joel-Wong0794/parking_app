import type { Lots } from '../shared/domain/carpark.js';
import type { Store } from './store.js';

export type AvailabilitySnapshot = { fetchedAt: string; lots: Record<string, Lots> };
export type AvailabilityResult = { snapshot: AvailabilitySnapshot; stale: boolean };

const SNAPSHOT_KEY = 'availability:snapshot';
const LOCK_KEY = 'availability:refresh-lock';
/** data.gov.sg updates every minute; never fetch more often than this, however many users. */
const MAX_AGE_MS = 60_000;
/** Older than this, figures are shown with a "Live data is delayed" warning. */
const STALE_AFTER_MS = 2 * MAX_AGE_MS;
const LOCK_SECONDS = 10;
const WAIT_STEP_MS = 250;
const WAIT_STEPS = 20;

type Deps = {
  store: Store;
  fetchLots: () => Promise<Record<string, Lots>>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

/**
 * Returns the latest availability, refreshing from data.gov.sg at most once a minute across all
 * function instances. Only the request that wins the lock fetches; others use the current snapshot.
 * Returns null only when no data has ever been loaded and none arrives in time.
 */
export async function getAvailability(deps: Deps): Promise<AvailabilityResult | null> {
  const { store, fetchLots } = deps;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

  const snapshot = await store.get<AvailabilitySnapshot>(SNAPSHOT_KEY);
  const ageOf = (s: AvailabilitySnapshot) => now() - Date.parse(s.fetchedAt);
  if (snapshot && ageOf(snapshot) < MAX_AGE_MS) return { snapshot, stale: false };

  const isRefresher = await store.setIfAbsent(LOCK_KEY, now(), LOCK_SECONDS);
  if (!isRefresher) {
    if (snapshot) return { snapshot, stale: ageOf(snapshot) > STALE_AFTER_MS };
    // First ever load is in progress elsewhere: wait briefly for it.
    for (let i = 0; i < WAIT_STEPS; i++) {
      await sleep(WAIT_STEP_MS);
      const arrived = await store.get<AvailabilitySnapshot>(SNAPSHOT_KEY);
      if (arrived) return { snapshot: arrived, stale: false };
    }
    return null;
  }

  try {
    const fresh: AvailabilitySnapshot = { fetchedAt: new Date(now()).toISOString(), lots: await fetchLots() };
    await store.set(SNAPSHOT_KEY, fresh);
    return { snapshot: fresh, stale: false };
  } catch (error) {
    // The lock stays until it expires, so a failing provider is retried at most every LOCK_SECONDS.
    console.error('Availability refresh failed:', error);
    return snapshot ? { snapshot, stale: true } : null;
  }
}
