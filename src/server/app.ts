import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { ZodError } from 'zod';
import {
  carparksQuerySchema,
  geocodeQuerySchema,
  reverseQuerySchema,
  type CarparksResponse,
  type Place,
} from '../shared/api-schemas.js';
import type { CarparkInfo, Lots } from '../shared/domain/carpark.js';
import { distanceMeters, isWithinBox, type LatLng } from '../shared/domain/geo.js';
import { getAvailability } from './availability.js';
import { NotConfiguredError, ProviderError } from './providers/errors.js';
import type { Store } from './store.js';

export type Providers = {
  fetchLots(): Promise<Record<string, Lots>>;
  search(query: string): Promise<Place[]>;
  reverse(point: LatLng): Promise<string | null>;
};

type Deps = { store: Store; carparks: CarparkInfo[]; providers: Providers; now?: () => number };

const rejectInvalid = (result: { success: boolean }, c: Context) => {
  if (!result.success) return c.json({ error: 'Invalid request' }, 400);
};

/** All API routes. Positions are never logged. */
export function createApp({ store, carparks, providers, now }: Deps) {
  const knownIds = new Set(carparks.map((carpark) => carpark.id));

  const fetchLots = async () => {
    const lots = await providers.fetchLots();
    const unmatched = Object.keys(lots).filter((id) => !knownIds.has(id)).length;
    if (unmatched > 0)
      console.info(`Availability: ignored ${unmatched} carpark numbers missing from carparks.json`);
    return lots;
  };

  const app = new Hono().basePath('/api');

  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: 'Something went wrong. Try again.' }, 500);
  });

  app.get('/health', (c) => c.json({ ok: true }));

  app.get('/carparks', zValidator('query', carparksQuerySchema, rejectInvalid), async (c) => {
    const { lat, lng, radius } = c.req.valid('query');
    const availability = await getAvailability({ store, fetchLots, now });
    if (!availability) return c.json({ error: "Can't load availability. Try again." }, 503);

    const center = { lat, lng };
    const results = carparks
      .filter((carpark) => isWithinBox(carpark, center, radius))
      .map((carpark) => ({ ...carpark, distanceM: Math.round(distanceMeters(center, carpark)) }))
      .filter((carpark) => carpark.distanceM <= radius)
      .sort((a, b) => a.distanceM - b.distanceM)
      .map((carpark) => ({ ...carpark, lots: availability.snapshot.lots[carpark.id] ?? null }));

    const body: CarparksResponse = {
      carparks: results,
      availability: { fetchedAt: availability.snapshot.fetchedAt, stale: availability.stale },
    };
    c.header('Cache-Control', 'no-store');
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
