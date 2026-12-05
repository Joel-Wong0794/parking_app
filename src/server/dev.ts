/** Local development API server. In production, Vercel runs api/index.ts instead. */
import { serve } from '@hono/node-server';
import { createProductionApp } from './main.js';

try {
  process.loadEnvFile('.env');
} catch {
  // .env is optional; without it the app uses defaults (live data, no OneMap search).
}
if (process.argv.includes('--fixture')) process.env.PROVIDER_MODE = 'fixture';

const app = createProductionApp();
// Not PORT: launchers set PORT for the web server, and the Vite proxy expects the API on 8787.
const port = Number(process.env.API_PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => {
  console.log(`API on http://localhost:${port}/api (mode: ${process.env.PROVIDER_MODE ?? 'live'})`);
});
