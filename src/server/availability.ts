import type { Lots, OtherCarpark } from '../shared/domain/carpark.js';
import type { Store } from './store.js';

export type LiveData = {
  /** HDB car lots from data.gov.sg, by carpark number. */
  lots: Record<string, Lots>;
  /** LTA and URA carparks from LTA DataMall. Missing in snapshots saved before LTA was added. */
  others?: OtherCarpark[];
};
export type AvailabilitySnapshot = LiveData & { fetchedAt: string };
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
  /** Fetches fresh data. `previous` lets a partial failure keep the last good part. */
  refresh: (previous: AvailabilitySnapshot | null) => Promise<LiveData>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

/**
 * Returns the latest availability, refreshing the live feeds at most once a minute across all
 * function instances. Only the request that wins the lock fetches; others use the current snapshot.
 * Returns null only when no data has ever been loaded and none arrives in time.
 */
export async function getAvailability(deps: Deps): Promise<AvailabilityResult | null> {
  const { store, refresh } = deps;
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
    const fresh: AvailabilitySnapshot = {
      ...(await refresh(snapshot)),
      fetchedAt: new Date(now()).toISOString(),
    };
    await store.set(SNAPSHOT_KEY, fresh);
    return { snapshot: fresh, stale: false };
  } catch (error) {
    // The lock stays until it expires, so a failing provider is retried at most every LOCK_SECONDS.
    console.error('Availability refresh failed:', error);
    return snapshot ? { snapshot, stale: true } : null;
  }
}
