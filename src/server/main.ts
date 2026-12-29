import { createApp, type Providers } from './app.js';
import {
  loadCarparks,
  loadMallRates,
  loadSiteCarparks,
  loadUraCarparks,
  loadUraRates,
} from './carpark-data.js';
import { loadEnv } from './env.js';
import { fetchDataGovAvailability } from './providers/datagov.js';
import { createFixtureProviders } from './providers/fixtures.js';
import { fetchLtaCarparks } from './providers/lta.js';
import { createOneMap } from './providers/onemap.js';
import { createMemoryStore, createStore } from './store.js';

/** Wires real dependencies from environment variables. Used by Vercel (api/index.ts) and local dev. */
export function createProductionApp() {
  const env = loadEnv();
  const carparks = loadCarparks();
  const uraRates = loadUraRates();
  const uraCarparks = loadUraCarparks();
  const mallRates = loadMallRates();
  const siteCarparks = loadSiteCarparks();

  if (env.PROVIDER_MODE === 'fixture') {
    // Fixture mode never touches a real Redis, even if credentials are present.
    return createApp({
      store: createMemoryStore(),
      carparks,
      uraRates,
      uraCarparks,
      mallRates,
      siteCarparks,
      providers: createFixtureProviders(),
    });
  }

  const store = createStore(env);
  const oneMap = createOneMap(env, store);
  const ltaKey = env.LTA_ACCOUNT_KEY;
  if (!ltaKey) console.warn('LTA_ACCOUNT_KEY not set: no malls, and no live lots for URA carparks.');
  const providers: Providers = {
    fetchLots: () => fetchDataGovAvailability(env.DATA_GOV_SG_API_KEY),
    fetchLotsAt: (at) => fetchDataGovAvailability(env.DATA_GOV_SG_API_KEY, at),
    fetchOtherCarparks: ltaKey ? () => fetchLtaCarparks(ltaKey) : undefined,
    search: oneMap.search,
    reverse: oneMap.reverse,
  };
  return createApp({ store, carparks, uraRates, uraCarparks, mallRates, siteCarparks, providers });
}
