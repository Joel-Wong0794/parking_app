import { createApp, type Providers } from './app.js';
import { loadCarparks } from './carpark-data.js';
import { loadEnv } from './env.js';
import { fetchDataGovAvailability } from './providers/datagov.js';
import { createFixtureProviders } from './providers/fixtures.js';
import { createOneMap } from './providers/onemap.js';
import { createMemoryStore, createStore } from './store.js';

/** Wires real dependencies from environment variables. Used by Vercel (api/index.ts) and local dev. */
export function createProductionApp() {
  const env = loadEnv();
  const carparks = loadCarparks();

  if (env.PROVIDER_MODE === 'fixture') {
    // Fixture mode never touches a real Redis, even if credentials are present.
    return createApp({ store: createMemoryStore(), carparks, providers: createFixtureProviders() });
  }

  const store = createStore(env);
  const oneMap = createOneMap(env, store);
  const providers: Providers = {
    fetchLots: () => fetchDataGovAvailability(env.DATA_GOV_SG_API_KEY),
    search: oneMap.search,
    reverse: oneMap.reverse,
  };
  return createApp({ store, carparks, providers });
}
