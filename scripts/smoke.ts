/**
 * Post-deploy smoke test. Checks that a deployed Parkwise (preview or production) actually works end to end:
 * the app shell loads, the API is up, live availability arrives and matches the API contract.
 *
 *   npm run smoke -- https://your-deployment.vercel.app
 *
 * Set VERCEL_AUTOMATION_BYPASS_SECRET to test previews protected by Vercel Authentication.
 * Exits non-zero on any hard failure. Warnings (e.g. address search not configured) do not fail the run.
 */
import { carparksResponseSchema, geocodeResponseSchema } from '../src/shared/api-schemas.js';

const baseUrl = (process.argv[2] ?? process.env.SMOKE_URL ?? '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(baseUrl)) {
  console.error('Usage: npm run smoke -- <deployment URL>');
  process.exit(2);
}

const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const headers: Record<string, string> = bypass ? { 'x-vercel-protection-bypass': bypass } : {};

const failures: string[] = [];
const warnings: string[] = [];

/** Retries network errors and 5xx a few times: a fresh deployment's first request can be a cold start. */
async function get(path: string): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 4; attempt++) {
    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
      continue;
    }
    const location = response.headers.get('location') ?? '';
    if (response.status === 401 || location.includes('vercel.com/sso')) {
      throw new Error(
        'deployment is protected by Vercel Authentication; set VERCEL_AUTOMATION_BYPASS_SECRET to test it',
      );
    }
    if (response.status < 500 || attempt === 4) return response;
    lastError = new Error(`HTTP ${response.status}`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
  }
  throw lastError;
}

async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
    console.log(`  ok    ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    console.log(`  FAIL  ${name}`);
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

console.log(`Smoke testing ${baseUrl}`);

await check('app shell loads', async () => {
  const response = await get('/');
  assert(response.status === 200, `GET / responded ${response.status}`);
  const html = await response.text();
  assert(html.includes('<div id="root">'), 'page has no #root element');
  assert(html.includes('<title>Parkwise</title>'), 'page title is not Parkwise');
});

await check('PWA manifest is served', async () => {
  const response = await get('/manifest.webmanifest');
  assert(response.status === 200, `manifest responded ${response.status}`);
  const manifest = (await response.json()) as { name?: string };
  assert(manifest.name === 'Parkwise', `manifest name is ${manifest.name}`);
});

await check('API health', async () => {
  const response = await get('/api/health');
  assert(response.status === 200, `health responded ${response.status}`);
  assert(((await response.json()) as { ok?: boolean }).ok === true, 'health did not return ok');
});

await check('live carpark availability (Ang Mo Kio Hub, 1 km)', async () => {
  const response = await get('/api/carparks?lat=1.3693&lng=103.8484&radius=1000');
  assert(response.status === 200, `carparks responded ${response.status}`);
  assert(response.headers.get('cache-control')?.includes('no-store'), 'live data must not be cached');
  const body = carparksResponseSchema.parse(await response.json());
  assert(body.carparks.length >= 5, `only ${body.carparks.length} carparks returned`);
  const withLots = body.carparks.filter((c) => c.lots !== null).length;
  assert(withLots > 0, 'no carpark has live lots: data.gov.sg data is not reaching the app');
  if (body.availability.stale) warnings.push('availability is marked stale (data.gov.sg may be slow)');
});

await check('invalid requests are rejected', async () => {
  const response = await get('/api/carparks?lat=51.5&lng=-0.12');
  assert(response.status === 400, `out-of-Singapore query responded ${response.status}, expected 400`);
});

await check('address search', async () => {
  const response = await get('/api/geocode?q=bishan');
  if (response.status === 503) {
    warnings.push('address search is not configured (set the OneMap token in Vercel)');
    return;
  }
  assert(response.status === 200, `geocode responded ${response.status}`);
  const body = geocodeResponseSchema.parse(await response.json());
  assert(body.results.length > 0, 'OneMap returned no results for "bishan"');
});

for (const warning of warnings) console.log(`::warning::${warning}`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`::error::${failure}`);
  process.exit(1);
}
console.log('All smoke checks passed.');
