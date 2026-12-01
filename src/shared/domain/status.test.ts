import { describe, expect, it } from 'vitest';
import { getStatus } from './status.js';

describe('getStatus', () => {
  it.each([
    [{ available: 20, total: 100 }, 'plenty'],
    [{ available: 19, total: 50 }, 'limited'],
    [{ available: 25, total: 200 }, 'limited'], // 20+ lots but under 20% of total
    [{ available: 5, total: 100 }, 'limited'],
    [{ available: 4, total: 40 }, 'almost-full'],
    [{ available: 1, total: 10 }, 'almost-full'],
    [{ available: 20, total: 500 }, 'almost-full'], // under 5% of total
    [{ available: 0, total: 100 }, 'full'],
    [{ available: 0, total: 0 }, 'unknown'],
    [null, 'unknown'],
  ] as const)('%o → %s', (lots, expected) => {
    expect(getStatus(lots)).toBe(expected);
  });
});
