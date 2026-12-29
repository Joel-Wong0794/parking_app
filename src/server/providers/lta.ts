import { z } from 'zod';
import type { OtherCarpark } from '../../shared/domain/carpark.js';
import { isInSingapore } from '../../shared/domain/geo.js';
import { toSgTimestamp } from '../../shared/domain/sg-time.js';
import { ProviderError } from './errors.js';
import { tidyUraName } from './ura.js';

const AVAILABILITY_URL = 'https://datamall2.mytransport.sg/ltaodataservice/CarParkAvailabilityv2';
/** DataMall returns at most 500 records per call; `$skip` pages through the rest. */
const PAGE_SIZE = 500;
/** About 2,000–3,000 records today. A cap stops a misbehaving feed from looping forever. */
const MAX_PAGES = 20;

// Field names from the DataMall API User Guide (CarParkAvailabilityv2). Re-check against a live
// response with `npm run data:fixtures` whenever the feed changes.
const recordSchema = z.object({
  CarParkID: z.coerce.string(),
  Area: z
    .string()
    .nullish()
    .transform((value) => value ?? ''),
  Development: z.string(),
  /** "lat lng" separated by a space. */
  Location: z
    .string()
    .nullish()
    .transform((value) => value ?? ''),
  AvailableLots: z.coerce.number(),
  /** C = cars, H = heavy vehicles, Y = motorcycles. */
  LotType: z.string(),
  /** HDB, LTA or URA. */
  Agency: z.string(),
});
export const ltaPageSchema = z.object({ value: z.array(recordSchema) });
export type LtaRecord = z.input<typeof recordSchema>;

/**
 * Keeps car lots of LTA (malls and developments) and URA carparks. HDB records are skipped: data.gov.sg
 * gives HDB counts with totals. DataMall gives no time per record, so `updatedAt` is the fetch time.
 */
export function parseLtaCarparks(records: readonly LtaRecord[], updatedAt: string): OtherCarpark[] {
  const carparks = new Map<string, OtherCarpark>();
  for (const raw of records) {
    const parsed = recordSchema.safeParse(raw);
    if (!parsed.success) continue;
    const record = parsed.data;
    if (record.LotType !== 'C') continue;
    if (record.Agency !== 'LTA' && record.Agency !== 'URA') continue;
    const [lat, lng] = record.Location.trim().split(/\s+/).map(Number);
    if (lat === undefined || lng === undefined || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (!isInSingapore({ lat, lng })) continue;
    if (!Number.isInteger(record.AvailableLots) || record.AvailableLots < 0) continue;

    const id = `${record.Agency}-${record.CarParkID.trim()}`;
    if (carparks.has(id)) continue;
    carparks.set(id, {
      id,
      name: record.Agency === 'URA' ? tidyUraName(record.Development) : record.Development.trim(),
      area: record.Area.trim(),
      agency: record.Agency,
      lat,
      lng,
      lots: { available: record.AvailableLots, total: null, updatedAt },
    });
  }
  return [...carparks.values()];
}

/** Fetches every page of the raw feed. Used by the provider and by `npm run data:fixtures`. */
export async function fetchLtaRecords(accountKey: string): Promise<LtaRecord[]> {
  const records: LtaRecord[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const response = await fetch(`${AVAILABILITY_URL}?$skip=${page * PAGE_SIZE}`, {
      headers: { AccountKey: accountKey, accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new ProviderError(`LTA DataMall responded ${response.status}`);
    const { value } = ltaPageSchema.parse(await response.json());
    records.push(...value);
    if (value.length < PAGE_SIZE) return records;
  }
  throw new ProviderError(`LTA DataMall returned more than ${MAX_PAGES} pages`);
}

export async function fetchLtaCarparks(accountKey: string, now = new Date()): Promise<OtherCarpark[]> {
  return parseLtaCarparks(await fetchLtaRecords(accountKey), toSgTimestamp(now));
}
