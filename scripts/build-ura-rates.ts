/**
 * Records car rates for URA public carparks from the URA Data Service into data/ura-rates.json.
 * Needs URA_ACCESS_KEY in .env. See docs/decisions/007-ura-carpark-rates.md.
 *
 * Run: npm run data:ura-rates
 */
import { writeFileSync } from 'node:fs';
import { fetchUraRates } from '../src/server/providers/ura';
import { toSgTimestamp } from '../src/shared/domain/sg-time';

try {
  process.loadEnvFile('.env');
} catch {
  // .env is optional when the key comes from the environment.
}
const accessKey = process.env.URA_ACCESS_KEY;
if (!accessKey) throw new Error('Set URA_ACCESS_KEY in .env first.');

const carparks = await fetchUraRates(accessKey);
const count = Object.keys(carparks).length;
if (count === 0) throw new Error('URA returned no car rates: has the feed changed?');

const recordedAt = toSgTimestamp(new Date()).slice(0, 10);
writeFileSync(
  'data/ura-rates.json',
  `${JSON.stringify({ source: 'URA Data Service', recordedAt, carparks })}\n`,
);
console.log(`Recorded car rates for ${count} URA carparks`);
