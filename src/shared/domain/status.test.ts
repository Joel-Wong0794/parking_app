import { describe, expect, it } from 'vitest';
import { getStatus } from './status.js';

const now = new Date('2026-12-02T10:00:00+08:00');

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
    expect(getStatus(lots, now)).toBe(expected);
  });
});

describe('getStatus with an old count', () => {
  const lots = (updatedAt: string) => ({ available: 50, total: 100, updatedAt });

  it('keeps the status for a count up to 60 minutes old', () => {
    expect(getStatus(lots('2026-12-02T09:00:00'), now)).toBe('plenty');
  });

  it('is unknown once the count is more than 60 minutes old', () => {
    expect(getStatus(lots('2026-12-02T08:59:59'), now)).toBe('unknown');
    expect(getStatus(lots('2026-12-01T17:58:00'), now)).toBe('unknown');
  });

  it('is unknown when the count has an unreadable time', () => {
    expect(getStatus(lots('not a time'), now)).toBe('unknown');
  });
});
