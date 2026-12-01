import { describe, expect, it, vi } from 'vitest';
import {
  carparksResponseSchema,
  errorResponseSchema,
  geocodeResponseSchema,
  reverseResponseSchema,
} from '../shared/api-schemas.js';
import { createApp, type Providers } from './app.js';
import { loadCarparks } from './carpark-data.js';
import { loadEnv } from './env.js';
import { createFixtureProviders } from './providers/fixtures.js';
import { createOneMap } from './providers/onemap.js';
import { createMemoryStore } from './store.js';

const carparks = loadCarparks();
const AMK_HUB = 'lat=1.3693&lng=103.8484';

function appWith(providers: Partial<Providers> = {}) {
  return createApp({
    store: createMemoryStore(),
    carparks,
    providers: { ...createFixtureProviders(), ...providers },
  });
}

describe('GET /api/carparks', () => {
  it('returns carparks within the radius, nearest first, matching the API contract', async () => {
    const response = await appWith().request(`/api/carparks?${AMK_HUB}&radius=1000`);
    expect(response.status).toBe(200);
    const body = carparksResponseSchema.parse(await response.json());
    expect(body.carparks.length).toBeGreaterThan(5);
    expect(body.carparks.every((c) => c.distanceM <= 1000)).toBe(true);
    const distances = body.carparks.map((c) => c.distanceM);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(body.carparks.some((c) => c.lots !== null)).toBe(true);
    expect(body.availability.stale).toBe(false);
  });

  it.each([
    ['missing coordinates', ''],
    ['outside Singapore', 'lat=51.5&lng=-0.12'],
    ['radius too large', `${AMK_HUB}&radius=50000`],
  ])('rejects %s with 400', async (_case, query) => {
    const response = await appWith().request(`/api/carparks?${query}`);
    expect(response.status).toBe(400);
    errorResponseSchema.parse(await response.json());
  });

  it('returns 503 when availability has never loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const app = appWith({ fetchLots: async () => Promise.reject(new Error('down')) });
    const response = await app.request(`/api/carparks?${AMK_HUB}`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Can't load availability. Try again." });
  });
});

describe('GET /api/geocode', () => {
  it('finds fixture places', async () => {
    const response = await appWith().request('/api/geocode?q=ang%20mo');
    const body = geocodeResponseSchema.parse(await response.json());
    expect(body.results[0]?.label).toBe('Ang Mo Kio Hub');
    expect(response.headers.get('Cache-Control')).toContain('s-maxage');
  });

  it('explains when OneMap is not configured', async () => {
    const oneMap = createOneMap(loadEnv({}), createMemoryStore());
    const response = await appWith({ search: oneMap.search }).request('/api/geocode?q=bishan');
    expect(response.status).toBe(503);
  });

  it('never returns the OneMap token to the browser', async () => {
    const secret = 'secret-onemap-token-123';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ results: [] }), { status: 200 }));
    const oneMap = createOneMap(loadEnv({ ONEMAP_ACCESS_TOKEN: secret }), createMemoryStore());
    const app = appWith({ search: oneMap.search, reverse: oneMap.reverse });
    const responses = await Promise.all([
      app.request('/api/geocode?q=bishan'),
      app.request('/api/reverse?lat=1.35&lng=103.85'),
    ]);
    for (const response of responses) {
      expect(await response.text()).not.toContain(secret);
      expect([...response.headers.values()].join(' ')).not.toContain(secret);
    }
    // The token was used server-side, in the Authorization header to OneMap.
    expect(fetchSpy.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: secret });
    fetchSpy.mockRestore();
  });
});

describe('GET /api/reverse', () => {
  it('returns a label near a fixture place and null elsewhere', async () => {
    const app = appWith();
    const near = reverseResponseSchema.parse(await (await app.request(`/api/reverse?${AMK_HUB}`)).json());
    const far = reverseResponseSchema.parse(
      await (await app.request('/api/reverse?lat=1.44&lng=103.79')).json(),
    );
    expect(near.label).toBe('Ang Mo Kio Hub');
    expect(far.label).toBeNull();
  });
});
