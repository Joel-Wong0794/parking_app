import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mockCarparks, PLACE, PLACE_URL, type MockCarpark } from './carpark-mocks';

const at = (dLat: number, dLng: number) => ({ lat: PLACE.lat + dLat, lng: PLACE.lng + dLng });

const SPACE: MockCarpark = { id: 'SP1', name: 'SPACE ROAD', ...at(0.002, 0), distanceM: 230, available: 139 };
/** Nearer, but it lost 22 lots in 30 minutes and has 14 left. */
const RUNNING_OUT: MockCarpark = {
  id: 'RO1',
  name: 'BUSY ROAD',
  ...at(0, 0.0012),
  distanceM: 150,
  available: 14,
  total: 100,
  before: 36,
};

/** Phones open on the map. */
const openList = (page: Page) => page.getByRole('button', { name: 'List', exact: true }).click();
const update = (page: Page) => page.getByRole('button', { name: 'Picks changed · Update' });

test.describe('the order of the list', () => {
  const first = (page: Page) => page.getByRole('article').first();

  test('a nearer carpark that is running out drops below one with space when trends arrive', async ({
    page,
  }) => {
    await mockCarparks(page, { carparks: [RUNNING_OUT, SPACE] });
    await page.goto(PLACE_URL);
    await openList(page);
    await expect(first(page)).toContainText('Space Road');
    await expect(first(page)).toHaveAttribute('data-selected', 'true');
    await expect(update(page)).toHaveCount(0);
  });

  test('late trends do not move the list, and Update applies them', async ({ page }) => {
    await mockCarparks(page, { carparks: [RUNNING_OUT, SPACE], trends: { delayMs: 4000 } });
    await page.goto(PLACE_URL);
    await openList(page);
    await expect(first(page)).toContainText('Busy Road');
    await expect(update(page)).toBeVisible({ timeout: 10_000 });
    await expect(first(page)).toContainText('Busy Road');
    await update(page).click();
    await expect(first(page)).toContainText('Space Road');
    await expect(update(page)).toHaveCount(0);
  });

  test('the list still ranks when trends fail', async ({ page }) => {
    await mockCarparks(page, { carparks: [SPACE, RUNNING_OUT], trends: 'fail' });
    await page.goto(PLACE_URL);
    await openList(page);
    await expect(first(page)).toContainText('Busy Road');
    await expect(page.getByRole('article')).toHaveCount(2);
  });
});

test('opening Waze once makes it the main button after a reload', async ({ page }) => {
  await page.context().route(/waze\.com|google\.com/, (route) => route.abort());
  await mockCarparks(page, { carparks: [SPACE] });
  await page.goto(PLACE_URL);
  await openList(page);
  const card = page.getByRole('article').first();
  await expect(card.getByRole('link', { name: 'Navigate with Google Maps' })).toBeVisible();
  await card.getByRole('button', { name: 'Details' }).click();
  await card.getByRole('link', { name: 'Open in Waze' }).click();
  await expect(card.getByRole('link', { name: 'Navigate with Waze' })).toBeVisible();

  await page.reload();
  await openList(page);
  await expect(card.getByRole('link', { name: 'Navigate with Waze' })).toHaveAttribute('href', /waze\.com/);
  await card.getByRole('button', { name: 'Details' }).click();
  await expect(card.getByRole('link', { name: 'Open in Google Maps' })).toBeVisible();
});

test.describe('the strip over the map', () => {
  const NEXT: MockCarpark = {
    id: 'NX1',
    name: 'NEXT ROAD',
    ...at(-0.002, 0.001),
    distanceM: 300,
    available: 302,
  };
  const MALL: MockCarpark = {
    id: 'LTA-1',
    name: 'Test Mall',
    ...at(0.0002, 0.0002),
    distanceM: 40,
    available: 86,
    mall: true,
    rate: 'Daily: $3.00 per entry',
  };
  const FEW: MockCarpark = {
    id: 'FW1',
    name: 'FEW ROAD',
    ...at(0.001, -0.001),
    distanceM: 150,
    available: 3,
  };
  const FULL: MockCarpark = {
    id: 'FL1',
    name: 'FULL ROAD',
    ...at(0.001, 0.001),
    distanceM: 160,
    available: 0,
  };
  const USUAL = [SPACE, NEXT, MALL, FEW];

  const strip = (page: Page) => page.getByRole('region', { name: 'Suggested carparks' });
  const card = (page: Page, name: string) => strip(page).getByRole('article', { name });
  const map = (page: Page) => page.getByRole('region', { name: 'Map', exact: true });
  const single = (page: Page) => page.getByRole('region', { name: 'Selected carpark' });
  const next = (page: Page) => page.getByRole('button', { name: 'Next carpark' });
  const previous = (page: Page) => page.getByRole('button', { name: 'Previous carpark' });
  const showPicks = (page: Page) => page.getByRole('button', { name: 'Show picks' });
  const pin = (page: Page, name: string) => page.locator(`.leaflet-marker-icon[title^="${name}:"]`);
  /** On the smallest phone the card can cover a pin, so send the tap to the pin itself. */
  const tapPin = (page: Page, name: string) => pin(page, name).dispatchEvent('click');
  const expectCurrent = async (page: Page, name: string, position: string) => {
    await expect(map(page).getByText(position, { exact: true })).toBeVisible();
    await expect(card(page, name)).toBeInViewport({ ratio: 0.95 });
    await expect(page.locator('.pw-pin[data-selected]')).toHaveCount(1);
    await expect(pin(page, name).locator('.pw-pin[data-selected]')).toHaveCount(1);
  };
  const open = async (page: Page, options: Parameters<typeof mockCarparks>[1]) => {
    await mockCarparks(page, options);
    await page.goto(PLACE_URL);
  };
  /** Fetches again without the Refresh button, as the one-minute refresh does. */
  const backgroundRefresh = (page: Page) =>
    page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));

  test('opens on the top pick, with its reason and pin highlighted', async ({ page }) => {
    await open(page, { carparks: USUAL });
    await expectCurrent(page, 'Space Road', '1 of 3');
    const top = card(page, 'Space Road');
    await expect(top).toContainText('Top pick');
    await expect(top).toContainText('Cheapest with space, 2 min further than the nearest.');
    await expect(top).toContainText('S$1.20');
    await expect(top).toContainText('139');
    await expect(top).toContainText('3 min');
    await expect(top).not.toContainText('No nearby carpark clearly has space');
    await expect(card(page, 'Test Mall')).toContainText('Backup 2 · At your destination');
    await expect(page.getByRole('button', { name: 'Show carparks in this area' })).toHaveCount(0);
  });

  test('says when the nearest has few lots', async ({ page }) => {
    await open(page, { carparks: [SPACE, NEXT, FEW] });
    await expect(card(page, 'Space Road')).toContainText('Nearest has only 3 lots free.');
  });

  test('next, previous and swiping change the card and the pin', async ({ page }) => {
    await open(page, { carparks: USUAL });
    await expectCurrent(page, 'Space Road', '1 of 3');
    await expect(previous(page)).toBeDisabled();
    await next(page).click();
    await expectCurrent(page, 'Next Road', '2 of 3');
    await expect(card(page, 'Next Road')).toContainText('Same price, 1 min further.');
    await expect(page.locator('[aria-live="polite"]', { hasText: 'Backup 1, Next Road' })).toBeAttached();
    await previous(page).click();
    await expectCurrent(page, 'Space Road', '1 of 3');
    await strip(page)
      .getByRole('list')
      .first()
      .evaluate((list) => list.scrollTo({ left: list.scrollWidth, behavior: 'smooth' }));
    await expectCurrent(page, 'Test Mall', '3 of 3');
    await expect(next(page)).toBeDisabled();
  });

  test('tapping a suggested pin moves the strip; another pin opens a single card', async ({ page }) => {
    await open(page, { carparks: USUAL });
    await expectCurrent(page, 'Space Road', '1 of 3');
    await tapPin(page, 'Test Mall');
    await expectCurrent(page, 'Test Mall', '3 of 3');
    // It must stay there, not stop at a card it passed on the way.
    await page.waitForTimeout(500);
    await expectCurrent(page, 'Test Mall', '3 of 3');

    await tapPin(page, 'Few Road');
    await expect(single(page).getByRole('heading', { name: 'Few Road' })).toBeVisible();
    await expect(strip(page)).toHaveCount(0);
    await showPicks(page).click();
    await expectCurrent(page, 'Space Road', '1 of 3');
  });

  test('tapping the map hides the strip, and Show picks brings it back', async ({ page }) => {
    await open(page, { carparks: USUAL });
    await expectCurrent(page, 'Space Road', '1 of 3');
    await page.getByRole('region', { name: 'Map of nearby carparks' }).dispatchEvent('click');
    await expect(strip(page)).toHaveCount(0);
    await showPicks(page).click();
    await expectCurrent(page, 'Space Road', '1 of 3');
  });

  test('the suggested carparks keep their own pins on a crowded map', async ({ page }) => {
    // 60 more carparks on top of them would otherwise merge into clusters.
    const crowd = Array.from({ length: 60 }, (_, i) => ({
      ...NEXT,
      id: `CR${i}`,
      name: `CROWD ${i}`,
      lat: SPACE.lat + (i % 8) * 0.0001,
      distanceM: 900,
    }));
    await open(page, { carparks: [...USUAL, ...crowd] });
    await expect(page.locator('.pw-cluster').first()).toBeAttached();
    for (const name of ['Space Road', 'Next Road', 'Test Mall']) await expect(pin(page, name)).toHaveCount(1);
  });

  test('one carpark shows one card and no arrows', async ({ page }) => {
    await open(page, { carparks: [SPACE] });
    await expect(card(page, 'Space Road')).toContainText('Nearest and cheapest with space.');
    await expect(next(page)).toHaveCount(0);
    await expect(page.getByText('1 of 1')).toHaveCount(0);
  });

  test('two carparks show two cards', async ({ page }) => {
    await open(page, { carparks: [SPACE, NEXT] });
    await expectCurrent(page, 'Space Road', '1 of 2');
  });

  test('says so when no carpark clearly has space', async ({ page }) => {
    await open(page, { carparks: [FEW, { ...NEXT, available: 1 }] });
    const top = card(page, 'Few Road');
    await expect(top).toContainText('Best chance');
    await expect(top).toContainText('No nearby carpark clearly has space');
    await expect(top).toContainText('Most lots free nearby, but only 3 left.');
  });

  test('a carpark without a known price leads only when no priced one has space', async ({ page }) => {
    const unpriced = { ...MALL, rate: undefined };
    await open(page, { carparks: [SPACE, unpriced, FEW] });
    await expect(card(page, 'Space Road')).toContainText('Top pick');
    await expect(card(page, 'Test Mall')).toContainText('Backup 1');
    await expect(card(page, 'Test Mall')).toContainText('See rates');

    await open(page, { carparks: [unpriced, FEW] });
    await expect(card(page, 'Test Mall')).toContainText('Top pick');
    await expect(card(page, 'Test Mall')).toContainText("Has space, but the price isn't known.");
  });

  test('a held top pick that becomes full offers an update', async ({ page }) => {
    let carparks = USUAL;
    await open(page, { carparks: () => carparks });
    await expect(card(page, 'Space Road')).toContainText('Top pick');
    await expect(card(page, 'Space Road')).toContainText('Cheapest with space');
    carparks = USUAL.map((c) => (c === SPACE ? { ...c, available: 0 } : c));
    await backgroundRefresh(page);
    await expect(card(page, 'Space Road')).toContainText('Earlier pick');
    await expect(card(page, 'Space Road')).toContainText('Full');
    await expect(card(page, 'Space Road')).not.toContainText('Top pick');
    await expectCurrent(page, 'Space Road', '1 of 3');
    await update(page).click();
    await expect(card(page, 'Next Road')).toContainText('Top pick');
    await expectCurrent(page, 'Next Road', '1 of 3');
    await expect(update(page)).toHaveCount(0);
  });

  test('late trends do not move the strip after a tap', async ({ page }) => {
    await open(page, { carparks: [RUNNING_OUT, SPACE], trends: { delayMs: 1500 } });
    await next(page).click();
    await expectCurrent(page, 'Space Road', '2 of 2');
    await expect(update(page)).toBeVisible();
    await expectCurrent(page, 'Space Road', '2 of 2');
    await expect(strip(page).getByRole('article').first()).toContainText('Busy Road');
  });

  test('a new search starts again at the first card', async ({ page }) => {
    await open(page, { carparks: USUAL });
    await tapPin(page, 'Test Mall');
    await expectCurrent(page, 'Test Mall', '3 of 3');
    await page.getByRole('combobox').fill('bishan');
    await page.getByRole('option', { name: /Bishan MRT Station/ }).click();
    await expectCurrent(page, 'Space Road', '1 of 3');
  });

  test('a loading error shows on the map, and Retry loads the picks', async ({ page }) => {
    let status = 502;
    await open(page, { carparks: USUAL, status: () => status });
    await expect(map(page).getByText("Can't load availability. Try again.")).toBeVisible();
    status = 200;
    await map(page).getByRole('button', { name: 'Retry' }).click();
    await expectCurrent(page, 'Space Road', '1 of 3');
    await expect(map(page).getByText("Can't load availability. Try again.")).toHaveCount(0);
  });

  test('delayed data shows on the map with the picks', async ({ page }) => {
    await open(page, { carparks: USUAL, stale: true });
    await expect(map(page).getByText(/Live data is delayed/)).toBeVisible();
    await expect(card(page, 'Space Road')).toBeVisible();
  });

  test('every carpark full, or none found, shows on the map with Widen search', async ({ page }) => {
    let carparks = [FULL];
    await open(page, { carparks: () => carparks });
    await expect(map(page).getByText('Every carpark within 1 km is full right now.')).toBeVisible();
    carparks = [];
    await page.reload();
    await expect(map(page).getByText('No carparks found within 1 km.')).toBeVisible();
    carparks = USUAL;
    await map(page).getByRole('button', { name: 'Widen search to 2 km' }).click();
    await expectCurrent(page, 'Space Road', '1 of 3');
  });

  test('the navigate button is fully visible without scrolling, and nothing overflows', async ({ page }) => {
    await open(page, { carparks: USUAL });
    await expectCurrent(page, 'Space Road', '1 of 3');
    const top = card(page, 'Space Road');
    const button = top.getByRole('link', { name: 'Navigate with Google Maps' });
    await expect(button).toBeInViewport({ ratio: 1 });
    const height = page.viewportSize()!.height;
    expect((await strip(page).boundingBox())!.height).toBeLessThanOrEqual(height / 2);
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await top.getByRole('button', { name: 'Details' }).click();
    await expect(top.getByText('Height limit')).toBeVisible();
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await strip(page).boundingBox())!.height).toBeLessThanOrEqual(height / 2);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBeLessThanOrEqual(0);
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the strip has no serious accessibility issues in ${colorScheme} mode`, async ({ page }) => {
      // The map credits are styled by Leaflet, not by the strip.
      await page.emulateMedia({ colorScheme });
      await open(page, { carparks: USUAL });
      await expectCurrent(page, 'Space Road', '1 of 3');
      const { violations } = await new AxeBuilder({ page }).exclude('.leaflet-control-attribution').analyze();
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`)).toEqual([]);
    });
  }
});
