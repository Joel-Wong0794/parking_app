/**
 * Records fresh live responses into data/fixtures for offline dev and tests:
 * - availability.json from data.gov.sg (no key needed)
 * - lta-availability.json from LTA DataMall (needs LTA_ACCOUNT_KEY in .env; skipped without it)
 * data/fixtures/places.json is hand-written sample geocoding data.
 *
 * Run: npm run data:fixtures
 */
import { writeFileSync } from 'node:fs';
import { availabilityResponseSchema } from '../src/server/providers/datagov';
import { fetchLtaRecords, parseLtaCarparks } from '../src/server/providers/lta';

try {
  process.loadEnvFile('.env');
} catch {
  // .env is optional.
}

const response = await fetch('https://api.data.gov.sg/v1/transport/carpark-availability');
if (!response.ok) throw new Error(`data.gov.sg responded ${response.status}`);
const body = availabilityResponseSchema.parse(await response.json());
writeFileSync('data/fixtures/availability.json', JSON.stringify(body));
console.log(`Recorded ${body.items[0]!.carpark_data.length} availability records`);

const ltaKey = process.env.LTA_ACCOUNT_KEY;
if (ltaKey) {
  const records = await fetchLtaRecords(ltaKey);
  writeFileSync('data/fixtures/lta-availability.json', JSON.stringify({ value: records }));
  const kept = parseLtaCarparks(records, '').length;
  console.log(`Recorded ${records.length} LTA DataMall records (${kept} LTA/URA car carparks kept)`);
} else {
  console.log('Skipped LTA DataMall: set LTA_ACCOUNT_KEY in .env to record it');
}
