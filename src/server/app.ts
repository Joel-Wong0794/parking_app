import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { ZodError } from 'zod';
import {
  carparksQuerySchema,
  geocodeQuerySchema,
  reverseQuerySchema,
  trendsQuerySchema,
  type CarparksResponse,
  type Place,
  type TrendsResponse,
} from '../shared/api-schemas.js';
import type { CarparkInfo, Lots, OtherCarpark, SiteCarpark, UraCarpark } from '../shared/domain/carpark.js';
import { distanceMeters, isWithinBox, type LatLng } from '../shared/domain/geo.js';
import { trendSlots } from '../shared/domain/lot-trend.js';
import { createRatesLookup, type MallRates } from '../shared/domain/mall-rates.js';
import type { UraRateBand } from '../shared/domain/ura-rates.js';
import { getAvailability, type AvailabilitySnapshot } from './availability.js';
import { NotConfiguredError, ProviderError } from './providers/errors.js';
import type { Store } from './store.js';
import { getPastCounts, getRecordedCounts, hasRecording, recordOtherCounts } from './trends.js';

export type Providers = {
  fetchLots(): Promise<Record<string, Lots>>;
  /** The HDB snapshot data.gov.sg held at a past moment. Undefined when there is no history. */
  fetchLotsAt?: (at: Date) => Promise<Record<string, Lots>>;
  /** LTA and URA carparks from LTA DataMall. Undefined when no account key is set. */
  fetchOtherCarparks?: () => Promise<OtherCarpark[]>;
  search(query: string): Promise<Place[]>;
  reverse(point: LatLng): Promise<string | null>;
};

type Deps = {
  store: Store;
  carparks: CarparkInfo[];
  /** URA car rates by carpark code (URA's ppCode, which is DataMall's CarParkID for URA carparks). */
  uraRates?: Record<string, UraRateBand[]>;
  /** URA's own list of its carparks. DataMall counts only some of them. */
  uraCarparks?: UraCarpark[];
  /** LTA OneMotoring rates, matched to DataMall carparks by name. */
  mallRates?: MallRates[];
  /** Carparks no live feed covers, such as hospitals. */
  siteCarparks?: SiteCarpark[];
  providers: Providers;
  now?: () => number;
};

/** DataMall carpark ids: "LTA-12", "URA-A0004". */
const OTHER_ID = /^(?:LTA|URA)-/;

const rejectInvalid = (result: { success: boolean }, c: Context) => {
  if (!result.success) return c.json({ error: 'Invalid request' }, 400);
};

/** All API routes. Positions are never logged. */
export function createApp({
  store,
  carparks,
  uraRates = {},
  uraCarparks = [],
  mallRates = [],
  siteCarparks = [],
  providers,
  now,
}: Deps) {
  const knownIds = new Set(carparks.map((carpark) => carpark.id));
  const ratesFor = createRatesLookup(mallRates);
  const uraRatesOf = (id: string) => uraRates[id.slice('URA-'.length)] ?? null;
  const carLotsOf = new Map(uraCarparks.map((carpark) => [carpark.id, carpark.carLots]));

  const fetchLots = async () => {
    const lots = await providers.fetchLots();
    const unmatched = Object.keys(lots).filter((id) => !knownIds.has(id)).length;
    if (unmatched > 0)
      console.info(`Availability: ignored ${unmatched} carpark numbers missing from carparks.json`);
    return lots;
  };

  // HDB is the core of the app: if data.gov.sg fails, the whole refresh fails and the last snapshot is
  // shown as delayed. LTA failing alone keeps its last counts, which turn "Unknown" after 60 minutes.
  const clock = now ?? Date.now;
  // Every fresh DataMall count also goes into its 10-minute slot, for mall and URA trends. A failed
  // recording never fails the refresh.
  const fetchAndRecordOthers = async () => {
    const others = await providers.fetchOtherCarparks!();
    await recordOtherCounts(store, others, clock()).catch((error: unknown) =>
      console.error('Recording DataMall counts failed:', error),
    );
    return others;
  };
  const fetchOthers = async (previous: AvailabilitySnapshot | null): Promise<OtherCarpark[]> => {
    if (!providers.fetchOtherCarparks) return [];
    try {
      return await fetchAndRecordOthers();
    } catch (error) {
      console.error('LTA DataMall refresh failed, keeping its last counts:', error);
      return previous?.others ?? [];
    }
  };
  const refresh = async (previous: AvailabilitySnapshot | null) => {
    const [lots, others] = await Promise.all([fetchLots(), fetchOthers(previous)]);
    return { lots, others };
  };

  const app = new Hono().basePath('/api');

  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: 'Something went wrong. Try again.' }, 500);
  });

  app.get('/health', (c) => c.json({ ok: true }));

  app.get('/carparks', zValidator('query', carparksQuerySchema, rejectInvalid), async (c) => {
    const { lat, lng, radius } = c.req.valid('query');
    const availability = await getAvailability({ store, refresh, now });
    if (!availability) return c.json({ error: "Can't load availability. Try again." }, 503);

    const center = { lat, lng };
    const nearby = <T extends LatLng>(list: readonly T[]) =>
      list
        .filter((carpark) => isWithinBox(carpark, center, radius))
        .map((carpark) => ({ ...carpark, distanceM: Math.round(distanceMeters(center, carpark)) }))
        .filter((carpark) => carpark.distanceM <= radius);
    const { lots, others = [] } = availability.snapshot;
    const counted = new Set(others.map((carpark) => carpark.id));
    const results: CarparksResponse['carparks'] = [
      ...nearby(carparks).map((carpark) => ({
        ...carpark,
        source: 'hdb' as const,
        lots: lots[carpark.id] ?? null,
      })),
      ...nearby(others).map((carpark) => ({
        ...carpark,
        source: 'lta' as const,
        carLots: carLotsOf.get(carpark.id) ?? null,
        uraRates: carpark.agency === 'URA' ? uraRatesOf(carpark.id) : null,
        rates: ratesFor(carpark.name),
      })),
      ...nearby(uraCarparks)
        .filter((carpark) => !counted.has(carpark.id))
        .map((carpark) => ({
          ...carpark,
          source: 'lta' as const,
          agency: 'URA' as const,
          area: '',
          lots: null,
          uraRates: uraRatesOf(carpark.id),
          rates: null,
        })),
      ...nearby(siteCarparks).map((carpark) => ({ ...carpark, source: 'site' as const, lots: null })),
    ].sort((a, b) => a.distanceM - b.distanceM);

    const body: CarparksResponse = {
      carparks: results,
      availability: { fetchedAt: availability.snapshot.fetchedAt, stale: availability.stale },
    };
    c.header('Cache-Control', 'no-store');
    return c.json(body);
  });

  // Called every 10 minutes by a QStash schedule (7 am to midnight) so mall and URA slots fill in
  // while nobody has the app open. Fetches DataMall only, and nothing if this slot is already recorded.
  // It needs no secret: it does no more than a /carparks request can already trigger.
  app.on(['GET', 'POST'], '/record', async (c) => {
    c.header('Cache-Control', 'no-store');
    if (!providers.fetchOtherCarparks) return c.json({ error: 'LTA DataMall is not set up.' }, 503);
    if (await hasRecording(store, clock())) return c.json({ recorded: false });
    try {
      await fetchAndRecordOthers();
    } catch (error) {
      console.error('Scheduled DataMall recording failed:', error);
      return c.json({ error: "Can't reach LTA DataMall." }, 502);
    }
    return c.json({ recorded: true });
  });

  // Lots free over the past 30 minutes, for the trend arrow and chart. HDB counts come from
  // data.gov.sg's own history; mall and URA counts from the server's recordings.
  app.get('/trends', zValidator('query', trendsQuerySchema, rejectInvalid), async (c) => {
    const slots = trendSlots(clock());
    const requested = c.req.valid('query').ids;
    const hdbIds = requested.filter((id) => knownIds.has(id));
    const otherIds = requested.filter((id) => OTHER_ID.test(id));
    let hdbPast: (Record<string, number> | null)[] = [];
    if (hdbIds.length > 0) {
      if (!providers.fetchLotsAt) return c.json({ error: 'Recent counts are not available.' }, 503);
      hdbPast = await getPastCounts(store, providers.fetchLotsAt, slots);
      if (hdbPast.every((counts) => counts === null)) {
        return c.json({ error: "Can't load recent counts. Try again." }, 502);
      }
    }
    const otherPast = otherIds.length > 0 ? await getRecordedCounts(store, slots) : [];
    const series = (past: (Record<string, number> | null)[], id: string) => [
      id,
      past.map((counts) => counts?.[id] ?? null),
    ];
    const body: TrendsResponse = {
      slots: slots.map((slot) => new Date(slot).toISOString()),
      lots: Object.fromEntries([
        ...hdbIds.map((id) => series(hdbPast, id)),
        ...otherIds.map((id) => series(otherPast, id)),
      ]),
    };
    // Slots move every 10 minutes; a short CDN cache lets nearby users share a response.
    c.header('Cache-Control', 'public, s-maxage=60');
    return c.json(body);
  });

  app.get('/geocode', zValidator('query', geocodeQuerySchema, rejectInvalid), async (c) => {
    try {
      const results = await providers.search(c.req.valid('query').q);
      // Same query → same URL, so Vercel's CDN answers repeats for a day.
      c.header('Cache-Control', 'public, s-maxage=86400');
      return c.json({ results });
    } catch (error) {
      if (error instanceof NotConfiguredError) {
        return c.json(
          { error: 'Address search is not set up yet. Use a suggested place or your location.' },
          503,
        );
      }
      if (error instanceof ProviderError || error instanceof ZodError) {
        console.error(error);
        return c.json({ error: "Can't search addresses right now. Try again." }, 502);
      }
      throw error;
    }
  });

  app.get('/reverse', zValidator('query', reverseQuerySchema, rejectInvalid), async (c) => {
    // A missing label is not an error for the user: the app falls back to "Current location".
    let label: string | null = null;
    try {
      label = await providers.reverse(c.req.valid('query'));
      c.header('Cache-Control', 'public, s-maxage=86400');
    } catch (error) {
      if (!(error instanceof NotConfiguredError)) console.error(error);
      // Do not let the CDN remember a temporary failure for a day.
      c.header('Cache-Control', 'no-store');
    }
    return c.json({ label });
  });

  return app;
}
