import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './store.js';

function clockedStore() {
  let clock = 1_000_000;
  const store = createMemoryStore(() => clock);
  return { store, advance: (ms: number) => (clock += ms) };
}

describe('memory store', () => {
  it('returns null for missing keys and keeps values without a TTL', async () => {
    const { store, advance } = clockedStore();
    expect(await store.get('missing')).toBeNull();
    await store.set('k', { a: 1 });
    advance(365 * 24 * 3600 * 1000);
    expect(await store.get('k')).toEqual({ a: 1 });
  });

  it('expires values after their TTL', async () => {
    const { store, advance } = clockedStore();
    await store.set('k', 'v', 10);
    advance(9_999);
    expect(await store.get('k')).toBe('v');
    advance(1);
    expect(await store.get('k')).toBeNull();
  });

  it('acts as a lock: only the first setIfAbsent wins until the lock expires', async () => {
    const { store, advance } = clockedStore();
    expect(await store.setIfAbsent('lock', 1, 10)).toBe(true);
    expect(await store.setIfAbsent('lock', 2, 10)).toBe(false);
    expect(await store.get('lock')).toBe(1);
    advance(10_000);
    expect(await store.setIfAbsent('lock', 3, 10)).toBe(true);
    expect(await store.get('lock')).toBe(3);
  });

  it('stores falsy values faithfully', async () => {
    const { store } = clockedStore();
    await store.set('zero', 0);
    expect(await store.get('zero')).toBe(0);
  });
});
