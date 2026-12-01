import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { placeSchema, type Place } from '../../shared/api-schemas.js';
import type { Lots } from '../../shared/domain/carpark.js';
import { distanceMeters, type LatLng } from '../../shared/domain/geo.js';
import { availabilityResponseSchema, parseAvailability } from './datagov.js';

/**
 * Offline stand-ins for data.gov.sg and OneMap, used by `npm run dev:fixture` and the tests.
 * data/fixtures/availability.json is a recorded live response (refresh with `npm run data:fixtures`).
 */
const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(join(process.cwd(), 'data', 'fixtures', file), 'utf8'));

export function createFixtureProviders() {
  const lots = parseAvailability(availabilityResponseSchema.parse(readJson('availability.json')));
  const places = z.array(placeSchema).parse(readJson('places.json'));

  return {
    async fetchLots(): Promise<Record<string, Lots>> {
      return lots;
    },
    async search(query: string): Promise<Place[]> {
      const needle = query.toLowerCase();
      return places.filter((p) => `${p.label} ${p.address} ${p.postal ?? ''}`.toLowerCase().includes(needle));
    },
    async reverse(point: LatLng): Promise<string | null> {
      const nearest = places
        .map((place) => ({ place, distance: distanceMeters(point, place) }))
        .sort((a, b) => a.distance - b.distance)[0];
      return nearest && nearest.distance < 500 ? nearest.place.label : null;
    },
  };
}
