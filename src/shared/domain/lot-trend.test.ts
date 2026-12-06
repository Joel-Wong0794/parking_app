import { describe, expect, it } from 'vitest';
import { describeTrend, TREND_SLOT_MS, trendSlots } from './lot-trend';

describe('trendSlots', () => {
  it('gives four 10-minute boundaries, oldest first, ending at the current one', () => {
    const now = Date.parse('2026-12-06T06:47:30Z');
    const slots = trendSlots(now);
    expect(slots).toHaveLength(4);
    expect(new Date(slots[3]!).toISOString()).toBe('2026-12-06T06:40:00.000Z');
    expect(new Date(slots[0]!).toISOString()).toBe('2026-12-06T06:10:00.000Z');
    expect(slots[1]! - slots[0]!).toBe(TREND_SLOT_MS);
  });
});

describe('describeTrend', () => {
  it('calls small changes steady: under 3 lots, or under 5% of the total', () => {
    expect(describeTrend(50, 48, 100)).toEqual({ direction: 'steady', change: -2, fillingFast: false });
    expect(describeTrend(300, 290, 400)).toMatchObject({ direction: 'steady' });
    expect(describeTrend(300, 279, 400)).toMatchObject({ direction: 'down', change: -21 });
  });

  it('flags filling fast when lots fall by 10% of the total and at least 5', () => {
    expect(describeTrend(80, 70, 100)).toMatchObject({ direction: 'down', fillingFast: true });
    expect(describeTrend(50, 42, 100)).toMatchObject({ direction: 'down', fillingFast: false });
    // A small carpark: 4 of 30 is over 10% but under 5 lots.
    expect(describeTrend(20, 16, 30)).toMatchObject({ direction: 'down', fillingFast: false });
  });

  it('reports rising counts as up, never filling fast', () => {
    expect(describeTrend(10, 40, 100)).toEqual({ direction: 'up', change: 30, fillingFast: false });
  });

  it('gives no trend without a count from 30 minutes ago or a current one', () => {
    expect(describeTrend(null, 40, 100)).toBeNull();
    expect(describeTrend(undefined, 40, 100)).toBeNull();
    expect(describeTrend(40, null, 100)).toBeNull();
  });
});
