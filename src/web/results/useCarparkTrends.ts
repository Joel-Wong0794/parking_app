import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MAX_TREND_IDS, TREND_SLOT_MS } from '../../shared/domain/lot-trend';
import { fetchTrends } from '../api';

/** Lots free at each 10-minute slot of the past 30 minutes, oldest first, by carpark id. */
export type LotHistory = Record<string, (number | null)[]>;

/**
 * Loads the past 30 minutes of counts for the listed carparks, once per 10-minute slot. Past counts
 * never change, so nothing refetches until the slot moves on (the results refresh every minute, which
 * re-renders this with the new slot). After a failure the list is ranked without them.
 */
export function useCarparkTrends(ids: readonly string[]): {
  lots: LotHistory | null;
  /** True once these carparks' trends have loaded or failed: nothing more to wait for. */
  settled: boolean;
} {
  const sorted = [...ids].sort().slice(0, MAX_TREND_IDS);
  const slot = Math.floor(Date.now() / TREND_SLOT_MS);
  const query = useQuery({
    queryKey: ['trends', sorted.join(','), slot],
    queryFn: ({ signal }) => fetchTrends(sorted, signal),
    enabled: sorted.length > 0,
    staleTime: TREND_SLOT_MS,
    retry: 1,
    // Keep the previous slot's arrows while the next slot loads, instead of blinking them away.
    placeholderData: keepPreviousData,
  });
  return {
    lots: query.data?.lots ?? null,
    settled: sorted.length === 0 || query.isError || (query.isSuccess && !query.isPlaceholderData),
  };
}
