import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../../shared/domain/ranking';
import { applyHeldOrder, type HeldOrder } from './held-order';

/** How long the order waits for trends before it is held without them. */
export const HOLD_AFTER_MS = 3000;

type Options<T> = {
  /** Everything the user chose that decides the order. A new key ranks again. */
  key: string;
  /** False while the results on screen belong to an earlier search, or hold nothing to pick. */
  ready: boolean;
  trendsSettled: boolean;
  /** Whether a carpark is worth offering as the new first one. */
  isPick: (row: T) => boolean;
};

/**
 * Keeps the order still once the user can act on it, so a pick never changes under their thumb. The order
 * is held when trends arrive, after HOLD_AFTER_MS, or on the first interaction (`hold`). Figures on the
 * cards stay fresh. `changed` says a fresh ranking would start with another carpark; `release` applies it.
 */
export function useHeldOrder<T extends { id: string }>(
  fresh: Ranked<T> | null,
  { key, ready, trendsSettled, isPick }: Options<T>,
) {
  const [order, setOrder] = useState<HeldOrder | null>(null);
  const held = order?.key === key ? order : null;
  const canHold = ready && fresh !== null && held === null;

  const latest = useRef({ fresh, key, canHold });
  latest.current = { fresh, key, canHold };
  const hold = useCallback(() => {
    const now = latest.current;
    if (!now.canHold || !now.fresh) return;
    setOrder({ key: now.key, ids: now.fresh.main.map((row) => row.id), pinnedMoved: now.fresh.pinnedMoved });
  }, []);
  const release = useCallback(() => setOrder(null), []);

  useEffect(() => {
    if (!canHold) return;
    if (trendsSettled) {
      hold();
      return;
    }
    const timer = setTimeout(hold, HOLD_AFTER_MS);
    return () => clearTimeout(timer);
  }, [canHold, trendsSettled, key, hold]);

  const ranked = useMemo(() => (fresh && held ? applyHeldOrder(fresh, held) : fresh), [fresh, held]);
  const first = fresh?.main[0];
  const changed = held !== null && first !== undefined && isPick(first) && ranked?.main[0]?.id !== first.id;
  return { ranked, held: held !== null, changed, hold, release };
}
