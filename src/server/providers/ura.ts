import { z } from 'zod';
import type { UraCarpark } from '../../shared/domain/carpark.js';
import { isInSingapore, type LatLng } from '../../shared/domain/geo.js';
import type { UraCharge, UraRateBand } from '../../shared/domain/ura-rates.js';
import { ProviderError } from './errors.js';

const TOKEN_URL = 'https://eservice.ura.gov.sg/uraDataService/insertNewToken/v1';
const DETAILS_URL = 'https://eservice.ura.gov.sg/uraDataService/invokeUraDS/v1?service=Car_Park_Details';
/** URA's gateway answers some clients without a browser-like user agent with an HTML error page. */
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Parkwise)', accept: 'application/json' };

// Field names from the URA Data Service "Car Park List and Rates" API. Re-check against a live response
// with `npm run data:ura-rates` whenever the feed changes. Day fields are missing on some rows.
const recordSchema = z.object({
  ppCode: z.string(),
  vehCat: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  weekdayRate: z.string().optional(),
  weekdayMin: z.string().optional(),
  satdayRate: z.string().optional(),
  satdayMin: z.string().optional(),
  sunPHRate: z.string().optional(),
  sunPHMin: z.string().optional(),
});
export type UraRecord = z.input<typeof recordSchema>;
const carparkSchema = z.object({
  ppCode: z.string(),
  ppName: z.string(),
  vehCat: z.literal('Car'),
  parkCapacity: z.number().optional(),
  /** "easting,northing" in SVY21. A long street can have several points. */
  geometries: z.array(z.object({ coordinates: z.string() })).min(1),
});
const responseSchema = z.object({ Status: z.string(), Result: z.array(z.unknown()) });

/** "07.00 AM" → 420. Null when not in that form. */
function toMinutes(value: string): number | null {
  const match = /^(\d{1,2})[.:](\d{2})\s*([AP]M)$/i.exec(value.trim());
  if (!match) return null;
  const [, hour, minute, meridiem] = match;
  return ((Number(hour) % 12) + (meridiem!.toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(minute);
}

/** ("$0.60", "30 mins") → { cents: 60, perMinutes: 30 }. Null when missing or not in that form. */
function toCharge(rate: string | undefined, per: string | undefined): UraCharge | null {
  const price = /^\$(\d+(?:\.\d{1,2})?)$/.exec(rate?.trim() ?? '');
  const minutes = /^(\d+)\s*mins?$/.exec(per?.trim() ?? '');
  if (!price || !minutes) return null;
  return { cents: Math.round(Number(price[1]) * 100), perMinutes: Number(minutes[1]) };
}

/** Groups URA's rate rows into car rate bands per carpark code, e.g. { A0045: [...] }. */
export function parseUraRates(records: readonly unknown[]): Record<string, UraRateBand[]> {
  const byCode: Record<string, UraRateBand[]> = {};
  for (const raw of records) {
    const parsed = recordSchema.safeParse(raw);
    if (!parsed.success || parsed.data.vehCat !== 'Car') continue;
    const row = parsed.data;
    const start = toMinutes(row.startTime);
    const end = toMinutes(row.endTime);
    if (start === null || end === null) continue;
    const band: UraRateBand = {
      start,
      end,
      weekday: toCharge(row.weekdayRate, row.weekdayMin),
      saturday: toCharge(row.satdayRate, row.satdayMin),
      sunday: toCharge(row.sunPHRate, row.sunPHMin),
    };
    if (!band.weekday && !band.saturday && !band.sunday) continue;
    (byCode[row.ppCode.trim()] ??= []).push(band);
  }
  return byCode;
}

/** URA puts a stray space after the 22nd character of longer names: "ADAM RD - DUNEARN CLOS E OFF ST". */
export function tidyUraName(name: string): string {
  const joined = name[22] === ' ' ? name.slice(0, 22) + name.slice(23) : name;
  return joined.replace(/\s+/g, ' ').trim();
}

/** Lists each car carpark once, at its first map point. Carparks without a point in Singapore are skipped. */
export function parseUraCarparks(
  records: readonly unknown[],
  toLatLng: (easting: number, northing: number) => LatLng,
): UraCarpark[] {
  const byId = new Map<string, UraCarpark>();
  for (const raw of records) {
    const parsed = carparkSchema.safeParse(raw);
    if (!parsed.success) continue;
    const row = parsed.data;
    const id = `URA-${row.ppCode.trim()}`;
    if (byId.has(id)) continue;
    const [easting, northing] = row.geometries[0]!.coordinates.split(',').map(Number);
    if (!Number.isFinite(easting) || !Number.isFinite(northing)) continue;
    const { lat, lng } = toLatLng(easting!, northing!);
    if (!isInSingapore({ lat, lng })) continue;
    byId.set(id, {
      id,
      name: tidyUraName(row.ppName),
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      carLots: row.parkCapacity || null,
    });
  }
  return [...byId.values()];
}

/** Fetches every carpark's rate rows. URA needs a token, issued per day, alongside the access key. */
export async function fetchUraRecords(accessKey: string): Promise<unknown[]> {
  const tokenResponse = await fetch(TOKEN_URL, {
    headers: { ...HEADERS, AccessKey: accessKey },
    signal: AbortSignal.timeout(15_000),
  });
  if (!tokenResponse.ok) throw new ProviderError(`URA token request responded ${tokenResponse.status}`);
  const token = z
    .object({ Status: z.literal('Success'), Result: z.string() })
    .safeParse(await tokenResponse.json());
  if (!token.success) throw new ProviderError('URA did not issue a token: check URA_ACCESS_KEY');

  const response = await fetch(DETAILS_URL, {
    headers: { ...HEADERS, AccessKey: accessKey, Token: token.data.Result },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new ProviderError(`URA carpark rates responded ${response.status}`);
  const body = responseSchema.parse(await response.json());
  if (body.Status !== 'Success') throw new ProviderError(`URA carpark rates status ${body.Status}`);
  return body.Result;
}
