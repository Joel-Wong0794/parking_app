import { describe, expect, it } from 'vitest';
import { describeBackup, describePick } from './pick-reason.js';
import type { CostEstimate } from './pricing.js';
import type { Rankable } from './ranking.js';

const priced = (cents: number): CostEstimate => ({ kind: 'priced', cents, basis: 'standard', caveats: [] });
const unlisted: CostEstimate = { kind: 'unlisted' };

/** `walk` is in whole minutes at 80 m per minute. */
function row(walk: number, cents: number | null, overrides: Partial<Rankable> = {}): Rankable {
  return {
    distanceM: walk * 80,
    status: 'plenty',
    available: 100,
    total: 200,
    lotsBefore: null,
    cost: cents === null ? unlisted : priced(cents),
    nightParking: true,
    ...overrides,
  };
}

const almostFull = (lots: number) => ({ status: 'almost-full', available: lots }) as const;
const runningOut = { status: 'limited', available: 14, total: 100, lotsBefore: 36 } as const;
const uncounted = { status: 'no-live-count', available: null, total: null } as const;
const full = { status: 'full', available: 0 } as const;

describe('describePick', () => {
  it.each<[string, Rankable, Rankable[], string]>([
    ['in doubt, running out', row(3, 120, runningOut), [], 'Most lots free nearby, but running out.'],
    ['in doubt, 4 lots', row(3, 120, almostFull(4)), [], 'Most lots free nearby, but only 4 left.'],
    ['without a price', row(3, null), [], "Has space, but the price isn't known."],
    ['nearest has 2 lots', row(3, 120), [row(1, 120, almostFull(2))], 'Nearest has only 2 lots free.'],
    ['nearest has 1 lot', row(3, 120), [row(1, 120, almostFull(1))], 'Nearest has only 1 lot free.'],
    ['nearest is running out', row(3, 120), [row(1, 120, runningOut)], 'Nearest is running out.'],
    ['never counted', row(1, 120, uncounted), [], 'No live count, so it may be full.'],
    ['nearest is never counted', row(3, 120), [row(1, 100, uncounted)], 'Nearest has no live count.'],
    [
      'a further carpark is never counted',
      row(3, 120),
      [row(5, 100, uncounted)],
      'Nearest and cheapest with space.',
    ],
    ['nearest is full', row(3, 120), [row(1, 120, full)], 'Nearest is full.'],
    ['nearest and cheapest', row(1, 120), [row(3, 180)], 'Nearest and cheapest with space.'],
    [
      'cheapest only',
      row(3, 120),
      [row(1, 300), row(4, 120)],
      'Cheapest with space, 2 min further than the nearest.',
    ],
    ['closer', row(1, 300), [row(7, 120)], 'S$1.80 more than the cheapest, but 6 min closer.'],
    [
      'closer within the same minute',
      row(1, 180, { distanceM: 10 }),
      [row(1, 120, { distanceM: 79 })],
      'S$0.60 more than the cheapest, but closer.',
    ],
    [
      'price ties: compares with the nearest of the cheapest',
      row(1, 300),
      [row(9, 120), row(7, 120)],
      'S$1.80 more than the cheapest, but 6 min closer.',
    ],
    [
      'a nearer carpark has space but no known price',
      row(5, 120),
      [row(1, null)],
      'Cheapest known price with space, 4 min further than the nearest.',
    ],
    [
      'nearest, and another has no known price',
      row(1, 120),
      [row(5, null)],
      'Nearest with space, at the cheapest known price.',
    ],
  ])('%s', (_, pick, others, text) => {
    expect(describePick(pick, [pick, ...others], true)).toBe(text);
  });

  it('ignores a nearer carpark with no lot count or not allowed for this visit', () => {
    const pick = row(3, 120);
    const unknown = row(1, 120, { status: 'unknown', available: null });
    const season = row(1, 120, { ...full, cost: { kind: 'not-allowed', reason: 'Season parking only' } });
    expect(describePick(pick, [unknown, season, pick], true)).toBe('Nearest and cheapest with space.');
  });

  it.each<[string, Rankable, Rankable[], string]>([
    ['almost full now', row(1, 120, almostFull(4)), [row(3, 120)], 'Nearest and cheapest.'],
    [
      'the nearest is almost full now',
      row(3, 120),
      [row(1, 300, almostFull(2))],
      'Cheapest, 2 min further than the nearest.',
    ],
    ['without a price', row(3, null), [], "The price isn't known."],
  ])('says nothing about space for a scheduled start: %s', (_, pick, others, text) => {
    expect(describePick(pick, [pick, ...others], false)).toBe(text);
  });
});

describe('describeBackup', () => {
  it.each<[Rankable, Rankable, string]>([
    [row(4, 120), row(3, 120), 'Same price, 1 min further.'],
    [row(1, 300), row(3, 120), 'S$1.80 more, 2 min closer.'],
    [row(3, 60), row(3, 120), 'S$0.60 less, same walk.'],
    [row(3, 120), row(3, 120), 'Same price and walk.'],
    [row(1, null), row(5, 120), 'Price not known, 4 min closer.'],
    [row(4, 120), row(3, null), '1 min further.'],
    [row(3, 120), row(3, null), 'Same walk.'],
    [row(4, 120, full), row(3, 120), 'Full right now.'],
    [row(4, 120, { status: 'unknown' }), row(3, 120), 'No current lot count.'],
    [
      row(4, 120, { cost: { kind: 'not-allowed', reason: 'Season parking only' } }),
      row(3, 120),
      'Season parking only',
    ],
  ])('case %#', (backup, first, text) => {
    expect(describeBackup(backup, first, true)).toBe(text);
  });

  it('says when a backup is running out, unless the visit is later', () => {
    expect(describeBackup(row(2, 120, runningOut), row(3, 120), true)).toBe(
      'Running out. Same price, 1 min closer.',
    );
    expect(describeBackup(row(2, 120, runningOut), row(3, 120), false)).toBe('Same price, 1 min closer.');
  });
});

describe('describeBackup for a carpark with no live count', () => {
  it('says so before comparing, except for a later visit', () => {
    const backup = row(1, 180, uncounted);
    expect(describeBackup(backup, row(3, 120), true)).toBe('No live count. S$0.60 more, 2 min closer.');
    expect(describeBackup(backup, row(3, 120), false)).toBe('S$0.60 more, 2 min closer.');
  });
});
