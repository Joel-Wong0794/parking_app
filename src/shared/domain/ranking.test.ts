import { describe, expect, it } from 'vitest';
import type { CostEstimate } from './pricing.js';
import { rankCarparks, type Rankable } from './ranking.js';
import type { Status } from './status.js';

const priced = (cents: number): CostEstimate => ({ kind: 'priced', cents, basis: 'standard', caveats: [] });

function item(id: string, overrides: Partial<Rankable> = {}): Rankable & { id: string } {
  return {
    id,
    distanceM: 500,
    status: 'plenty' as Status,
    available: 50,
    cost: priced(240),
    nightParking: true,
    ...overrides,
  };
}

const ids = (list: { id: string }[]) => list.map((x) => x.id);
const defaults = { hideFull: true, freeOnly: false, nightOnly: false };

describe('rankCarparks', () => {
  it('sorts best value by cost, then distance, then lots free', () => {
    const items = [
      item('far-cheap', { cost: priced(120), distanceM: 900 }),
      item('near-pricey', { cost: priced(240), distanceM: 100 }),
      item('near-cheap-few', { cost: priced(120), distanceM: 300, available: 10 }),
      item('near-cheap-many', { cost: priced(120), distanceM: 300, available: 90 }),
    ];
    expect(ids(rankCarparks(items, 'best-value', defaults).main)).toEqual([
      'near-cheap-many',
      'near-cheap-few',
      'far-cheap',
      'near-pricey',
    ]);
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
      item('site', { status: 'no-live-count', available: null, distanceM: 10 }),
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

  it("puts the searched place's own carpark first, whatever its status and filters, then sorts the rest", () => {
    const items = [
      item('cheap', { cost: priced(60) }),
      item('mall', { cost: priced(400), status: 'full', distanceM: 20 }),
      item('mid', { cost: priced(120) }),
    ];
    const ranked = rankCarparks(items, 'best-value', { ...defaults, freeOnly: true }, 'mall');
    expect(ids(ranked.main)).toEqual(['mall']);
    expect(ranked.filteredOut).toBe(2);
    expect(ranked.pinnedId).toBe('mall');
    expect(ids(rankCarparks(items, 'best-value', defaults, 'mall').main)).toEqual(['mall', 'cheap', 'mid']);
    expect(rankCarparks(items, 'best-value', defaults, 'gone').pinnedId).toBeNull();
  });
});
