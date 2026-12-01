export type ClusterPoint<T> = { x: number; y: number; item: T };
export type Cluster<T> = { x: number; y: number; items: T[] };

/**
 * Simple grid clustering in screen pixels: points in the same cell become one cluster placed at
 * their average position. Good enough for the ~150 pins a 2 km search can return.
 */
export function gridCluster<T>(points: ClusterPoint<T>[], cellSize: number): Cluster<T>[] {
  const cells = new Map<string, ClusterPoint<T>[]>();
  for (const point of points) {
    const key = `${Math.floor(point.x / cellSize)}:${Math.floor(point.y / cellSize)}`;
    const cell = cells.get(key);
    if (cell) cell.push(point);
    else cells.set(key, [point]);
  }
  return [...cells.values()].map((members) => ({
    x: members.reduce((sum, p) => sum + p.x, 0) / members.length,
    y: members.reduce((sum, p) => sum + p.y, 0) / members.length,
    items: members.map((p) => p.item),
  }));
}
