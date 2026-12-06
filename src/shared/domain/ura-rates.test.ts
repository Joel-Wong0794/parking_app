import { describe, expect, it } from 'vitest';
import { describeBand, estimateUraCost, type UraRateBand } from './ura-rates';

const per30 = (cents: number) => ({ cents, perMinutes: 30 });
const FREE = { cents: 0, perMinutes: 0 };

// Shaped like URA carpark A0004: free early and overnight, $0.60 per 30 min in the day.
const ALIWAL: UraRateBand[] = [
  { start: 420, end: 510, weekday: FREE, saturday: FREE, sunday: FREE },
  { start: 510, end: 1020, weekday: per30(60), saturday: per30(60), sunday: per30(60) },
  { start: 1020, end: 1320, weekday: per30(60), saturday: per30(60), sunday: per30(60) },
  { start: 1320, end: 420, weekday: FREE, saturday: FREE, sunday: FREE },
];

// Shaped like a central URA carpark: per-30 rates with a $5.60 overnight cap on top.
const CENTRAL: UraRateBand[] = [
  { start: 420, end: 1020, weekday: per30(150), saturday: per30(150), sunday: per30(80) },
  { start: 1020, end: 1350, weekday: per30(80), saturday: per30(80), sunday: per30(80) },
  { start: 1350, end: 420, weekday: per30(70), saturday: per30(70), sunday: per30(70) },
  {
    start: 1350,
    end: 420,
    weekday: { cents: 560, perMinutes: 510 },
    saturday: { cents: 560, perMinutes: 510 },
    sunday: { cents: 560, perMinutes: 510 },
  },
];

// Singapore times (UTC+8). 8 Dec 2026 is a Tuesday.
const at = (local: string) => new Date(`${local}+08:00`);

describe('estimateUraCost', () => {
  it('charges each 30-minute block at the band it starts in, a partial block in full', () => {
    expect(estimateUraCost(ALIWAL, at('2026-12-08T14:00'), 2, [])).toBe(4 * 60);
    expect(estimateUraCost(ALIWAL, at('2026-12-08T14:00'), 1.25, [])).toBe(3 * 60);
  });

  it('charges nothing in free bands, including across midnight', () => {
    // 9 pm for 12 h: 9–10 pm paid (2 blocks), 10 pm–8:30 am free, 8:30–9 am paid (1 block).
    expect(estimateUraCost(ALIWAL, at('2026-12-08T21:00'), 12, [])).toBe(3 * 60);
  });

  it('applies the overnight cap once per night', () => {
    // 10:30 pm–6:30 am is 16 blocks at $0.70 = $11.20, capped at $5.60.
    expect(estimateUraCost(CENTRAL, at('2026-12-08T22:30'), 8, [])).toBe(560);
  });

  it('uses Sunday rates on Sundays and public holidays', () => {
    expect(estimateUraCost(CENTRAL, at('2026-12-13T10:00'), 1, [])).toBe(2 * 80);
    expect(estimateUraCost(CENTRAL, at('2026-12-25T10:00'), 1, ['2026-12-25'])).toBe(2 * 80);
    expect(estimateUraCost(CENTRAL, at('2026-12-08T10:00'), 1, [])).toBe(2 * 150);
  });

  it('gives no estimate when part of the visit has no listed rate', () => {
    const daytimeOnly = [ALIWAL[1]!];
    expect(estimateUraCost(daytimeOnly, at('2026-12-08T16:00'), 2, [])).toBeNull();
  });
});

describe('describeBand', () => {
  it('merges days with the same price and names caps and free bands', () => {
    expect(describeBand(ALIWAL[1]!)).toBe('$0.60 per 30 min, every day');
    expect(describeBand(ALIWAL[0]!)).toBe('Free, every day');
    expect(describeBand(CENTRAL[0]!)).toBe('Mon–Sat $1.50 per 30 min; Sun & PH $0.80 per 30 min');
    expect(describeBand(CENTRAL[3]!)).toBe('$5.60 cap, every day');
  });
});
