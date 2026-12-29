import { describe, expect, it } from 'vitest';
import type { CostEstimate } from './pricing.js';
import { isRunningOut, isUsable, rankCarparks, type Rankable } from './ranking.js';
import type { Status } from './status.js';

const priced = (cents: number): CostEstimate => ({ kind: 'priced', cents, basis: 'standard', caveats: [] });

function item(id: string, overrides: Partial<Rankable> = {}): Rankable & { id: string } {
  return {
    id,
    distanceM: 500,
    status: 'plenty' as Status,
    available: 50,
    total: 200,
    lotsBefore: null,
    cost: priced(240),
    nightParking: true,
    ...overrides,
  };
}

const ids = (list: { id: string }[]) => list.map((x) => x.id);
const defaults = { hideFull: true, freeOnly: false, nightOnly: false };

describe('rankCarparks', () => {
  const best = (items: ReturnType<typeof item>[], pinned: string | null = null, checkSpace = true) =>
    rankCarparks(items, 'best-value', defaults, pinned, checkSpace);

  it('adds 40 cents a minute of walking to the price', () => {
    const items = [
      item('hdb', { cost: priced(120), distanceM: 480 }),
      item('mall', { cost: priced(300), distanceM: 0 }),
    ];
    expect(ids(best(items).main)).toEqual(['mall', 'hdb']);
  });

  it('breaks an equal total by most lots free', () => {
    const items = [item('few', { available: 60 }), item('many', { available: 90 })];
    expect(ids(best(items).main)).toEqual(['many', 'few']);
  });

  it.each([
    ['almost full', { status: 'almost-full' as Status, available: 3 }],
    ['running out', { status: 'limited' as Status, available: 14, total: 100, lotsBefore: 36 }],
  ])('puts a nearer carpark that is %s after one with space', (_, nearer) => {
    const items = [item('nearer', { distanceM: 100, ...nearer }), item('space')];
    expect(ids(best(items).main)).toEqual(['space', 'nearer']);
  });

  it('does not count 350 to 300 of 500 lots as running out', () => {
    expect(isRunningOut(item('big', { available: 300, total: 500, lotsBefore: 350 }))).toBe(false);
  });

  it.each([[null], [10], [14]])(
    'is not running out with 14 lots free and %s before, since the count did not fall',
    (lotsBefore) => {
      expect(isRunningOut(item('x', { available: 14, total: 100, lotsBefore }))).toBe(false);
    },
  );

  it('orders clear space, then price unknown by distance, then space in doubt by lots free', () => {
    const items = [
      item('doubt-2', { status: 'almost-full', available: 2 }),
      item('doubt-4', { status: 'almost-full', available: 4 }),
      item('unpriced-far', { cost: { kind: 'unlisted' }, distanceM: 300 }),
      item('unpriced-near', { cost: { kind: 'unlisted' }, distanceM: 50 }),
      item('clear'),
    ];
    expect(ids(best(items).main)).toEqual(['clear', 'unpriced-near', 'unpriced-far', 'doubt-4', 'doubt-2']);
  });

  it('puts a nearer carpark with no live count after known space and before space in doubt', () => {
    const items = [
      item('doubt', { status: 'almost-full', available: 4 }),
      item('site', { status: 'no-live-count', available: null, total: null, distanceM: 10 }),
      item('unpriced', { cost: { kind: 'unlisted' } }),
      item('clear', { distanceM: 900 }),
    ];
    expect(ids(best(items).main)).toEqual(['clear', 'unpriced', 'site', 'doubt']);
    // For a later visit nobody's count matters, so price and walk decide.
    expect(ids(best(items, null, false).main)[0]).toBe('site');
  });

  it('skips the space test for a scheduled start', () => {
    const items = [item('space'), item('nearer', { distanceM: 100, status: 'almost-full', available: 3 })];
    expect(ids(best(items, null, false).main)).toEqual(['nearer', 'space']);
  });

  it("ranks the destination's carpark in Best value, but never below third", () => {
    const items = [
      item('a', { distanceM: 100 }),
      item('b', { distanceM: 200 }),
      item('c', { distanceM: 300 }),
      item('own', { distanceM: 10, cost: priced(2000) }),
    ];
    expect(ids(best(items, 'own').main)).toEqual(['a', 'b', 'own', 'c']);
    expect(best(items, 'own').pinnedMoved).toBe(true);
    const cheap = items.map((x) => (x.id === 'own' ? { ...x, cost: priced(100) } : x));
    expect(ids(best(cheap, 'own').main)).toEqual(['own', 'a', 'b', 'c']);
    expect(best(cheap, 'own').pinnedMoved).toBe(false);
  });

  it('keeps a full destination carpark in the first three', () => {
    const own = item('own', { status: 'full', available: 0 });
    const ranked = best([item('a'), own], 'own');
    expect(ids(ranked.main)).toEqual(['a', 'own']);
    expect(ranked.unavailable).toEqual([]);
    expect(ranked.pinnedMoved).toBe(true);
    expect(isUsable(own)).toBe(false);
  });

  it('ranks carparks without a listed price after priced ones, by distance', () => {
    const items = [
      item('unlisted-near', { cost: { kind: 'unlisted' }, distanceM: 50 }),
      item('priced-far', { cost: priced(480), distanceM: 900 }),
      item('unlisted-far', { cost: { kind: 'unlisted' }, distanceM: 700 }),
    ];
    const ranked = rankCarparks(items, 'best-value', defaults);
    expect(ids(ranked.main)).toEqual(['priced-far', 'unlisted-near', 'unlisted-far']);
    expect(ranked.unavailable).toEqual([]);
  });

  it('removes carparks without a listed price when only free parking is wanted', () => {
    const items = [item('free', { cost: priced(0) }), item('unlisted', { cost: { kind: 'unlisted' } })];
    const ranked = rankCarparks(items, 'best-value', { ...defaults, freeOnly: true });
    expect(ids(ranked.main)).toEqual(['free']);
    expect(ranked.filteredOut).toBe(1);
  });

  it('moves full, unknown and not-allowed carparks to the unavailable group', () => {
    const items = [
      item('ok'),
      item('full', { status: 'full', available: 0 }),
      item('unknown', { status: 'unknown', available: null }),
      item('season', { cost: { kind: 'not-allowed', reason: 'Season parking only' } }),
    ];
    const result = rankCarparks(items, 'best-value', defaults);
    expect(ids(result.main)).toEqual(['ok']);
    expect(ids(result.unavailable).sort()).toEqual(['full', 'season', 'unknown']);
  });

  it('keeps full carparks in the main list when "Hide full" is off', () => {
    const items = [item('ok'), item('full', { status: 'full', available: 0 })];
    expect(ids(rankCarparks(items, 'most-space', { ...defaults, hideFull: false }).main)).toEqual([
      'ok',
      'full',
    ]);
  });

  it('applies free-only and night-parking filters', () => {
    const items = [
      item('free', { cost: priced(0) }),
      item('paid'),
      item('free-no-night', { cost: priced(0), nightParking: false }),
    ];
    expect(
      ids(rankCarparks(items, 'closest', { ...defaults, freeOnly: true, nightOnly: true }).main),
    ).toEqual(['free']);
  });

  it('counts carparks the filters removed, so an empty list can say why', () => {
    const items = [item('free', { cost: priced(0) }), item('paid'), item('paid-2')];
    const result = rankCarparks(items, 'closest', { ...defaults, freeOnly: true });
    expect(ids(result.main)).toEqual(['free']);
    expect(result.filteredOut).toBe(2);
    expect(rankCarparks(items, 'closest', defaults).filteredOut).toBe(0);
  });

  it('keeps carparks without a live count in the main list, but last for most space', () => {
    const items = [
      item('site', { status: 'no-live-count', available: null, total: null, distanceM: 10 }),
      item('old-count', { status: 'unknown' }),
      item('counted', { distanceM: 300 }),
    ];
    const closest = rankCarparks(items, 'closest', { ...defaults, hideFull: true });
    expect(ids(closest.main)).toEqual(['site', 'counted']);
    expect(ids(closest.unavailable)).toEqual(['old-count']);
    expect(ids(rankCarparks(items, 'most-space', defaults).main)).toEqual(['counted', 'site']);
  });

  it('sorts by distance for closest', () => {
    const items = [item('b', { distanceM: 800 }), item('a', { distanceM: 200 })];
    expect(ids(rankCarparks(items, 'closest', defaults).main)).toEqual(['a', 'b']);
  });

  it("puts the searched place's own carpark first in the other sorts, whatever its status and filters", () => {
    const items = [
      item('cheap', { cost: priced(60) }),
      item('mall', { cost: priced(400), status: 'full', distanceM: 20 }),
      item('mid', { cost: priced(120) }),
    ];
    const ranked = rankCarparks(items, 'closest', { ...defaults, freeOnly: true }, 'mall');
    expect(ids(ranked.main)).toEqual(['mall']);
    expect(ranked.filteredOut).toBe(2);
    expect(ranked.pinnedId).toBe('mall');
    expect(ids(rankCarparks(items, 'closest', defaults, 'mall').main)).toEqual(['mall', 'cheap', 'mid']);
    expect(rankCarparks(items, 'closest', defaults, 'gone').pinnedId).toBeNull();
  });
});
