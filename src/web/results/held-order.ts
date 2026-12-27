import type { Ranked } from '../../shared/domain/ranking';

/** The order the user is looking at. `key` is the search it belongs to: another search ignores it. */
export type HeldOrder = { key: string; ids: string[]; pinnedMoved: boolean };

/**
 * Shows fresh figures in the held order. A held carpark keeps its place even when it has become full or
 * unavailable; carparks that were not there before go after the held ones.
 */
export function applyHeldOrder<T extends { id: string }>(fresh: Ranked<T>, held: HeldOrder): Ranked<T> {
  const byId = new Map([...fresh.main, ...fresh.unavailable].map((row) => [row.id, row]));
  const heldIds = new Set(held.ids);
  const isNew = (row: T) => !heldIds.has(row.id);
  return {
    ...fresh,
    main: [...held.ids.flatMap((id) => byId.get(id) ?? []), ...fresh.main.filter(isNew)],
    unavailable: fresh.unavailable.filter(isNew),
    pinnedMoved: held.pinnedMoved,
  };
}
