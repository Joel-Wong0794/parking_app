/**
 * The contract between the web app and the API. The server validates requests with these schemas and its
 * tests validate responses against them; the web app uses the inferred types. Change the API here first.
 */
import { z } from 'zod';
import type { CarparkInfo, Lots, OtherCarpark, SiteCarpark, UraCarpark } from './domain/carpark.js';
import { SINGAPORE_BOUNDS } from './domain/geo.js';
import { MAX_TREND_IDS } from './domain/lot-trend.js';
import type { MallRates } from './domain/mall-rates.js';
import type { UraRateBand } from './domain/ura-rates.js';
import { DEFAULT_RADIUS, MAX_RADIUS } from './search-options.js';

const latitude = z.coerce.number().min(SINGAPORE_BOUNDS.minLat).max(SINGAPORE_BOUNDS.maxLat);
const longitude = z.coerce.number().min(SINGAPORE_BOUNDS.minLng).max(SINGAPORE_BOUNDS.maxLng);

// ── Requests ────────────────────────────────────────────────────────────────

export const carparksQuerySchema = z.object({
  lat: latitude,
  lng: longitude,
  radius: z.coerce.number().int().min(100).max(MAX_RADIUS).default(DEFAULT_RADIUS),
});

export const geocodeQuerySchema = z.object({ q: z.string().trim().min(2).max(100) });

export const reverseQuerySchema = z.object({ lat: latitude, lng: longitude });

/** Comma-separated carpark ids: HDB numbers ("ACB") and DataMall ids ("LTA-12", "URA-A0004"). */
export const trendsQuerySchema = z.object({
  ids: z
    .string()
    .transform((value) => value.split(','))
    .pipe(
      z
        .array(z.string().regex(/^(?:[A-Z0-9]{1,8}|(?:LTA|URA)-[A-Za-z0-9]{1,12})$/))
        .min(1)
        .max(MAX_TREND_IDS),
    ),
});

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

export const lotsSchema = z.object({
  available: z.number().int(),
  /** Null when the feed publishes no total (LTA DataMall). */
  total: z.number().int().nullable(),
  updatedAt: z.string(),
});

export const otherCarparkSchema = z.object({
  id: z.string(),
  name: z.string(),
  area: z.string(),
  agency: z.enum(['LTA', 'URA']),
  lat: z.number(),
  lng: z.number(),
  lots: lotsSchema,
});

/** Straight-line distance from the searched point, in metres. */
const distanceM = z.number();

export const hdbCarparkResultSchema = carparkInfoSchema.extend({
  source: z.literal('hdb'),
  distanceM,
  /** Live car lots, or null when data.gov.sg has no car-lot data for this carpark. */
  lots: lotsSchema.nullable(),
});

const uraChargeSchema = z.object({ cents: z.number().int(), perMinutes: z.number().int() });

export const uraRateBandSchema = z.object({
  start: z.number().int(),
  end: z.number().int(),
  weekday: uraChargeSchema.nullable(),
  saturday: uraChargeSchema.nullable(),
  sunday: uraChargeSchema.nullable(),
});

const rateListingSchema = z.object({
  pageUrl: z.string(),
  weekday: z.string(),
  weekdayEvening: z.string(),
  saturday: z.string(),
  sunday: z.string(),
});

export const mallRatesSchema = rateListingSchema.extend({ name: z.string() });

export const uraCarparkSchema = z.object({
  id: z.string().startsWith('URA-'),
  name: z.string(),
  lat: z.number(),
  lng: z.number(),
  carLots: z.number().int().nullable(),
});

export const siteCarparkSchema = z.object({
  id: z.string().regex(/^SITE-[a-z0-9-]+$/),
  name: z.string(),
  lat: z.number(),
  lng: z.number(),
  locationSource: z.string(),
  rates: rateListingSchema,
  ratesFrom: z.string(),
  checkedOn: z.iso.date(),
  note: z.string().nullable(),
});

/**
 * A mall, development or URA carpark from LTA DataMall: a live count without a total. `uraRates` holds a
 * URA carpark's car rates from the URA Data Service; null for malls and for URA carparks URA lists none
 * for. A URA carpark DataMall does not count comes from URA's own list, with null `lots`. `carLots` is
 * URA's total of car lots; null for malls. `rates` is its LTA OneMotoring listing, or null when OneMotoring has none matching its name.
 */
export const otherCarparkResultSchema = otherCarparkSchema.extend({
  source: z.literal('lta'),
  distanceM,
  lots: lotsSchema.nullable(),
  carLots: z.number().int().nullable(),
  uraRates: z.array(uraRateBandSchema).nullable(),
  rates: mallRatesSchema.nullable(),
});

/** A carpark no live feed covers: its rates are known, its lots never are. */
export const siteCarparkResultSchema = siteCarparkSchema.extend({
  source: z.literal('site'),
  distanceM,
  lots: z.null(),
});

export const carparkResultSchema = z.discriminatedUnion('source', [
  hdbCarparkResultSchema,
  otherCarparkResultSchema,
  siteCarparkResultSchema,
]);

export const carparksResponseSchema = z.object({
  carparks: z.array(carparkResultSchema),
  availability: z.object({
    /** When the server last fetched live data (ISO 8601). */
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

export const trendsResponseSchema = z.object({
  /** Slot times (ISO 8601), oldest first, 10 minutes apart: the past 30 minutes. */
  slots: z.array(z.string()),
  /** Lots free at each slot per requested carpark; null where that snapshot has no count. */
  lots: z.record(z.string(), z.array(z.number().int().nullable())),
});

export const geocodeResponseSchema = z.object({ results: z.array(placeSchema) });
export const reverseResponseSchema = z.object({ label: z.string().nullable() });
export const errorResponseSchema = z.object({ error: z.string() });

export type CarparkResult = z.infer<typeof carparkResultSchema>;
export type HdbCarparkResult = z.infer<typeof hdbCarparkResultSchema>;
export type CarparksResponse = z.infer<typeof carparksResponseSchema>;
export type Place = z.infer<typeof placeSchema>;
export type TrendsResponse = z.infer<typeof trendsResponseSchema>;
export type GeocodeResponse = z.infer<typeof geocodeResponseSchema>;
export type ReverseResponse = z.infer<typeof reverseResponseSchema>;

// Compile-time guards: the schemas must stay in step with the domain types.
export const carparkInfoFits: z.ZodType<CarparkInfo> = carparkInfoSchema;
export const lotsFits: z.ZodType<Lots> = lotsSchema;
export const otherCarparkFits: z.ZodType<OtherCarpark> = otherCarparkSchema;
export const uraRateBandFits: z.ZodType<UraRateBand> = uraRateBandSchema;
export const mallRatesFits: z.ZodType<MallRates> = mallRatesSchema;
export const uraCarparkFits: z.ZodType<UraCarpark> = uraCarparkSchema;
export const siteCarparkFits: z.ZodType<SiteCarpark> = siteCarparkSchema;
