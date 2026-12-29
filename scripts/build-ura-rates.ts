/**
 * Records URA public carparks from the URA Data Service: car rates into data/ura-rates.json, and names,
 * locations and lot totals into data/ura-carparks.json. Needs URA_ACCESS_KEY in .env.
 * See docs/decisions/007-ura-carpark-rates.md.
 *
 * Run: npm run data:ura-rates
 */
import { writeFileSync } from 'node:fs';
import { fetchUraRecords, parseUraCarparks, parseUraRates } from '../src/server/providers/ura';
import { toSgTimestamp } from '../src/shared/domain/sg-time';
import { svy21ToLatLng } from './svy21';

try {
  process.loadEnvFile('.env');
} catch {
  // .env is optional when the key comes from the environment.
}
const accessKey = process.env.URA_ACCESS_KEY;
if (!accessKey) throw new Error('Set URA_ACCESS_KEY in .env first.');

const records = await fetchUraRecords(accessKey);
const carparks = parseUraRates(records);
const count = Object.keys(carparks).length;
if (count === 0) throw new Error('URA returned no car rates: has the feed changed?');

const recordedAt = toSgTimestamp(new Date()).slice(0, 10);
writeFileSync(
  'data/ura-rates.json',
  `${JSON.stringify({ source: 'URA Data Service', recordedAt, carparks })}\n`,
);

// One carpark per line keeps the diff of a refresh readable.
const located = parseUraCarparks(records, svy21ToLatLng)
  .filter((carpark) => carparks[carpark.id.slice('URA-'.length)])
  .sort((a, b) => (a.id < b.id ? -1 : 1));
const lines = located.map((carpark) => `    ${JSON.stringify(carpark)}`).join(',\n');
writeFileSync(
  'data/ura-carparks.json',
  `{\n  "source": "URA Data Service",\n  "recordedAt": "${recordedAt}",\n  "carparks": [\n${lines}\n  ]\n}\n`,
);
console.log(`Recorded car rates for ${count} URA carparks, ${located.length} with a location`);
