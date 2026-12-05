import { describe, expect, it } from 'vitest';
import { freeShare, getStatus } from './status.js';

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

describe('getStatus without a published total (LTA and URA carparks)', () => {
  it.each([
    [0, 'full'],
    [1, 'almost-full'],
    [4, 'almost-full'],
    [5, 'limited'],
    [19, 'limited'],
    [20, 'plenty'],
    [400, 'plenty'],
  ] as const)('%i lots free → %s', (available, expected) => {
    expect(getStatus({ available, total: null }, now)).toBe(expected);
  });

  it('is still unknown once the count is more than 60 minutes old', () => {
    expect(getStatus({ available: 50, total: null, updatedAt: '2026-12-02T08:59:59' }, now)).toBe('unknown');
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

describe('freeShare', () => {
  it('is the share of lots free, from 0 to 1', () => {
    expect(freeShare({ available: 44, total: 119 })).toBeCloseTo(0.37, 2);
    expect(freeShare({ available: 0, total: 100 })).toBe(0);
    expect(freeShare({ available: 100, total: 100 })).toBe(1);
  });

  it('stays within 0 to 1 when the feed reports odd counts', () => {
    expect(freeShare({ available: -3, total: 100 })).toBe(0);
    expect(freeShare({ available: 120, total: 100 })).toBe(1);
    expect(freeShare({ available: 5, total: 0 })).toBe(0);
    expect(freeShare({ available: 5, total: null })).toBe(0);
  });
});
