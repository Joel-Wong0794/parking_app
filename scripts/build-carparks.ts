/**
 * Downloads the HDB Carpark Information dataset, converts SVY21 coordinates to latitude/longitude,
 * validates every record and writes data/carparks.json (one carpark per line for readable diffs).
 *
 * Run: npm run data:carparks
 */
import { writeFileSync } from 'node:fs';
import { z } from 'zod';
import type { CarparkInfo } from '../src/shared/domain/carpark';
import { isInSingapore } from '../src/shared/domain/geo';
import { svy21ToLatLng } from './svy21';

const DATASET_ID = 'd_23f946fa557947f93a8043bbef41dd09';
const BASE_URL = 'https://data.gov.sg';
const OUTPUT = 'data/carparks.json';

const pageSchema = z.object({
  success: z.literal(true),
  result: z.object({
    total: z.number(),
    records: z.array(z.unknown()),
    _links: z.object({ next: z.string().optional() }),
  }),
});

const recordSchema = z.object({
  car_park_no: z.string().min(1),
  address: z.string().min(1),
  x_coord: z.coerce.number(),
  y_coord: z.coerce.number(),
  car_park_type: z.string(),
  type_of_parking_system: z.string(),
  short_term_parking: z.string(),
  free_parking: z.string(),
  night_parking: z.enum(['YES', 'NO']),
  car_park_decks: z.coerce.number(),
  gantry_height: z.coerce.number(),
  car_park_basement: z.enum(['Y', 'N']),
});

async function fetchAllRecords(): Promise<unknown[]> {
  const headers: Record<string, string> = {};
  if (process.env.DATA_GOV_SG_API_KEY) headers['x-api-key'] = process.env.DATA_GOV_SG_API_KEY;

  const records: unknown[] = [];
  let path: string | undefined = `/api/action/datastore_search?resource_id=${DATASET_ID}&limit=1000`;
  let total = 0;
  while (path) {
    const res = await fetch(BASE_URL + path, { headers });
    if (!res.ok) throw new Error(`data.gov.sg responded ${res.status} for ${path}`);
    const page = pageSchema.parse(await res.json());
    total = page.result.total;
    records.push(...page.result.records);
    path = page.result.records.length > 0 && records.length < total ? page.result._links.next : undefined;
  }
  if (records.length !== total) throw new Error(`Expected ${total} records, got ${records.length}`);
  return records;
}

function toCarpark(raw: z.infer<typeof recordSchema>): CarparkInfo {
  const { lat, lng } = svy21ToLatLng(raw.x_coord, raw.y_coord);
  return {
    id: raw.car_park_no,
    address: raw.address.trim(),
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    type: raw.car_park_type,
    system: raw.type_of_parking_system,
    shortTerm: raw.short_term_parking,
    freeParking: raw.free_parking,
    nightParking: raw.night_parking === 'YES',
    decks: raw.car_park_decks,
    gantryHeight: raw.gantry_height > 0 ? raw.gantry_height : null,
    basement: raw.car_park_basement === 'Y',
  };
}

const raw = await fetchAllRecords();
const carparks: CarparkInfo[] = [];
const invalid: string[] = [];
const outside: string[] = [];

for (const item of raw) {
  const parsed = recordSchema.safeParse(item);
  if (!parsed.success) {
    invalid.push(JSON.stringify(item).slice(0, 120));
    continue;
  }
  const carpark = toCarpark(parsed.data);
  if (isInSingapore(carpark)) carparks.push(carpark);
  else outside.push(carpark.id);
}

carparks.sort((a, b) => a.id.localeCompare(b.id));

const header = JSON.stringify({
  source: `https://data.gov.sg/datasets/${DATASET_ID}/view`,
  retrievedAt: new Date().toISOString(),
  count: carparks.length,
});
const body = carparks.map((c) => '    ' + JSON.stringify(c)).join(',\n');
writeFileSync(OUTPUT, `${header.slice(0, -1)},\n  "carparks": [\n${body}\n  ]\n}\n`);

console.log(`Wrote ${carparks.length} carparks to ${OUTPUT}`);
console.log(`Dropped ${invalid.length} invalid records, ${outside.length} outside Singapore bounds`);
if (invalid.length) console.log('Invalid samples:', invalid.slice(0, 5));
if (outside.length) console.log('Outside bounds:', outside);
