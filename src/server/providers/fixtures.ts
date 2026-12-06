import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { placeSchema, type Place } from '../../shared/api-schemas.js';
import type { Lots } from '../../shared/domain/carpark.js';
import { distanceMeters, type LatLng } from '../../shared/domain/geo.js';
import { parseSgTimestamp, toSgTimestamp } from '../../shared/domain/sg-time.js';
import { availabilityResponseSchema, parseAvailability } from './datagov.js';
import { ltaPageSchema, parseLtaCarparks } from './lta.js';

/**
 * Offline stand-ins for data.gov.sg, LTA DataMall and OneMap, used by `npm run dev:fixture` and the tests.
 * data/fixtures/availability.json and lta-availability.json are recorded live responses (refresh with
 * `npm run data:fixtures`).
 */
const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(join(process.cwd(), 'data', 'fixtures', file), 'utf8'));

export function createFixtureProviders() {
  const lots = parseAvailability(availabilityResponseSchema.parse(readJson('availability.json')));
  const ltaRecords = ltaPageSchema.parse(readJson('lta-availability.json')).value;
  const places = z.array(placeSchema).parse(readJson('places.json'));

  return {
    async fetchLots(): Promise<Record<string, Lots>> {
      return replayAsLive(lots, Date.now());
    },
    async fetchLotsAt(at: Date): Promise<Record<string, Lots>> {
      return pastFromRecording(lots, at.getTime(), Date.now());
    },
    async fetchOtherCarparks() {
      return parseLtaCarparks(ltaRecords, toSgTimestamp(new Date()));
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

/**
 * Made-up past counts for offline use: there is no recorded history. Each carpark drifts by a fixed
 * amount per 10 minutes (−4 to +4, from its carpark number), so some fill, some empty and some hold
 * steady, and the same carpark always tells the same story.
 */
export function pastFromRecording(lots: Record<string, Lots>, at: number, now: number): Record<string, Lots> {
  const tenMinutesBefore = Math.max(0, (now - at) / 600_000);
  return Object.fromEntries(
    Object.entries(lots).map(([id, entry]) => {
      const drift = ([...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 9) - 4;
      const past = Math.round(entry.available - drift * tenMinutesBefore);
      const available = Math.min(Math.max(past, 0), entry.total ?? past);
      return [id, { ...entry, available }];
    }),
  );
}

/**
 * Shifts every count's time so the newest one is "now". The recording keeps its spread of ages
 * (most counts fresh, a few hours old), so the app shows fresh and stale counts as it would live.
 */
export function replayAsLive(lots: Record<string, Lots>, now: number): Record<string, Lots> {
  const times = Object.values(lots)
    .map((entry) => parseSgTimestamp(entry.updatedAt)?.getTime())
    .filter((time): time is number => time !== undefined);
  if (times.length === 0) return lots;
  const shift = now - Math.max(...times);
  return Object.fromEntries(
    Object.entries(lots).map(([id, entry]) => {
      const updated = parseSgTimestamp(entry.updatedAt);
      return [
        id,
        updated ? { ...entry, updatedAt: toSgTimestamp(new Date(updated.getTime() + shift)) } : entry,
      ];
    }),
  );
}
