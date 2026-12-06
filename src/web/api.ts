import type {
  CarparksResponse,
  GeocodeResponse,
  ReverseResponse,
  TrendsResponse,
} from '../shared/api-schemas';
import { roundCoord, type LatLng } from '../shared/domain/geo';

/** An API failure with a message that is safe to show to the user. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : 'Something went wrong. Try again.';
    throw new ApiError(message, response.status);
  }
  return body as T;
}

/** Positions are rounded to 4 decimals (about 11 m) before they leave the device. */
const coords = ({ lat, lng }: LatLng) => ({ lat: String(roundCoord(lat)), lng: String(roundCoord(lng)) });

export function fetchCarparks(point: LatLng, radius: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ ...coords(point), radius: String(radius) });
  return getJson<CarparksResponse>(`/api/carparks?${params}`, signal);
}

/** Lots free over the past hour for these HDB carparks. Carpark numbers only: no position is sent. */
export function fetchTrends(ids: readonly string[], signal?: AbortSignal) {
  return getJson<TrendsResponse>(`/api/trends?${new URLSearchParams({ ids: ids.join(',') })}`, signal);
}

export function fetchPlaces(query: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ q: query.trim().toLowerCase() });
  return getJson<GeocodeResponse>(`/api/geocode?${params}`, signal);
}

export function fetchAddressLabel(point: LatLng) {
  return getJson<ReverseResponse>(`/api/reverse?${new URLSearchParams(coords(point))}`);
}
