import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CarparkResult, CarparksResponse } from '../../shared/api-schemas';
import { findDestinationCarpark } from '../../shared/domain/destination-carpark';
import { distanceMeters, roundCoord } from '../../shared/domain/geo';
import { estimateMallCost, isEntryBarred, type RateListing } from '../../shared/domain/mall-rates';
import { estimateCost, UNLISTED, type CostEstimate } from '../../shared/domain/pricing';
import { isUsable, rankCarparks, type Rankable } from '../../shared/domain/ranking';
import { fromSgLocalInput } from '../../shared/domain/sg-time';
import { getStatus } from '../../shared/domain/status';
import { TARIFFS } from '../../shared/domain/tariffs';
import { estimateUraCost } from '../../shared/domain/ura-rates';
import { fetchCarparks } from '../api';
import { areaCenter, areaRadius, isInArea, type MapArea } from '../map/area';
import { MAP_AREA_LABEL, type SearchState } from '../useSearchState';
import { useCarparkTrends } from './useCarparkTrends';
import { useHeldOrder } from './useHeldOrder';

export type ResultRow = CarparkResult & Rankable & { cost: CostEstimate };

const REFRESH_MS = 60_000;

type LastGood = { destinationKey: string; radius: number; area: MapArea | null; data: CarparksResponse };

/**
 * Fetches carparks around the destination and derives cost, status and order on the device.
 * Duration, start time, sort and filters never refetch: they only re-run the shared domain rules.
 *
 * With `area` set, it fetches the carparks inside that map rectangle instead. Distances are still
 * measured from the destination, so walking times keep their meaning.
 */
export function useCarparkResults(state: SearchState, area: MapArea | null) {
  const { destination, radius } = state;
  const destinationKey = destination ? `${roundCoord(destination.lat)},${roundCoord(destination.lng)}` : null;

  const query = useQuery({
    queryKey: ['carparks', destinationKey, radius, area],
    queryFn: ({ signal }) =>
      area
        ? fetchCarparks(areaCenter(area), areaRadius(area), signal)
        : fetchCarparks(destination!, radius, signal),
    enabled: destination !== null,
    refetchInterval: REFRESH_MS,
  });

  // Remember the last successful response so a failed or slow new query never blanks the screen.
  const [lastGood, setLastGood] = useState<LastGood | null>(null);
  useEffect(() => {
    if (query.data && destinationKey) setLastGood({ destinationKey, radius, area, data: query.data });
  }, [query.data, destinationKey, radius, area]);

  // While a new radius loads, keep showing the same destination's results. After a failure, keep
  // showing whatever last succeeded (labelled as possibly not matching).
  const canFallBack = lastGood !== null && (query.isError || lastGood.destinationKey === destinationKey);
  const shown = destination ? (query.data ?? (canFallBack ? lastGood.data : null)) : null;
  const showingOlderQuery =
    query.isError &&
    !query.data &&
    lastGood !== null &&
    (lastGood.destinationKey !== destinationKey || lastGood.radius !== radius || lastGood.area !== area);

  const { hours, start, sort, hideFull, freeOnly, nightOnly } = state;
  const found = useMemo(() => {
    if (!shown || !destination) return null;
    const now = new Date();
    const startAt = (start && fromSgLocalInput(start)) || now;
    const carparks = area
      ? shown.carparks
          .filter((carpark) => isInArea(carpark, area))
          .map((carpark) => ({ ...carpark, distanceM: Math.round(distanceMeters(destination, carpark)) }))
      : shown.carparks;
    return carparks.map((carpark) => ({
      ...carpark,
      // Every HDB carpark should have a count; any other carpark without one has no feed.
      status: carpark.source !== 'hdb' && !carpark.lots ? 'no-live-count' : getStatus(carpark.lots, now),
      available: carpark.lots?.available ?? null,
      total: carpark.lots?.total ?? null,
      cost:
        carpark.source === 'hdb'
          ? estimateCost(carpark, startAt, hours)
          : carpark.source === 'lta'
            ? otherCost(carpark, startAt, hours)
            : listedCost(carpark.rates, startAt, hours),
      // Malls, URA carparks and hospitals have no HDB night scheme, so they never match "Night parking".
      nightParking: carpark.source === 'hdb' && carpark.nightParking,
    }));
  }, [shown, destination, area, hours, start]);

  // Trends load after the list, never delaying it. They are asked for every carpark found, not for the
  // ranked list: the ranking needs the trends. Carparks with no count have nothing to compare.
  const trendIds = useMemo(() => (found ?? []).filter((row) => row.lots).map((row) => row.id), [found]);
  const { lots: trends, settled: trendsSettled } = useCarparkTrends(trendIds);

  // Lots free now say little about a later visit.
  const checkSpace = start === null;
  const fresh = useMemo(() => {
    if (!found || !destination) return null;
    const rows: ResultRow[] = found.map((row) => ({ ...row, lotsBefore: trends?.[row.id]?.[0] ?? null }));
    // A searched place's own carpark always gets a place near the top. Not for "Current location" or a map
    // area, which are not places with a carpark of their own.
    const isPlace = destination.source === 'search' && destination.label !== MAP_AREA_LABEL;
    const pinned = isPlace
      ? findDestinationCarpark(rows, destination.label, (row) =>
          row.source === 'hdb' ? row.address : row.name,
        )
      : null;
    return rankCarparks(rows, sort, { hideFull, freeOnly, nightOnly }, pinned?.id ?? null, checkSpace);
  }, [found, trends, destination, sort, hideFull, freeOnly, nightOnly, checkSpace]);

  const orderKey = JSON.stringify([
    destinationKey,
    area,
    radius,
    hours,
    start,
    sort,
    hideFull,
    freeOnly,
    nightOnly,
  ]);
  const { ranked, held, changed, hold, release } = useHeldOrder(fresh, {
    key: orderKey,
    // With nothing to pick there is nothing to hold: the first carpark with space ranks as usual.
    ready: query.data !== undefined && (fresh?.main.some(isUsable) ?? false),
    trendsSettled,
    isPick: isUsable,
  });

  const { refetch } = query;
  const refresh = useCallback(async () => {
    await refetch();
    release();
  }, [refetch, release]);

  return {
    ranked,
    trends,
    /** False for a scheduled start: lots free now were not used to rank. */
    checkSpace,
    /** Identifies the search this order belongs to. */
    orderKey,
    /** True once the order is held still: see useHeldOrder. */
    held,
    /** A fresh ranking would start with another carpark. */
    picksChanged: changed,
    holdOrder: hold,
    updatePicks: release,
    availability: shown?.availability ?? null,
    isLoading: destination !== null && shown === null && query.isFetching,
    /** True while a new radius loads over the previous results. */
    isRefreshing: query.isFetching && shown !== null && !query.data,
    error: query.error,
    showingOlderQuery,
    dataUpdatedAt: query.dataUpdatedAt,
    /** Loads new figures, then ranks again. */
    refresh,
  };
}

/** URA carparks are priced from URA's own rates; others (and URA carparks URA has none for) from OneMotoring. */
function otherCost(
  carpark: Extract<CarparkResult, { source: 'lta' }>,
  start: Date,
  hours: number,
): CostEstimate {
  const cents = carpark.uraRates && estimateUraCost(carpark.uraRates, start, hours, TARIFFS.publicHolidays);
  if (typeof cents === 'number') return { kind: 'priced', cents, basis: 'ura', caveats: [] };
  return carpark.rates ? listedCost(carpark.rates, start, hours) : UNLISTED;
}

/** Prices a visit from a listing's text: LTA OneMotoring's, or the operator's own page. */
function listedCost(rates: RateListing, start: Date, hours: number): CostEstimate {
  const listed = estimateMallCost(rates, start, hours, TARIFFS.publicHolidays);
  if (listed === null) {
    return isEntryBarred(rates, start, TARIFFS.publicHolidays)
      ? { kind: 'not-allowed', reason: 'No public entry at this time' }
      : UNLISTED;
  }
  // Rates such as IMM's ("first hour free, first entry only") are priced as the day's first entry.
  const firstEntry = Object.values(rates).some((text) => /\b(?:1st|first) entry\b/i.test(text));
  return {
    kind: 'priced',
    cents: listed,
    basis: 'listed',
    caveats: firstEntry ? ['Assumes this is your first entry today.'] : [],
  };
}
