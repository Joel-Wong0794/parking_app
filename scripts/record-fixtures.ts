/**
 * Records a fresh live availability response into data/fixtures/availability.json for offline dev and
 * tests. data/fixtures/places.json is hand-written sample geocoding data.
 *
 * Run: npm run data:fixtures
 */
import { writeFileSync } from 'node:fs';
import { availabilityResponseSchema } from '../src/server/providers/datagov';

const response = await fetch('https://api.data.gov.sg/v1/transport/carpark-availability');
if (!response.ok) throw new Error(`data.gov.sg responded ${response.status}`);
const body = availabilityResponseSchema.parse(await response.json());
writeFileSync('data/fixtures/availability.json', JSON.stringify(body));
console.log(`Recorded ${body.items[0]!.carpark_data.length} availability records`);
