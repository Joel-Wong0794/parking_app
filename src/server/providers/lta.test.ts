import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLtaCarparks, parseLtaCarparks, type LtaRecord } from './lta.js';

const UPDATED = '2026-12-05T18:00:00';

const record = (overrides: Partial<LtaRecord> = {}): LtaRecord => ({
  CarParkID: '1',
  Area: 'Marina',
  Development: 'Suntec City',
  Location: '1.29375 103.85718',
  AvailableLots: 442,
  LotType: 'C',
  Agency: 'LTA',
  ...overrides,
});

describe('parseLtaCarparks', () => {
  it('keeps LTA and URA car lots with their position and a count without a total', () => {
    const carparks = parseLtaCarparks(
      [
        record(),
        record({
          CarParkID: 'A0045',
          Area: '',
          Development: 'Cecil Street',
          Agency: 'URA',
          AvailableLots: 7,
        }),
      ],
      UPDATED,
    );
    expect(carparks).toEqual([
      {
        id: 'LTA-1',
        name: 'Suntec City',
        area: 'Marina',
        agency: 'LTA',
        lat: 1.29375,
        lng: 103.85718,
        lots: { available: 442, total: null, updatedAt: UPDATED },
      },
      expect.objectContaining({
        id: 'URA-A0045',
        agency: 'URA',
        lots: expect.objectContaining({ available: 7 }),
      }),
    ]);
  });

  it('skips HDB records, which come from data.gov.sg with totals', () => {
    expect(parseLtaCarparks([record({ Agency: 'HDB', CarParkID: 'ACB' })], UPDATED)).toEqual([]);
  });

  it('skips motorcycle and heavy-vehicle lots', () => {
    expect(parseLtaCarparks([record({ LotType: 'Y' }), record({ LotType: 'H' })], UPDATED)).toEqual([]);
  });

  it('skips records without a usable position in Singapore', () => {
    const bad = ['', '1.29375', 'abc def', '0 0', '51.5 -0.12'].map((Location) => record({ Location }));
    expect(parseLtaCarparks(bad, UPDATED)).toEqual([]);
  });

  it('skips negative counts and keeps the first record when a carpark repeats', () => {
    const carparks = parseLtaCarparks(
      [
        record({ CarParkID: '9', AvailableLots: -1 }),
        record({ AvailableLots: 10 }),
        record({ AvailableLots: 99 }),
      ],
      UPDATED,
    );
    expect(carparks.map((c) => [c.id, c.lots.available])).toEqual([['LTA-1', 10]]);
  });

  it('repairs the broken long names of URA carparks', () => {
    const record = {
      CarParkID: 'A0024',
      Development: 'ADAM RD FOOD CENTRE OF F ST',
      Location: '1.3244 103.8141',
      AvailableLots: 5,
      LotType: 'C',
      Agency: 'URA',
    };
    expect(parseLtaCarparks([record], '2026-12-29T10:00:00')[0]!.name).toBe('ADAM RD FOOD CENTRE OFF ST');
  });

  it('trims stray spaces in names and areas', () => {
    const [carpark] = parseLtaCarparks(
      [record({ Development: '  Suntec City ', Area: ' Marina ' })],
      UPDATED,
    );
    expect(carpark).toMatchObject({ name: 'Suntec City', area: 'Marina' });
  });
});

describe('fetchLtaCarparks', () => {
  afterEach(() => vi.unstubAllGlobals());

  const page = (count: number, start = 0) => ({
    value: Array.from({ length: count }, (_, i) => record({ CarParkID: String(start + i) })),
  });

  it('pages through the feed 500 records at a time with the account key', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(page(500)))
      .mockResolvedValueOnce(Response.json(page(3, 500)));
    vi.stubGlobal('fetch', fetchMock);

    const carparks = await fetchLtaCarparks('test-key', new Date('2026-12-05T10:00:00Z'));

    expect(carparks).toHaveLength(503);
    expect(carparks[0]!.lots.updatedAt).toBe(UPDATED);
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls[0]).toMatch(/CarParkAvailabilityv2\?\$skip=0$/);
    expect(urls[1]).toMatch(/\$skip=500$/);
    expect(fetchMock.mock.calls[0]![1].headers).toMatchObject({ AccountKey: 'test-key' });
  });

  it('fails on an error status rather than returning a partial list', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(page(500)))
        .mockResolvedValueOnce(new Response('', { status: 401 })),
    );
    await expect(fetchLtaCarparks('bad-key')).rejects.toThrow('LTA DataMall responded 401');
  });
});
