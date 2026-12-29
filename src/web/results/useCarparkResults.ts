import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { CarparkResult, CarparksResponse } from '../../shared/api-schemas';
import { findDestinationCarpark } from '../../shared/domain/destination-carpark';
import { distanceMeters, roundCoord } from '../../shared/domain/geo';
import { estimateMallCost, isEntryBarred, type RateListing } from '../../shared/domain/mall-rates';
import { estimateCost, UNLISTED, type CostEstimate } from '../../shared/domain/pricing';
import { rankCarparks, type Rankable } from '../../shared/domain/ranking';
import { fromSgLocalInput } from '../../shared/domain/sg-time';
import { getStatus } from '../../shared/domain/status';
import { TARIFFS } from '../../shared/domain/tariffs';
import { estimateUraCost } from '../../shared/domain/ura-rates';
import { fetchCarparks } from '../api';
import { areaCenter, areaRadius, isInArea, type MapArea } from '../map/area';
import { MAP_AREA_LABEL, type SearchState } from '../useSearchState';
import { useCarparkTrends } from './useCarparkTrends';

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
  const ranked = useMemo(() => {
    if (!shown || !destination) return null;
    const now = new Date();
    const startAt = (start && fromSgLocalInput(start)) || now;
    const carparks = area
      ? shown.carparks
          .filter((carpark) => isInArea(carpark, area))
          .map((carpark) => ({ ...carpark, distanceM: Math.round(distanceMeters(destination, carpark)) }))
      : shown.carparks;
    const rows: ResultRow[] = carparks.map((carpark) => ({
      ...carpark,
      status: carpark.source === 'site' ? 'no-live-count' : getStatus(carpark.lots, now),
      available: carpark.lots?.available ?? null,
      cost:
        carpark.source === 'hdb'
          ? estimateCost(carpark, startAt, hours)
          : carpark.source === 'lta'
            ? otherCost(carpark, startAt, hours)
            : listedCost(carpark.rates, startAt, hours),
      // Malls, URA carparks and hospitals have no HDB night scheme, so they never match "Night parking".
      nightParking: carpark.source === 'hdb' && carpark.nightParking,
    }));
    // A searched place's own carpark leads the list. Not for "Current location" or a map area, which are
    // not places with a carpark of their own.
    const isPlace = destination.source === 'search' && destination.label !== MAP_AREA_LABEL;
    const pinned = isPlace
      ? findDestinationCarpark(rows, destination.label, (row) =>
          row.source === 'hdb' ? row.address : row.name,
        )
      : null;
    return rankCarparks(rows, sort, { hideFull, freeOnly, nightOnly }, pinned?.id ?? null);
  }, [shown, destination, area, hours, start, sort, hideFull, freeOnly, nightOnly]);

  // Trends load after the list, never delaying it. Carparks with no count have nothing to compare.
  const trendIds = useMemo(
    () =>
      ranked ? [...ranked.main, ...ranked.unavailable].filter((row) => row.lots).map((row) => row.id) : [],
    [ranked],
  );
  const trends = useCarparkTrends(trendIds);

  return {
    ranked,
    trends,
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
