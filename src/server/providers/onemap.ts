import { z } from 'zod';
import type { Place } from '../../shared/api-schemas.js';
import { isInSingapore, type LatLng } from '../../shared/domain/geo.js';
import type { Env } from '../env.js';
import type { Store } from '../store.js';
import { NotConfiguredError, ProviderError } from './errors.js';

const BASE_URL = 'https://www.onemap.gov.sg';
const TOKEN_KEY = 'onemap:token';
const RENEW_BEFORE_MS = 10 * 60_000;
const MAX_RESULTS = 5;

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expiry_timestamp: z.coerce.number(),
});

const searchResponseSchema = z.object({
  results: z.array(
    z.object({
      SEARCHVAL: z.string(),
      ADDRESS: z.string(),
      POSTAL: z.string(),
      LATITUDE: z.coerce.number(),
      LONGITUDE: z.coerce.number(),
    }),
  ),
});

const reverseResponseSchema = z.object({
  GeocodeInfo: z.array(
    z.object({
      BUILDINGNAME: z.string().optional(),
      BLOCK: z.string().optional(),
      ROAD: z.string().optional(),
    }),
  ),
});

type CachedToken = { token: string; expiresAt: number };

const present = (value: string | undefined) => (value && value !== 'NIL' ? value : undefined);

export function titleCase(text: string): string {
  // A letter starts a word unless it follows another letter, a digit or an apostrophe ("St. Andrew's").
  return text.toLowerCase().replace(/(?<![\p{L}\p{N}'’])\p{L}/gu, (letter) => letter.toUpperCase());
}

/**
 * OneMap search and reverse geocoding. The token never leaves the server: in account mode it is cached
 * in the shared store, renewed 10 minutes before expiry and once more on HTTP 401.
 */
export function createOneMap(env: Env, store: Store) {
  async function getToken(forceRenew = false): Promise<string> {
    if (env.ONEMAP_ACCESS_TOKEN) return env.ONEMAP_ACCESS_TOKEN;
    if (!env.ONEMAP_EMAIL || !env.ONEMAP_PASSWORD) throw new NotConfiguredError('OneMap is not configured');

    if (!forceRenew) {
      const cached = await store.get<CachedToken>(TOKEN_KEY);
      if (cached && cached.expiresAt - Date.now() > RENEW_BEFORE_MS) return cached.token;
    }

    const response = await fetch(`${BASE_URL}/api/auth/post/getToken`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: env.ONEMAP_EMAIL, password: env.ONEMAP_PASSWORD }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new ProviderError(`OneMap token request responded ${response.status}`);
    const body = tokenResponseSchema.parse(await response.json());
    const expiresAt = body.expiry_timestamp * 1000;
    const ttlSeconds = Math.max(60, Math.floor((expiresAt - Date.now() - RENEW_BEFORE_MS) / 1000));
    await store.set(TOKEN_KEY, { token: body.access_token, expiresAt } satisfies CachedToken, ttlSeconds);
    return body.access_token;
  }

  async function authorisedGet(path: string): Promise<unknown> {
    const request = async (token: string) =>
      fetch(`${BASE_URL}${path}`, { headers: { Authorization: token }, signal: AbortSignal.timeout(8000) });

    let response = await request(await getToken());
    if (response.status === 401 && !env.ONEMAP_ACCESS_TOKEN) response = await request(await getToken(true));
    if (response.status === 401) throw new ProviderError('OneMap rejected the access token');
    if (!response.ok)
      throw new ProviderError(`OneMap responded ${response.status} for ${path.split('?')[0]}`);
    return response.json();
  }

  return {
    async search(query: string): Promise<Place[]> {
      const params = new URLSearchParams({
        searchVal: query,
        returnGeom: 'Y',
        getAddrDetails: 'Y',
        pageNum: '1',
      });
      const body = searchResponseSchema.parse(await authorisedGet(`/api/common/elastic/search?${params}`));
      return body.results
        .map((result) => ({
          label: titleCase(result.SEARCHVAL),
          address: titleCase(result.ADDRESS),
          postal: present(result.POSTAL) ?? null,
          lat: result.LATITUDE,
          lng: result.LONGITUDE,
        }))
        .filter(isInSingapore)
        .slice(0, MAX_RESULTS);
    },

    async reverse({ lat, lng }: LatLng): Promise<string | null> {
      const params = new URLSearchParams({ location: `${lat},${lng}`, buffer: '40', addressType: 'All' });
      const body = reverseResponseSchema.parse(await authorisedGet(`/api/public/revgeocode?${params}`));
      const first = body.GeocodeInfo[0];
      if (!first) return null;
      const building = present(first.BUILDINGNAME);
      const street = [present(first.BLOCK), present(first.ROAD)].filter(Boolean).join(' ');
      return building ? titleCase(building) : street ? titleCase(street) : null;
    },
  };
}
