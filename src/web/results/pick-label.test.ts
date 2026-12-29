import { describe, expect, it } from 'vitest';
import type { Rankable } from '../../shared/domain/ranking';
import { pickLabel, pickReason, type PickContext } from './pick-label';

const row = (overrides: Partial<Rankable> = {}): Rankable => ({
  distanceM: 240,
  status: 'plenty',
  available: 100,
  total: 200,
  lotsBefore: null,
  cost: { kind: 'priced', cents: 120, basis: 'standard', caveats: [] },
  nightParking: true,
  ...overrides,
});
const almostFull = row({ status: 'almost-full', available: 3 });
const full = row({ status: 'full', available: 0 });
const context = (overrides: Partial<PickContext> = {}): PickContext => ({
  index: 0,
  sort: 'best-value',
  checkSpace: true,
  picksChanged: false,
  atDestination: false,
  pinnedMoved: false,
  ...overrides,
});

describe('pickLabel', () => {
  it.each<[string, Rankable, Partial<PickContext>, string | null]>([
    ['first with space', row(), {}, 'Top pick'],
    ['first without a price', row({ cost: { kind: 'unlisted' } }), {}, 'Top pick'],
    ['first in doubt', almostFull, {}, 'Best chance'],
    ['first with no live count', row({ status: 'no-live-count', available: null }), {}, 'Best chance'],
    ['first for a scheduled start', almostFull, { checkSpace: false }, 'Best value'],
    ['first in another sort', row(), { sort: 'closest' }, 'Closest'],
    ['first when picks changed', full, { picksChanged: true }, 'Earlier pick'],
    ['second', row(), { index: 1 }, 'Backup 1'],
    ['third', row(), { index: 2 }, 'Backup 2'],
    ['a backup that is now full', full, { index: 1 }, null],
    ['second in another sort', row(), { index: 1, sort: 'closest' }, null],
    ['destination, ranked', row(), { atDestination: true }, 'Top pick · At your destination'],
    [
      'destination, moved up',
      row(),
      { index: 2, atDestination: true, pinnedMoved: true },
      'At your destination',
    ],
    ['destination, full', full, { index: 1, atDestination: true }, 'At your destination'],
    [
      'destination in another sort',
      row(),
      { index: 1, sort: 'closest', atDestination: true },
      'At your destination',
    ],
  ])('%s', (_, item, overrides, label) => {
    expect(pickLabel(item, context(overrides))).toBe(label);
  });
});

describe('pickReason', () => {
  const second = row({ distanceM: 320 });
  it('explains the first pick and compares the others with it', () => {
    const all = [row(), second];
    expect(pickReason(all[0]!, all[0]!, all, context())).toBe('Nearest and cheapest with space.');
    expect(pickReason(second, all[0]!, all, context({ index: 1 }))).toBe('Same price, 1 min further.');
  });
  it('gives no reason for an earlier pick or for the first card of another sort', () => {
    const first = row();
    expect(pickReason(first, first, [first], context({ picksChanged: true }))).toBeNull();
    expect(pickReason(first, first, [first], context({ sort: 'closest' }))).toBeNull();
  });
  it('says what is wrong with a first carpark that cannot be used', () => {
    expect(pickReason(full, full, [full], context({ sort: 'closest', atDestination: true }))).toBe(
      'Full right now.',
    );
  });
});
