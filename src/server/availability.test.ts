import { describe, expect, it, vi } from 'vitest';
import type { Lots } from '../shared/domain/carpark.js';
import { getAvailability, type AvailabilitySnapshot, type LiveData } from './availability.js';
import { createMemoryStore } from './store.js';

const LOTS: Record<string, Lots> = { A1: { available: 10, total: 50, updatedAt: '2026-12-01T10:00:00' } };
const T0 = Date.parse('2026-12-01T02:00:00Z');

function setup(startAt = T0) {
  let clock = startAt;
  const now = () => clock;
  const store = createMemoryStore(now);
  const refresh = vi.fn<(previous: AvailabilitySnapshot | null) => Promise<LiveData>>(async () => ({
    lots: LOTS,
  }));
  const advance = (ms: number) => (clock += ms);
  return { now, store, refresh, advance, sleep: async () => {} };
}

describe('getAvailability', () => {
  it('fetches on first use and reuses the snapshot within a minute', async () => {
    const deps = setup();
    expect(await getAvailability(deps)).toMatchObject({ stale: false, snapshot: { lots: LOTS } });
    deps.advance(59_000);
    await getAvailability(deps);
    expect(deps.refresh).toHaveBeenCalledTimes(1);
  });

  it('refreshes once a minute however many requests arrive together', async () => {
    const deps = setup();
    await getAvailability(deps);
    deps.advance(61_000);
    await Promise.all(Array.from({ length: 20 }, () => getAvailability(deps)));
    expect(deps.refresh).toHaveBeenCalledTimes(2);
  });

  it('makes only one fetch when 20 requests arrive before any data exists', async () => {
    const deps = setup();
    const results = await Promise.all(Array.from({ length: 20 }, () => getAvailability(deps)));
    expect(deps.refresh).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r !== null)).toBe(true);
  });

  it('serves the last good data marked stale when a refresh fails', async () => {
    const deps = setup();
    await getAvailability(deps);
    deps.advance(5 * 60_000);
    deps.refresh.mockRejectedValueOnce(new Error('network down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await getAvailability(deps)).toMatchObject({ stale: true, snapshot: { lots: LOTS } });
  });

  it('passes the previous snapshot to the refresh, so a partial failure can keep its last good part', async () => {
    const deps = setup();
    await getAvailability(deps);
    deps.advance(61_000);
    await getAvailability(deps);
    expect(deps.refresh.mock.calls[0]).toEqual([null]);
    expect(deps.refresh.mock.calls[1]![0]).toMatchObject({ lots: LOTS });
  });

  it('returns null when no data has ever loaded and the fetch fails', async () => {
    const deps = setup();
    deps.refresh.mockRejectedValueOnce(new Error('network down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await getAvailability(deps)).toBeNull();
  });
});
