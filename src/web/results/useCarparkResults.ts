import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { CarparkResult, CarparksResponse } from '../../shared/api-schemas';
import { roundCoord } from '../../shared/domain/geo';
import { estimateCost, type CostEstimate } from '../../shared/domain/pricing';
import { rankCarparks, type Rankable } from '../../shared/domain/ranking';
import { fromSgLocalInput } from '../../shared/domain/sg-time';
import { getStatus } from '../../shared/domain/status';
import { fetchCarparks } from '../api';
import type { SearchState } from '../useSearchState';

export type ResultRow = CarparkResult & Rankable & { cost: CostEstimate };

const REFRESH_MS = 60_000;

type LastGood = { destinationKey: string; radius: number; data: CarparksResponse };

/**
 * Fetches carparks around the destination and derives cost, status and order on the device.
 * Duration, start time, sort and filters never refetch: they only re-run the shared domain rules.
 */
export function useCarparkResults(state: SearchState) {
  const { destination, radius } = state;
  const destinationKey = destination ? `${roundCoord(destination.lat)},${roundCoord(destination.lng)}` : null;

  const query = useQuery({
    queryKey: ['carparks', destinationKey, radius],
    queryFn: ({ signal }) => fetchCarparks(destination!, radius, signal),
    enabled: destination !== null,
    refetchInterval: REFRESH_MS,
  });

  // Remember the last successful response so a failed or slow new query never blanks the screen.
  const [lastGood, setLastGood] = useState<LastGood | null>(null);
  useEffect(() => {
    if (query.data && destinationKey) setLastGood({ destinationKey, radius, data: query.data });
  }, [query.data, destinationKey, radius]);

  // While a new radius loads, keep showing the same destination's results. After a failure, keep
  // showing whatever last succeeded (labelled as possibly not matching).
  const canFallBack = lastGood !== null && (query.isError || lastGood.destinationKey === destinationKey);
  const shown = destination ? (query.data ?? (canFallBack ? lastGood.data : null)) : null;
  const showingOlderQuery =
    query.isError &&
    !query.data &&
    lastGood !== null &&
    (lastGood.destinationKey !== destinationKey || lastGood.radius !== radius);

  const { hours, start, sort, hideFull, freeOnly, nightOnly } = state;
  const ranked = useMemo(() => {
    if (!shown) return null;
    const startAt = (start && fromSgLocalInput(start)) || new Date();
    const rows: ResultRow[] = shown.carparks.map((carpark) => ({
      ...carpark,
      status: getStatus(carpark.lots),
      available: carpark.lots?.available ?? null,
      cost: estimateCost(carpark, startAt, hours),
    }));
    return rankCarparks(rows, sort, { hideFull, freeOnly, nightOnly });
  }, [shown, hours, start, sort, hideFull, freeOnly, nightOnly]);

  return {
    ranked,
    availability: shown?.availability ?? null,
    isLoading: destination !== null && shown === null && query.isFetching,
    /** True while a new radius loads over the previous results. */
    isRefreshing: query.isFetching && shown !== null && !query.data,
    error: query.error,
    showingOlderQuery,
    dataUpdatedAt: query.dataUpdatedAt,
    refetch: query.refetch,
  };
}
