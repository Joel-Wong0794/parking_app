import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_RADIUS, RADIUS_OPTIONS } from '../shared/search-options';
import { isInSingapore, roundCoord } from '../shared/domain/geo';
import { SORT_KEYS, type SortKey } from '../shared/domain/ranking';

/** The label of a destination set by searching a map area, rather than a searched place. */
export const MAP_AREA_LABEL = 'Map area';

export type Destination = {
  lat: number;
  lng: number;
  label: string;
  /** "location" = the device's own position. It is kept in memory only, never in the URL. */
  source: 'search' | 'location';
};

export type SearchState = {
  destination: Destination | null;
  hours: number;
  /** Scheduled start as Singapore-local "YYYY-MM-DDTHH:mm"; null means now. */
  start: string | null;
  radius: number;
  sort: SortKey;
  hideFull: boolean;
  freeOnly: boolean;
  nightOnly: boolean;
};

export const DEFAULT_HOURS = 1;
export const MAX_HOURS = 12;
const SORT_STORAGE_KEY = 'parkwise.sort';

const isSortKey = (value: unknown): value is SortKey => SORT_KEYS.includes(value as SortKey);

function readStoredSort(): SortKey {
  try {
    const stored = localStorage.getItem(SORT_STORAGE_KEY);
    return isSortKey(stored) ? stored : 'best-value';
  } catch {
    return 'best-value';
  }
}

function fromUrl(search: string): SearchState {
  const params = new URLSearchParams(search);
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  const hasDestination = params.has('lat') && params.has('lng') && isInSingapore({ lat, lng });
  const hours = Number(params.get('h'));
  const radius = Number(params.get('r'));
  const sort = params.get('sort');
  return {
    destination: hasDestination
      ? { lat, lng, label: params.get('to') || 'Selected place', source: 'search' }
      : null,
    hours: hours > 0 && hours <= MAX_HOURS ? hours : DEFAULT_HOURS,
    start: params.get('start'),
    radius: (RADIUS_OPTIONS as readonly number[]).includes(radius) ? radius : DEFAULT_RADIUS,
    sort: isSortKey(sort) ? sort : readStoredSort(),
    hideFull: params.get('full') !== 'show',
    freeOnly: params.get('free') === '1',
    nightOnly: params.get('night') === '1',
  };
}

function toUrl(state: SearchState): string {
  const params = new URLSearchParams();
  if (state.destination?.source === 'search') {
    params.set('to', state.destination.label);
    params.set('lat', String(roundCoord(state.destination.lat)));
    params.set('lng', String(roundCoord(state.destination.lng)));
  }
  if (state.hours !== DEFAULT_HOURS) params.set('h', String(state.hours));
  if (state.start) params.set('start', state.start);
  if (state.radius !== DEFAULT_RADIUS) params.set('r', String(state.radius));
  if (state.sort !== 'best-value') params.set('sort', state.sort);
  if (!state.hideFull) params.set('full', 'show');
  if (state.freeOnly) params.set('free', '1');
  if (state.nightOnly) params.set('night', '1');
  const query = params.toString();
  return query ? `?${query}` : window.location.pathname;
}

/**
 * Search state lives in the URL so results survive reloads, can be shared, and the back button returns
 * to the previous destination. Only the sort choice is also remembered in localStorage.
 */
export function useSearchState() {
  const [state, setState] = useState<SearchState>(() => fromUrl(window.location.search));
  const pushNextUrl = useRef(false);

  useEffect(() => {
    const onPopState = () => setState(fromUrl(window.location.search));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const url = toUrl(state);
    const current = window.location.search || window.location.pathname;
    const shouldPush = pushNextUrl.current;
    pushNextUrl.current = false;
    if (url === current) return;
    if (shouldPush) window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  }, [state]);

  const update = useCallback((changes: Partial<SearchState>) => {
    if ('destination' in changes) pushNextUrl.current = true;
    if (changes.sort) {
      try {
        localStorage.setItem(SORT_STORAGE_KEY, changes.sort);
      } catch {
        // Private mode or storage disabled: the sort still works for this visit.
      }
    }
    setState((previous) => ({ ...previous, ...changes }));
  }, []);

  return [state, update] as const;
}
