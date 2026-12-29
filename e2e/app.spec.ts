import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mockCarparks, PLACE, PLACE_URL } from './carpark-mocks';

// Runs against `npm run dev:fixture`: recorded availability and sample places, no accounts needed.
// A fixed Monday 10:00 am start makes prices deterministic (standard rate S$0.60 per 30 minutes).
const AMK_HUB = '/?to=Ang+Mo+Kio+Hub&lat=1.3693&lng=103.8484&start=2026-12-07T10:00';

async function expectNoSeriousA11yViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

/** Phones open on the map; most tests read the list. */
const openList = (page: Page) => page.getByRole('button', { name: 'List', exact: true }).click();

test('a hospital carpark with no live count leads its own search and shows a price', async ({ page }) => {
  await page.goto('/?to=National+Cancer+Centre+Singapore&lat=1.2812&lng=103.8378&h=2&start=2026-12-07T10:00');
  await openList(page);
  const nccs = page.getByRole('article', { name: 'National Cancer Centre Singapore' });
  await expect(nccs).toContainText('At your destination');
  await expect(nccs).toContainText('No live count');
  await expect(nccs).toContainText('S$4.80');
  // Its neighbour is in the main list too, not folded away under "Unavailable".
  await expect(page.getByRole('article', { name: 'National Heart Centre Singapore' })).toBeVisible();
  // Carpark G is staff only on a Monday morning.
  await page.getByText(/^Unavailable \(/).click();
  await expect(page.getByRole('article', { name: 'SGH Carpark G' })).toContainText(
    'No public entry at this time',
  );
  await nccs.getByRole('button', { name: 'Details' }).click();
  await expect(nccs.getByRole('link', { name: "See rates on the operator's page" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('a URA carpark missing from the live feed is listed with its price', async ({ page }) => {
  await page.goto('/?to=Amoy+Street&lat=1.2812&lng=103.8472&h=2&start=2026-12-07T10:00');
  await openList(page);
  const amoy = page.getByRole('article', { name: /Amoy St$/ });
  await expect(amoy).toContainText('No live count');
  await expect(amoy).toContainText(/S\$\d/);
  await amoy.getByRole('button', { name: 'Details' }).click();
  await expect(amoy).toContainText('Total car lots');
  await expect(amoy).toContainText('No live lot count. Rates from the URA Data Service.');
  await expectNoSeriousA11yViolations(page);
});

test('first visit opens the map, and the list shows the intro, without asking for location', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const counter = window as unknown as { geoCalls: number };
    counter.geoCalls = 0;
    const original = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
    navigator.geolocation.getCurrentPosition = (...args) => {
      counter.geoCalls++;
      return original(...args);
    };
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Map', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('link', { name: 'OneMap' })).toBeVisible();
  await openList(page);
  await expect(page.getByText("Enter where you're going to see nearby carparks.")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { geoCalls: number }).geoCalls)).toBe(0);
  await expectNoSeriousA11yViolations(page);
});

test('a quick pick shows ranked carparks with price, lots, status and walk', async ({ page }) => {
  // A weekday afternoon: on Sundays and public holidays HDB free-parking rules make prices differ, so the
  // shared-price line below would not appear.
  await page.goto('/?start=2030-03-05T14:00');
  await openList(page);
  await page.getByRole('button', { name: 'Ang Mo Kio Hub' }).click();

  await expect(page.getByText(/\d+ carparks within 1 km/)).toBeVisible();
  const first = page.getByRole('article').first();
  await expect(first).toContainText('#1');
  // HDB prices are flat, so the shared price is stated once in the count line, not on every card.
  await expect(page.getByText(/\d+ carparks within 1 km · all (S\$\d+\.\d{2}|free) for 1h/)).toBeVisible();
  await expect(first).toContainText(/lots free \/ \d+/);
  await expect(first).toContainText('approx. walk');
  await expect(first).toContainText(/Plenty|Limited|Almost full/);
  await expect(first.getByRole('link', { name: 'Navigate with Google Maps' })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=1\.\d+,103\.\d+$/,
  );
  await expectNoSeriousA11yViolations(page);
});

test('parking time starts at 1h, changes to 4h in one tap, and survives a reload', async ({ page }) => {
  await page.goto(AMK_HUB);
  await openList(page);
  const count = page.getByText(/carparks within 1 km/);
  await expect(page.getByRole('button', { name: '1h', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(count).toContainText('all S$1.20 for 1h');

  await page.getByRole('group', { name: 'Parking time' }).getByText('4h', { exact: true }).click();
  await expect(count).toContainText('all S$4.80 for 4h');

  await page.reload();
  await openList(page);
  await expect(count).toContainText('all S$4.80 for 4h');
  await expect(page.getByRole('button', { name: '4h', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('"Free parking only" with no free carparks names the filter and can show the rest', async ({ page }) => {
  // Monday 10:00 am: no HDB carpark is free, so the filter removes every result.
  await page.goto(`${AMK_HUB}&free=1`);
  await openList(page);

  await expect(page.getByText('No free carparks within 1 km for this visit.')).toBeVisible();
  await expect(page.getByText(/No carparks found/)).toHaveCount(0);
  await page.getByRole('button', { name: /^Show all \d+ carparks$/ }).click();

  await expect(page.getByText(/\d+ carparks within 1 km/)).toBeVisible();
  await expect(page).not.toHaveURL(/free=1/);
});

test('"Hide full" keeps carparks with no free lots out of the main list', async ({ page }) => {
  await page.goto(AMK_HUB);
  await openList(page);
  await expect(page.getByRole('article').first()).toBeVisible();
  // Everything outside the collapsed "Unavailable" group is the main list.
  await expect(page.locator('article:not(details article) [data-status="full"]')).toHaveCount(0);
});

test('details open in place and Escape returns focus to the toggle', async ({ page }) => {
  await page.goto(AMK_HUB);
  await openList(page);
  const card = page.getByRole('article').first();
  const toggle = card.getByRole('button', { name: 'Details' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(card.getByText('Carpark number')).toBeVisible();
  await expect(card.getByText('Price is an estimate based on standard HDB rates.')).toBeVisible();
  await card.getByRole('link', { name: 'Open in Waze' }).focus();
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
});

test('HDB cards show how lots free moved over the past 30 minutes, with a chart in Details', async ({
  page,
}) => {
  await page.goto(AMK_HUB);
  await openList(page);
  // The fixture server makes up past counts: each carpark drifts by a fixed amount per 10 minutes.
  const card = page
    .getByRole('article')
    .filter({ hasText: /[↑↓] \d+ in 30 min/ })
    .first();
  await expect(card).toBeVisible();
  await expect(card.getByText(/\d+ (fewer|more) lots free than 30 minutes ago/)).toBeAttached();
  await card.getByRole('button', { name: 'Details' }).click();
  await expect(card.getByText('Last 30 min')).toBeVisible();
  await expect(card.getByText(/\d+ → \d+ lots free/)).toBeVisible();
});

test('the map uses OneMap tiles only, and a pin shows its card over the map', async ({ page }) => {
  const tileHosts = new Set<string>();
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && request.url().endsWith('.png')) {
      tileHosts.add(new URL(request.url()).host);
    }
  });
  const near = (n: number, name: string, dLat: number, dLng: number) => ({
    id: `T${n}`,
    name,
    lat: PLACE.lat + dLat,
    lng: PLACE.lng + dLng,
    distanceM: 100 + n * 80,
    available: 200,
  });
  await mockCarparks(page, {
    carparks: [
      near(1, 'FIRST ROAD', 0.001, 0.001),
      near(2, 'SECOND ROAD', 0, 0.002),
      near(3, 'THIRD ROAD', -0.001, 0),
      near(4, 'FOURTH ROAD', 0.002, -0.001),
    ],
  });
  await page.goto(PLACE_URL);
  await expect(page.getByRole('link', { name: 'OneMap' })).toBeVisible();

  // Outside the first three, whose cards are the suggested picks.
  const name = 'Fourth Road';
  const pin = page.locator(`.leaflet-marker-icon[title^="${name}:"]`);
  await pin.click();
  const floating = page.getByRole('region', { name: 'Selected carpark' });
  await expect(floating.getByRole('heading', { name })).toBeVisible();
  await expect(floating.getByRole('link', { name: 'Navigate with Google Maps' })).toBeVisible();
  // It stays on the map; the list has the same carpark selected.
  await expect(page.getByRole('button', { name: 'Map', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await floating.getByRole('button', { name: 'Close' }).click();
  await expect(floating).toHaveCount(0);

  await pin.click();
  await openList(page);
  await expect(page.locator('article[data-selected]')).toContainText(name);
  expect([...tileHosts].filter((host) => host !== 'www.onemap.gov.sg')).toEqual([]);
});

test('clicking a list card selects its carpark on the map', async ({ page }) => {
  await page.goto(AMK_HUB);
  await openList(page);
  // Outside the first three, whose cards are in the strip over the map.
  const card = page.getByRole('region', { name: 'Results' }).locator('article').nth(3);
  await card.getByText('approx. walk').click();
  await expect(card).toHaveAttribute('data-selected', 'true');
  const name = await card.locator('h3').evaluate((h) => h.lastChild!.textContent!);
  // A click on the card's own buttons does not select it.
  const other = page.getByRole('region', { name: 'Results' }).locator('article').nth(2);
  await other.getByRole('button', { name: 'Details' }).click();
  await expect(other).not.toHaveAttribute('data-selected');

  await page.getByRole('button', { name: 'Map', exact: true }).click();
  const floating = page.getByRole('region', { name: 'Selected carpark' });
  await expect(floating.getByRole('heading', { name })).toBeVisible();
  await expect(page.locator(`.leaflet-marker-icon[title^="${name}:"] .pw-pin[data-selected]`)).toHaveCount(1);
});

test('searching a place keeps its own carpark in the first three and selects the first pick', async ({
  page,
}) => {
  await page.goto('/?start=2030-03-05T14:00');
  await page.getByRole('combobox').fill('toa payoh');
  await page.getByRole('option', { name: /Toa Payoh Hub/ }).click();
  // On the map, its carpark is one of the suggested three, and the strip starts at the first.
  const strip = page.getByRole('region', { name: 'Suggested carparks' });
  await expect(strip.getByRole('article').filter({ hasText: 'At your destination' })).toContainText(
    '190 Toa Payoh Central',
  );
  await expect(page.getByText('1 of 3')).toBeVisible();
  // Picking the same place again is a new search: it starts at the first pick again.
  await page.getByRole('button', { name: 'Next carpark' }).click();
  await expect(page.getByText('2 of 3')).toBeVisible();
  await page.getByRole('combobox').fill('toa payoh');
  await page.getByRole('option', { name: /Toa Payoh Hub/ }).click();
  await expect(page.getByText('1 of 3')).toBeVisible();

  await openList(page);
  // Blk 190 Toa Payoh Central MSCP is about 70 m from the hub. It is always among the first three.
  const cards = page.getByRole('article');
  const own = cards.filter({ hasText: 'At your destination' });
  await expect(own).toContainText('190 Toa Payoh Central');
  const labelled = await cards.evaluateAll(
    (all) => all.slice(0, 3).filter((card) => card.textContent!.includes('At your destination')).length,
  );
  expect(labelled).toBe(1);
  await expect(cards.first()).toContainText('#1');
  await expect(cards.first()).toHaveAttribute('data-selected', 'true');
});

test('before any search, zooming the map in offers to show carparks in that area', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Zoom in to show carparks here' })).toBeDisabled();
  const showArea = page.getByRole('button', { name: 'Show carparks in this area' });
  // Leaflet ignores clicks while a zoom animation runs, so zoom one step at a time until the area is small enough.
  await expect(async () => {
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(showArea).toBeEnabled({ timeout: 1000 });
  }).toPass();
  await showArea.click();
  await openList(page);
  await expect(page.getByText('Showing every carpark in the map area you chose.')).toBeVisible();
  await expect(page.getByRole('combobox', { name: /Search address/ })).toHaveValue('Map area');
});

test('search suggestions sit above the map, including its zoom buttons', async ({ page }) => {
  await page.goto('/');
  // Three fixture places match, enough for the list to reach the zoom buttons.
  await page.getByRole('combobox').fill('mrt station');
  await expect(page.getByRole('option')).toHaveCount(3);
  const list = await page.getByRole('listbox').boundingBox();
  const zoomIn = await page.getByRole('button', { name: 'Zoom in', exact: true }).boundingBox();
  const point = { x: zoomIn!.x + zoomIn!.width / 2, y: zoomIn!.y + zoomIn!.height / 2 };
  expect(point.y).toBeLessThan(list!.y + list!.height);
  const onTop = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="listbox"]') !== null,
    point,
  );
  expect(onTop).toBe(true);
});

// Compare with clientWidth, not innerWidth: on phones innerWidth grows to fit overflowing content, so an
// innerWidth check can never fail.
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('no horizontal page overflow on phones', async ({ page }) => {
  await page.goto(AMK_HUB);
  await openList(page);
  await expect(page.getByRole('article').first()).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('the Filters sheet fits the screen, including the date and time picker', async ({ page }) => {
  await page.goto(AMK_HUB); // a scheduled start shows the date and time picker
  await page.getByRole('button', { name: /Filters/ }).click();
  await expect(page.getByLabel('Date and time (Singapore)')).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const sheet = await page.getByRole('dialog').boundingBox();
  expect(sheet!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test.describe('use my location', () => {
  test.describe('when allowed', () => {
    test.use({ geolocation: { latitude: 1.3695, longitude: 103.8486 }, permissions: ['geolocation'] });

    test('centres the map on you and shows the carparks in view, with the address label', async ({
      page,
    }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Use my location' }).click();
      await expect(page.getByRole('combobox')).toHaveValue('Ang Mo Kio Hub');
      // The visible map is already searched, so the map offers no area search.
      await expect(page.locator('.leaflet-marker-icon[title*="lots"]').first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Show carparks in this area' })).toHaveCount(0);
      await openList(page);
      await expect(page.getByText(/\d+ carparks in this map area/)).toBeVisible();
      await expect(page.getByRole('article').first()).toContainText('from you');
      // The device position is never written to the URL.
      expect(page.url()).not.toContain('1.369');
    });
  });

  test.describe('when outside Singapore', () => {
    test.use({ geolocation: { latitude: 51.5, longitude: -0.12 }, permissions: ['geolocation'] });

    test('explains that only Singapore is covered', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Use my location' }).click();
      await expect(page.getByRole('alert')).toHaveText(
        'Your location is outside Singapore. Search for an address instead.',
      );
    });
  });

  test.describe('when denied', () => {
    test.use({ permissions: [] });

    test('shows the exact guidance and search still works', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Use my location' }).click();
      await expect(page.getByRole('alert')).toHaveText(
        'Location access is off. Allow it in your browser settings, or search for an address.',
      );
      await page.getByRole('combobox').fill('bishan');
      await page.getByRole('option', { name: /Bishan MRT Station/ }).click();
      await openList(page);
      await expect(page.getByText(/\d+ carparks within 1 km/)).toBeVisible();
    });
  });
});
