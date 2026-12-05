/**
 * Records carpark rates from LTA OneMotoring's parking-rate pages into data/mall-rates.json.
 * See docs/decisions/007-onemotoring-mall-rates.md. Waits 1 second between pages, as the site's
 * robots.txt asks.
 *
 * Run: npm run data:mall-rates
 */
import { writeFileSync } from 'node:fs';
import { parseRatePage, ratePageUrl } from '../src/server/providers/onemotoring';
import type { MallRates } from '../src/shared/domain/mall-rates';
import { toSgTimestamp } from '../src/shared/domain/sg-time';

/** 8 pages today. A cap stops a changed site from looping forever. */
const MAX_PAGES = 15;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const carparks: MallRates[] = [];
const seenPages = new Set<string>();
for (let page = 1; page <= MAX_PAGES; page++) {
  if (page > 1) await sleep(1000);
  const url = ratePageUrl(page);
  const response = await fetch(url);
  if (!response.ok) break;
  const rows = parseRatePage(await response.text(), url);
  // Past the last page the site serves page 1 again.
  const fingerprint = rows.map((row) => row.name).join('|');
  if (seenPages.has(fingerprint)) break;
  seenPages.add(fingerprint);
  carparks.push(...rows);
  console.log(`Page ${page}: ${rows.length} carparks`);
}
if (carparks.length === 0) throw new Error('No rates found: has the OneMotoring page layout changed?');

const recordedAt = toSgTimestamp(new Date()).slice(0, 10);
writeFileSync(
  'data/mall-rates.json',
  `${JSON.stringify({ source: 'LTA OneMotoring', recordedAt, carparks }, null, 2)}\n`,
);
console.log(`Recorded ${carparks.length} carpark rates`);
