import type { Page } from '@playwright/test';
import type { CarparkResult, CarparksResponse, TrendsResponse } from '../src/shared/api-schemas';

/** A Wednesday morning that is not a public holiday: HDB parking is S$0.60 per half hour. */
export const NOW = '2026-12-09T10:00:00+08:00';
const COUNTED_AT = '2026-12-09T09:59:00';

/** Where the mocked searches are centred. Not near a real carpark: every carpark comes from the mock. */
export const PLACE = { lat: 1.35, lng: 103.85 };
export const PLACE_URL = `/?to=Test+Place&lat=${PLACE.lat}&lng=${PLACE.lng}`;

export type MockCarpark = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  distanceM: number;
  available: number;
  total?: number;
  /** Lots free 30 minutes ago. */
  before?: number;
  mall?: boolean;
  /** OneMotoring text for a mall, such as "Daily: $3.00 per entry"; omitted means no known price. */
  rate?: string;
};

function toResult(carpark: MockCarpark): CarparkResult {
  const { id, name, lat, lng, distanceM, available, total = 500, mall, rate } = carpark;
  if (mall) {
    return {
      source: 'lta',
      agency: 'LTA',
      id,
      name,
      area: 'Test',
      lat,
      lng,
      distanceM,
      lots: { available, total: null, updatedAt: COUNTED_AT },
      carLots: null,
      uraRates: null,
      rates: {
        name,
        pageUrl: 'https://onemotoring.lta.gov.sg/',
        weekday: rate ?? 'Ask at the counter',
        weekdayEvening: '-',
        saturday: 'Same as weekdays',
        sunday: 'Same as weekdays',
      },
    };
  }
  return {
    source: 'hdb',
    id,
    address: name,
    lat,
    lng,
    distanceM,
    type: 'MULTI-STOREY CAR PARK',
    system: 'ELECTRONIC PARKING',
    shortTerm: 'WHOLE DAY',
    freeParking: 'NO',
    nightParking: true,
    decks: 5,
    gantryHeight: 2.1,
    basement: false,
    lots: { available, total, updatedAt: COUNTED_AT },
  };
}

type Trends = 'ok' | 'fail' | { delayMs: number };

/** Answers the carpark and trend requests with fixed carparks at a fixed time. Call before `goto`. */
export async function mockCarparks(
  page: Page,
  options: {
    /** A function is asked again on every request, so a test can change the figures. */
    carparks: MockCarpark[] | (() => MockCarpark[]);
    /** A function is asked on every request. */
    trends?: Trends | (() => Trends);
    stale?: boolean;
    /** Asked on every request; anything but 200 fails it. */
    status?: () => number;
  },
): Promise<void> {
  const { stale = false, status = () => 200 } = options;
  const current = () => (typeof options.carparks === 'function' ? options.carparks() : options.carparks);
  await page.clock.setFixedTime(NOW);
  await page.route('**/api/carparks?*', (route) => {
    if (status() !== 200) return route.fulfill({ status: status(), json: { error: 'Unavailable' } });
    const body: CarparksResponse = {
      carparks: current().map(toResult),
      availability: { fetchedAt: new Date(NOW).toISOString(), stale },
    };
    return route.fulfill({ json: body });
  });
  await page.route('**/api/trends?*', async (route) => {
    const trends = typeof options.trends === 'function' ? options.trends() : (options.trends ?? 'ok');
    if (trends === 'fail') return route.fulfill({ status: 502, json: { error: 'Unavailable' } });
    if (trends !== 'ok') await new Promise((resolve) => setTimeout(resolve, trends.delayMs));
    const body: TrendsResponse = {
      slots: [30, 20, 10, 0].map((ago) => new Date(Date.parse(NOW) - ago * 60_000).toISOString()),
      lots: Object.fromEntries(
        current().map(({ id, available, before = available }) => [
          id,
          [before, before, available, available],
        ]),
      ),
    };
    return route.fulfill({ json: body });
  });
}
