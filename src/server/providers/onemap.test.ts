import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../env.js';
import { createMemoryStore } from '../store.js';
import { NotConfiguredError, ProviderError } from './errors.js';
import { createOneMap, titleCase } from './onemap.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const hourFromNow = () => Math.floor(Date.now() / 1000) + 3600;
const account = loadEnv({ ONEMAP_EMAIL: 'me@example.com', ONEMAP_PASSWORD: 'pw-secret' });

const searchHit = (overrides: Record<string, string> = {}) => ({
  SEARCHVAL: 'ANG MO KIO HUB',
  ADDRESS: '53 ANG MO KIO AVENUE 3 ANG MO KIO HUB SINGAPORE 569933',
  POSTAL: '569933',
  LATITUDE: '1.3693',
  LONGITUDE: '103.8484',
  ...overrides,
});

function mockFetch(...responses: Response[]) {
  const spy = vi.spyOn(globalThis, 'fetch');
  for (const response of responses) spy.mockResolvedValueOnce(response);
  return spy;
}

afterEach(() => vi.restoreAllMocks());

describe('titleCase', () => {
  it('capitalises each word', () => {
    expect(titleCase('ANG MO KIO AVENUE 3')).toBe('Ang Mo Kio Avenue 3');
  });

  it("does not capitalise the letter after an apostrophe (St. Andrew's)", () => {
    expect(titleCase("ST. ANDREW'S JUNIOR COLLEGE")).toBe("St. Andrew's Junior College");
  });
});

describe('OneMap search', () => {
  it('reports "not configured" without calling OneMap when no credentials are set', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const oneMap = createOneMap(loadEnv({}), createMemoryStore());
    await expect(oneMap.search('bishan')).rejects.toBeInstanceOf(NotConfiguredError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('maps results, drops "NIL" postcodes and anything outside Singapore, and returns at most 5', async () => {
    const results = [
      searchHit({ POSTAL: 'NIL' }),
      searchHit({ LATITUDE: '0', LONGITUDE: '0' }), // OneMap returns 0,0 for some records
      ...Array.from({ length: 6 }, (_, i) => searchHit({ SEARCHVAL: `PLACE ${i}` })),
    ];
    mockFetch(json({ results }));
    const oneMap = createOneMap(loadEnv({ ONEMAP_ACCESS_TOKEN: 't' }), createMemoryStore());

    const places = await oneMap.search('amk');

    expect(places).toHaveLength(5);
    expect(places[0]).toEqual({
      label: 'Ang Mo Kio Hub',
      address: '53 Ang Mo Kio Avenue 3 Ang Mo Kio Hub Singapore 569933',
      postal: null,
      lat: 1.3693,
      lng: 103.8484,
    });
    expect(places.every((p) => p.lat > 1)).toBe(true);
  });

  it('rejects unexpected response shapes and HTTP errors', async () => {
    mockFetch(json({ unexpected: true }), json({}, 500));
    const oneMap = createOneMap(loadEnv({ ONEMAP_ACCESS_TOKEN: 't' }), createMemoryStore());

    await expect(oneMap.search('amk')).rejects.toThrow(); // ZodError, mapped to 502 by the route
    await expect(oneMap.search('amk')).rejects.toBeInstanceOf(ProviderError);
  });

  it('logs in once with an account and reuses the cached token across calls', async () => {
    const fetchSpy = mockFetch(
      json({ access_token: 'tok-1', expiry_timestamp: String(hourFromNow()) }),
      json({ results: [] }),
      json({ results: [] }),
    );
    const oneMap = createOneMap(account, createMemoryStore());

    await oneMap.search('a');
    await oneMap.search('b');

    const urls = fetchSpy.mock.calls.map(([url]) => String(url));
    expect(urls.filter((url) => url.includes('getToken'))).toHaveLength(1);
    expect(fetchSpy.mock.calls[2]?.[1]?.headers).toEqual({ Authorization: 'tok-1' });
  });

  it('renews the token once when OneMap answers 401, then retries the request', async () => {
    const store = createMemoryStore();
    await store.set('onemap:token', { token: 'revoked', expiresAt: Date.now() + 3_600_000 });
    const fetchSpy = mockFetch(
      json({}, 401),
      json({ access_token: 'fresh', expiry_timestamp: hourFromNow() }),
      json({ results: [searchHit()] }),
    );
    const oneMap = createOneMap(account, store);

    expect(await oneMap.search('amk')).toHaveLength(1);
    expect(fetchSpy.mock.calls[2]?.[1]?.headers).toEqual({ Authorization: 'fresh' });
    expect(await store.get('onemap:token')).toMatchObject({ token: 'fresh' });
  });

  it('does not retry a rejected fixed access token', async () => {
    const fetchSpy = mockFetch(json({}, 401));
    const oneMap = createOneMap(loadEnv({ ONEMAP_ACCESS_TOKEN: 'bad' }), createMemoryStore());
    await expect(oneMap.search('amk')).rejects.toThrow('OneMap rejected the access token');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('never puts the account password in a request URL', async () => {
    const fetchSpy = mockFetch(
      json({ access_token: 'tok', expiry_timestamp: hourFromNow() }),
      json({ results: [] }),
    );
    await createOneMap(account, createMemoryStore()).search('amk');
    for (const [url] of fetchSpy.mock.calls) expect(String(url)).not.toContain('pw-secret');
  });
});

describe('OneMap reverse geocode', () => {
  const oneMap = () => createOneMap(loadEnv({ ONEMAP_ACCESS_TOKEN: 't' }), createMemoryStore());

  it.each([
    [
      'prefers the building name',
      { BUILDINGNAME: 'ANG MO KIO HUB', BLOCK: '53', ROAD: 'AMK AVE 3' },
      'Ang Mo Kio Hub',
    ],
    [
      'falls back to block and road',
      { BUILDINGNAME: 'NIL', BLOCK: '53', ROAD: 'ANG MO KIO AVE 3' },
      '53 Ang Mo Kio Ave 3',
    ],
    ['returns null when nothing useful is known', { BUILDINGNAME: 'NIL', BLOCK: 'NIL', ROAD: 'NIL' }, null],
  ])('%s', async (_case, info, expected) => {
    mockFetch(json({ GeocodeInfo: [info] }));
    expect(await oneMap().reverse({ lat: 1.3693, lng: 103.8484 })).toBe(expected);
  });

  it('returns null when OneMap finds nothing nearby', async () => {
    mockFetch(json({ GeocodeInfo: [] }));
    expect(await oneMap().reverse({ lat: 1.3693, lng: 103.8484 })).toBeNull();
  });
});
