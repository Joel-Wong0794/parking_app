import { describe, expect, it, vi } from 'vitest';
import {
  carparksResponseSchema,
  errorResponseSchema,
  geocodeResponseSchema,
  reverseResponseSchema,
  trendsResponseSchema,
} from '../shared/api-schemas.js';
import { createApp, type Providers } from './app.js';
import { loadCarparks, loadSiteCarparks } from './carpark-data.js';
import { loadEnv } from './env.js';
import { createFixtureProviders } from './providers/fixtures.js';
import { ProviderError } from './providers/errors.js';
import { createOneMap } from './providers/onemap.js';
import { createMemoryStore } from './store.js';
import type { OtherCarpark } from '../shared/domain/carpark.js';

const carparks = loadCarparks();
const AMK_HUB = 'lat=1.3693&lng=103.8484';

function appWith(providers: Partial<Providers> = {}) {
  return createApp({
    store: createMemoryStore(),
    carparks,
    providers: { ...createFixtureProviders(), ...providers },
  });
}

describe('GET /api/trends', () => {
  const NOW = Date.parse('2026-12-06T06:47:00Z');
  const trendsApp = (fetchLotsAt: Providers['fetchLotsAt'], store = createMemoryStore()) =>
    createApp({ store, carparks, providers: { ...createFixtureProviders(), fetchLotsAt }, now: () => NOW });
  const counts = (available: number) => ({
    ACB: { available, total: 100, updatedAt: '2026-12-06T14:00:00' },
  });

  it('returns lots free at each 10-minute slot of the past 30 minutes, oldest first', async () => {
    const fetchLotsAt = vi.fn(async (at: Date) => counts((at.getTime() - NOW) / 60_000 + 100));
    const response = await trendsApp(fetchLotsAt).request('/api/trends?ids=ACB,NOPE');
    expect(response.status).toBe(200);
    const body = trendsResponseSchema.parse(await response.json());
    expect(body.slots[0]).toBe('2026-12-06T06:10:00.000Z');
    expect(body.slots.at(-1)).toBe('2026-12-06T06:40:00.000Z');
    expect(body.lots).toEqual({ ACB: [63, 73, 83, 93] });
  });

  it('fetches each slot once and shares it through the store', async () => {
    const store = createMemoryStore();
    const fetchLotsAt = vi.fn(async () => counts(10));
    await trendsApp(fetchLotsAt, store).request('/api/trends?ids=ACB');
    await trendsApp(fetchLotsAt, store).request('/api/trends?ids=ACB');
    expect(fetchLotsAt).toHaveBeenCalledTimes(4);
  });

  it('leaves a slot that failed empty, and fails only when every slot did', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const oneDown = vi.fn(async (at: Date) => {
      if (at.getTime() === Date.parse('2026-12-06T06:10:00Z')) throw new Error('down');
      return counts(10);
    });
    const body = trendsResponseSchema.parse(
      await (await trendsApp(oneDown).request('/api/trends?ids=ACB')).json(),
    );
    expect(body.lots.ACB).toEqual([null, 10, 10, 10]);

    const allDown = await trendsApp(async () => Promise.reject(new Error('down'))).request(
      '/api/trends?ids=ACB',
    );
    expect(allDown.status).toBe(502);
  });

  describe('malls and URA carparks (recorded by the server)', () => {
    const mall = (available: number): OtherCarpark[] => [
      {
        id: 'LTA-1',
        name: 'Test Mall',
        area: 'Somewhere',
        agency: 'LTA',
        lat: 1.3,
        lng: 103.85,
        lots: { available, total: null, updatedAt: '2026-12-06T14:00:00' },
      },
    ];

    it('records each 10-minute slot once and serves the recordings as trends', async () => {
      let at = NOW - 30 * 60_000; // slot 06:10
      let count = 40;
      const fetchOtherCarparks = vi.fn(async () => mall(count));
      const fetchLotsAt = vi.fn(async () => ({}));
      const app = createApp({
        store: createMemoryStore(),
        carparks,
        providers: { ...createFixtureProviders(), fetchOtherCarparks, fetchLotsAt },
        now: () => at,
      });
      expect(await (await app.request('/api/record', { method: 'POST' })).json()).toEqual({ recorded: true });
      count = 99;
      expect(await (await app.request('/api/record')).json()).toEqual({ recorded: false });
      at = NOW - 10 * 60_000; // slot 06:30
      count = 25;
      await app.request('/api/record');
      expect(fetchOtherCarparks).toHaveBeenCalledTimes(2);

      at = NOW;
      const body = trendsResponseSchema.parse(await (await app.request('/api/trends?ids=LTA-1')).json());
      // 06:10 recorded 40 (the second call in that slot changed nothing), 06:20 and 06:40 have none.
      expect(body.lots).toEqual({ 'LTA-1': [40, null, 25, null] });
      expect(fetchLotsAt).not.toHaveBeenCalled();
    });

    it('records the DataMall counts every refresh fetches, so /record has nothing to add', async () => {
      const fetchOtherCarparks = vi.fn(async () => mall(12));
      const app = createApp({
        store: createMemoryStore(),
        carparks,
        providers: { ...createFixtureProviders(), fetchOtherCarparks },
        now: () => NOW,
      });
      await app.request(`/api/carparks?${AMK_HUB}`);
      expect(await (await app.request('/api/record')).json()).toEqual({ recorded: false });
      expect(fetchOtherCarparks).toHaveBeenCalledTimes(1);
    });

    it('reports a DataMall failure on /record', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const app = appWith({ fetchOtherCarparks: async () => Promise.reject(new Error('down')) });
      expect((await app.request('/api/record')).status).toBe(502);
    });
  });

  it.each([
    ['no ids', ''],
    ['a malformed id', 'ids=acb'],
    ['an empty id', 'ids=ACB,'],
    ['an unknown agency', 'ids=HDB-A2'],
  ])('rejects %s with 400', async (_case, query) => {
    const response = await appWith().request(`/api/trends?${query}`);
    expect(response.status).toBe(400);
  });
});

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

describe('GET /api/carparks with LTA DataMall carparks', () => {
  const ltaCarpark = (available: number): OtherCarpark => ({
    id: 'LTA-99',
    name: 'Test Mall',
    area: 'Ang Mo Kio',
    agency: 'LTA',
    lat: 1.3695,
    lng: 103.8486,
    lots: { available, total: null, updatedAt: '2026-12-05T18:00:00' },
  });

  it('lists LTA carparks among HDB ones, nearest first, each marked with its source', async () => {
    const app = appWith({ fetchOtherCarparks: async () => [ltaCarpark(40)] });
    const body = carparksResponseSchema.parse(
      await (await app.request(`/api/carparks?${AMK_HUB}&radius=1000`)).json(),
    );
    const lta = body.carparks.find((c) => c.id === 'LTA-99');
    expect(lta).toMatchObject({ source: 'lta', name: 'Test Mall', lots: { available: 40, total: null } });
    expect(body.carparks.filter((c) => c.source === 'hdb').length).toBeGreaterThan(5);
    const distances = body.carparks.map((c) => c.distanceM);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });

  it('attaches URA rates to URA carparks by code, and null to malls and unlisted codes', async () => {
    const band = {
      start: 420,
      end: 1020,
      weekday: { cents: 60, perMinutes: 30 },
      saturday: null,
      sunday: null,
    };
    const ura = { ...ltaCarpark(10), id: 'URA-A0004', agency: 'URA' as const };
    const unlisted = { ...ltaCarpark(10), id: 'URA-Z9999', agency: 'URA' as const };
    const app = createApp({
      store: createMemoryStore(),
      carparks,
      uraRates: { A0004: [band] },
      providers: {
        ...createFixtureProviders(),
        fetchOtherCarparks: async () => [ltaCarpark(40), ura, unlisted],
      },
    });
    const body = carparksResponseSchema.parse(
      await (await app.request(`/api/carparks?${AMK_HUB}&radius=1000`)).json(),
    );
    const byId = (id: string) => body.carparks.find((c) => c.id === id);
    expect(byId('URA-A0004')).toMatchObject({ uraRates: [band] });
    expect(byId('URA-Z9999')).toMatchObject({ uraRates: null });
    expect(byId('LTA-99')).toMatchObject({ uraRates: null });
  });

  it('attaches OneMotoring rates to carparks whose name matches, and null to the rest', async () => {
    const mallRates = [
      {
        name: 'The Test Mall',
        pageUrl: 'https://example.test/rates.1.html',
        weekday: '$2.00 per entry',
        weekdayEvening: '-',
        saturday: 'Same as weekdays',
        sunday: 'Same as weekdays',
      },
    ];
    const other = { ...ltaCarpark(5), id: 'LTA-100', name: 'Other Place' };
    const app = createApp({
      store: createMemoryStore(),
      carparks,
      mallRates,
      providers: { ...createFixtureProviders(), fetchOtherCarparks: async () => [ltaCarpark(40), other] },
    });
    const body = carparksResponseSchema.parse(
      await (await app.request(`/api/carparks?${AMK_HUB}&radius=1000`)).json(),
    );
    expect(body.carparks.find((c) => c.id === 'LTA-99')).toMatchObject({ rates: { name: 'The Test Mall' } });
    expect(body.carparks.find((c) => c.id === 'LTA-100')).toMatchObject({ rates: null });
  });

  it('leaves out LTA carparks outside the radius', async () => {
    const far = { ...ltaCarpark(40), lat: 1.29, lng: 103.85 };
    const app = appWith({ fetchOtherCarparks: async () => [far] });
    const body = carparksResponseSchema.parse(await (await app.request(`/api/carparks?${AMK_HUB}`)).json());
    expect(body.carparks.some((c) => c.source === 'lta')).toBe(false);
  });

  it('keeps HDB data live and reuses the last LTA counts when LTA DataMall fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let clock = Date.parse('2026-12-05T10:00:00Z');
    const fetchOtherCarparks = vi
      .fn<() => Promise<OtherCarpark[]>>()
      .mockResolvedValueOnce([ltaCarpark(40)])
      .mockRejectedValue(new Error('LTA down'));
    const app = createApp({
      store: createMemoryStore(() => clock),
      carparks,
      providers: { ...createFixtureProviders(), fetchOtherCarparks },
      now: () => clock,
    });
    await app.request(`/api/carparks?${AMK_HUB}`);
    clock += 61_000;
    const body = carparksResponseSchema.parse(await (await app.request(`/api/carparks?${AMK_HUB}`)).json());
    expect(fetchOtherCarparks).toHaveBeenCalledTimes(2);
    expect(body.availability.stale).toBe(false);
    expect(body.carparks.find((c) => c.id === 'LTA-99')?.lots).toMatchObject({ available: 40 });
  });

  it('lists HDB carparks only when LTA DataMall is not set up', async () => {
    const app = appWith({ fetchOtherCarparks: undefined });
    const body = carparksResponseSchema.parse(await (await app.request(`/api/carparks?${AMK_HUB}`)).json());
    expect(body.carparks.every((c) => c.source === 'hdb')).toBe(true);
  });
});

describe('GET /api/carparks with carparks that have no live count', () => {
  const app = createApp({
    store: createMemoryStore(),
    carparks,
    siteCarparks: loadSiteCarparks(),
    providers: createFixtureProviders(),
  });
  const fetchNear = async (query: string) =>
    carparksResponseSchema.parse(await (await app.request(`/api/carparks?${query}`)).json()).carparks;

  it('lists the National Cancer Centre with its own rates and no lots', async () => {
    const found = await fetchNear('lat=1.2812&lng=103.8378&radius=500');
    expect(found[0]).toMatchObject({
      id: 'SITE-nccs',
      source: 'site',
      lots: null,
      rates: { saturday: 'Same as weekdays' },
    });
    expect(found.map((c) => c.distanceM)).toEqual(found.map((c) => c.distanceM).sort((a, b) => a - b));
  });

  it('leaves them out elsewhere', async () => {
    expect((await fetchNear(AMK_HUB)).some((c) => c.source === 'site')).toBe(false);
  });
});

describe('GET /api/carparks with URA carparks from the recorded list', () => {
  const band = { start: 0, end: 0, weekday: { cents: 60, perMinutes: 30 }, saturday: null, sunday: null };
  const listed = (id: string) => ({ id, name: 'ALIWAL ST', lat: 1.3693, lng: 103.8484, carLots: 69 });
  const inFeed: OtherCarpark = {
    id: 'URA-A0004',
    name: 'ALIWAL ST',
    area: '',
    agency: 'URA',
    lat: 1.3693,
    lng: 103.8484,
    lots: { available: 7, total: null, updatedAt: '2026-12-06T14:00:00' },
  };
  const fetchUra = async (fetchOtherCarparks: Providers['fetchOtherCarparks']) => {
    const app = createApp({
      store: createMemoryStore(),
      carparks,
      uraRates: { A0004: [band], A0005: [band] },
      uraCarparks: [listed('URA-A0004'), listed('URA-A0005')],
      providers: { ...createFixtureProviders(), fetchOtherCarparks },
    });
    const body = carparksResponseSchema.parse(await (await app.request(`/api/carparks?${AMK_HUB}`)).json());
    return body.carparks.filter((c) => c.id.startsWith('URA-')).sort((a, b) => a.id.localeCompare(b.id));
  };

  it('adds the ones DataMall does not count, and never lists one twice', async () => {
    const found = await fetchUra(async () => [inFeed]);
    expect(found).toHaveLength(2);
    expect(found[0]).toMatchObject({
      id: 'URA-A0004',
      lots: { available: 7 },
      uraRates: [band],
      carLots: 69,
    });
    expect(found[1]).toMatchObject({
      id: 'URA-A0005',
      source: 'lta',
      lots: null,
      uraRates: [band],
      carLots: 69,
    });
  });

  it('still lists them all, without counts, when DataMall is not set up', async () => {
    expect((await fetchUra(undefined)).map((c) => c.lots)).toEqual([null, null]);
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

describe('API hardening', () => {
  it('answers the health check', async () => {
    const response = await appWith().request('/api/health');
    expect(await response.json()).toEqual({ ok: true });
  });

  it('never lets browsers or the CDN cache live availability', async () => {
    const response = await appWith().request(`/api/carparks?${AMK_HUB}`);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('maps an OneMap outage to 502 with a friendly message and no CDN caching', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = appWith({ search: async () => Promise.reject(new ProviderError('OneMap responded 500')) });
    const response = await app.request('/api/geocode?q=bishan');
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Can't search addresses right now. Try again." });
    expect(response.headers.get('Cache-Control') ?? '').not.toContain('s-maxage');
  });

  it('hides internal error details behind a generic 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = appWith({ search: async () => Promise.reject(new Error('redis://user:pass@host failed')) });
    const response = await app.request('/api/geocode?q=bishan');
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('redis://');
  });

  it('does not let the CDN cache a missing label when OneMap failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = appWith({ reverse: async () => Promise.reject(new ProviderError('OneMap timeout')) });
    const response = await app.request(`/api/reverse?${AMK_HUB}`);
    expect(await response.json()).toEqual({ label: null });
    expect(response.headers.get('Cache-Control') ?? '').not.toContain('s-maxage');
  });

  it('rejects geocode queries that are too short or too long', async () => {
    const app = appWith();
    expect((await app.request('/api/geocode?q=a')).status).toBe(400);
    expect((await app.request(`/api/geocode?q=${'x'.repeat(101)}`)).status).toBe(400);
  });

  it('joins live lots by carpark number and leaves unmatched carparks as null', async () => {
    const [first, second] = carparks;
    const app = createApp({
      store: createMemoryStore(),
      carparks: [first!, second!],
      providers: {
        ...createFixtureProviders(),
        fetchLots: async () => ({
          [first!.id]: { available: 3, total: 9, updatedAt: '2026-12-01T10:00:00' },
        }),
      },
    });
    const query = `lat=${first!.lat}&lng=${first!.lng}&radius=3000`;
    const body = carparksResponseSchema.parse(await (await app.request(`/api/carparks?${query}`)).json());
    const byId = Object.fromEntries(body.carparks.map((c) => [c.id, c.lots]));
    expect(byId[first!.id]).toEqual({ available: 3, total: 9, updatedAt: '2026-12-01T10:00:00' });
    if (second!.id in byId) expect(byId[second!.id]).toBeNull();
  });
});
