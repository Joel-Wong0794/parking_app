import { describe, expect, it } from 'vitest';
import { gridCluster } from './cluster';

describe('gridCluster', () => {
  it('groups points that share a cell and keeps distant points apart', () => {
    const clusters = gridCluster(
      [
        { x: 10, y: 10, item: 'a' },
        { x: 30, y: 50, item: 'b' },
        { x: 200, y: 200, item: 'c' },
      ],
      60,
    );
    expect(clusters).toHaveLength(2);
    expect(clusters.find((c) => c.items.length === 2)).toEqual({ x: 20, y: 30, items: ['a', 'b'] });
    expect(clusters.find((c) => c.items.length === 1)?.items).toEqual(['c']);
  });

  it('returns no clusters for no points', () => {
    expect(gridCluster([], 60)).toEqual([]);
  });
});
