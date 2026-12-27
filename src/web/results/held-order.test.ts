import { describe, expect, it } from 'vitest';
import type { Ranked } from '../../shared/domain/ranking';
import { applyHeldOrder } from './held-order';

type Item = { id: string; lots: number };
const item = (id: string, lots = 1): Item => ({ id, lots });
const fresh = (main: Item[], overrides: Partial<Ranked<Item>> = {}): Ranked<Item> => ({
  main,
  unavailable: [],
  filteredOut: 0,
  pinnedId: null,
  pinnedMoved: false,
  ...overrides,
});
const held = (ids: string[], pinnedMoved = false) => ({ key: 'k', ids, pinnedMoved });
const ids = (items: Item[]) => items.map((x) => x.id);

describe('applyHeldOrder', () => {
  it('keeps the held order but shows the fresh figures', () => {
    const result = applyHeldOrder(fresh([item('b', 9), item('a', 8), item('c', 7)]), held(['a', 'b', 'c']));
    expect(result.main).toEqual([item('a', 8), item('b', 9), item('c', 7)]);
  });

  it('keeps a carpark in place when it becomes unavailable', () => {
    const result = applyHeldOrder(
      fresh([item('b')], { unavailable: [item('a', 0), item('z')] }),
      held(['a', 'b']),
    );
    expect(ids(result.main)).toEqual(['a', 'b']);
    expect(ids(result.unavailable)).toEqual(['z']);
  });

  it('drops a carpark that is gone and adds new ones after the held ones, in fresh order', () => {
    const result = applyHeldOrder(fresh([item('new-1'), item('b'), item('new-2')]), held(['a', 'b']));
    expect(ids(result.main)).toEqual(['b', 'new-1', 'new-2']);
  });

  it('takes pinnedMoved from the held order, and the rest from the fresh one', () => {
    const result = applyHeldOrder(fresh([item('a')], { filteredOut: 4, pinnedId: 'a' }), held(['a'], true));
    expect(result).toMatchObject({ filteredOut: 4, pinnedId: 'a', pinnedMoved: true });
  });
});
