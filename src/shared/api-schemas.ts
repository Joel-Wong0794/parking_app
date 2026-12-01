/**
 * The contract between the web app and the API. The server validates requests with these schemas and its
 * tests validate responses against them; the web app uses the inferred types. Change the API here first.
 */
import { z } from 'zod';
import type { CarparkInfo, Lots } from './domain/carpark.js';
import { SINGAPORE_BOUNDS } from './domain/geo.js';

const latitude = z.coerce.number().min(SINGAPORE_BOUNDS.minLat).max(SINGAPORE_BOUNDS.maxLat);
const longitude = z.coerce.number().min(SINGAPORE_BOUNDS.minLng).max(SINGAPORE_BOUNDS.maxLng);

export const RADIUS_OPTIONS = [500, 1000, 2000] as const;
export const DEFAULT_RADIUS = 1000;
const MAX_RADIUS = 3000;

// ── Requests ────────────────────────────────────────────────────────────────

export const carparksQuerySchema = z.object({
  lat: latitude,
  lng: longitude,
  radius: z.coerce.number().int().min(100).max(MAX_RADIUS).default(DEFAULT_RADIUS),
});

export const geocodeQuerySchema = z.object({ q: z.string().trim().min(2).max(100) });

export const reverseQuerySchema = z.object({ lat: latitude, lng: longitude });

// ── Responses ───────────────────────────────────────────────────────────────

export const carparkInfoSchema = z.object({
  id: z.string(),
  address: z.string(),
  lat: z.number(),
  lng: z.number(),
  type: z.string(),
  system: z.string(),
  shortTerm: z.string(),
  freeParking: z.string(),
  nightParking: z.boolean(),
  decks: z.number(),
  gantryHeight: z.number().nullable(),
  basement: z.boolean(),
});

const lotsSchema = z.object({ available: z.number().int(), total: z.number().int(), updatedAt: z.string() });

export const carparkResultSchema = carparkInfoSchema.extend({
  /** Straight-line distance from the searched point, in metres. */
  distanceM: z.number(),
  /** Live car lots, or null when data.gov.sg has no car-lot data for this carpark. */
  lots: lotsSchema.nullable(),
});

export const carparksResponseSchema = z.object({
  carparks: z.array(carparkResultSchema),
  availability: z.object({
    /** When the server last fetched data.gov.sg (ISO 8601). */
    fetchedAt: z.string(),
    /** True when live data could not be refreshed and older figures are shown. */
    stale: z.boolean(),
  }),
});

export const placeSchema = z.object({
  label: z.string(),
  address: z.string(),
  postal: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
});

export const geocodeResponseSchema = z.object({ results: z.array(placeSchema) });
export const reverseResponseSchema = z.object({ label: z.string().nullable() });
export const errorResponseSchema = z.object({ error: z.string() });

export type CarparkResult = z.infer<typeof carparkResultSchema>;
export type CarparksResponse = z.infer<typeof carparksResponseSchema>;
export type Place = z.infer<typeof placeSchema>;
export type GeocodeResponse = z.infer<typeof geocodeResponseSchema>;
export type ReverseResponse = z.infer<typeof reverseResponseSchema>;

// Compile-time guards: the schemas must stay in step with the domain types.
export const carparkInfoFits: z.ZodType<CarparkInfo> = carparkInfoSchema;
export const lotsFits: z.ZodType<Lots> = lotsSchema;
