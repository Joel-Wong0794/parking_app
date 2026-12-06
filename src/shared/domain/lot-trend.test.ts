import { describe, expect, it } from 'vitest';
import { describeTrend, TREND_SLOT_MS, trendSlots } from './lot-trend';

describe('trendSlots', () => {
  it('gives seven 10-minute boundaries, oldest first, ending at the current one', () => {
    const now = Date.parse('2026-12-06T06:47:30Z');
    const slots = trendSlots(now);
    expect(slots).toHaveLength(7);
    expect(new Date(slots[6]!).toISOString()).toBe('2026-12-06T06:40:00.000Z');
    expect(new Date(slots[0]!).toISOString()).toBe('2026-12-06T05:40:00.000Z');
    expect(slots[1]! - slots[0]!).toBe(TREND_SLOT_MS);
  });
});

describe('describeTrend', () => {
  it('calls small changes steady: under 3 lots, or under 5% of the total', () => {
    expect(describeTrend(50, 48, 100)).toEqual({ direction: 'steady', change: -2, fillingFast: false });
    expect(describeTrend(300, 290, 400)).toMatchObject({ direction: 'steady' });
    expect(describeTrend(300, 279, 400)).toMatchObject({ direction: 'down', change: -21 });
  });

  it('flags filling fast when lots fall by 20% of the total and at least 10', () => {
    expect(describeTrend(80, 58, 100)).toMatchObject({ direction: 'down', fillingFast: true });
    expect(describeTrend(80, 65, 100)).toMatchObject({ direction: 'down', fillingFast: false });
    // A small carpark: 8 of 30 is over 20% but under 10 lots.
    expect(describeTrend(20, 12, 30)).toMatchObject({ direction: 'down', fillingFast: false });
  });

  it('reports rising counts as up, never filling fast', () => {
    expect(describeTrend(10, 40, 100)).toEqual({ direction: 'up', change: 30, fillingFast: false });
  });

  it('gives no trend without an hour-ago count or a current one', () => {
    expect(describeTrend(null, 40, 100)).toBeNull();
    expect(describeTrend(undefined, 40, 100)).toBeNull();
    expect(describeTrend(40, null, 100)).toBeNull();
  });
});
