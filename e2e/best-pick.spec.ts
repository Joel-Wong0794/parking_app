import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mockCarparks, NOW, PLACE, PLACE_URL, type MockCarpark } from './carpark-mocks';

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

test('each link opens the app it names, also when it was not the main one', async ({ page }) => {
  await page.context().route(/waze\.com|google\.com/, (route) => route.fulfill({ body: 'app' }));
  await mockCarparks(page, { carparks: [SPACE] });
  await page.goto(PLACE_URL);
  await openList(page);
  const card = page.getByRole('article').first();
  await card.getByRole('button', { name: 'Details' }).click();
  for (const [link, host] of [
    ['Navigate with Google Maps', /google\.com/],
    ['Open in Waze', /waze\.com/],
    ['Open in Google Maps', /google\.com/],
  ] as const) {
    const popup = page.context().waitForEvent('page');
    await card.getByRole('link', { name: link }).click();
    await expect(await popup).toHaveURL(host);
  }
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

  const mapBox = (page: Page) => page.getByRole('region', { name: 'Map of nearby carparks' });
  const areaButton = (page: Page) => page.getByRole('button', { name: 'Show carparks in this area' });
  /** Leaflet times its movement by the clock, which the mocks hold still: move it on to finish one. */
  const finishMoving = async (page: Page, seconds: number) => {
    await page.waitForTimeout(100);
    await page.clock.setFixedTime(new Date(NOW).getTime() + seconds * 1000);
    await page.waitForTimeout(100);
  };
  /** Moves the map as the user does, with the keyboard, until the carparks are far off screen. */
  const lookElsewhere = async (page: Page) => {
    await mapBox(page).focus();
    for (let press = 1; press <= 4; press++) {
      await page.keyboard.press('Shift+ArrowRight');
      await finishMoving(page, press);
    }
    await expect(areaButton(page)).toBeVisible();
  };
  const pinX = async (page: Page, name: string) => (await pin(page, name).boundingBox())!.x;

  test('a refresh does not move a map the user has moved', async ({ page }) => {
    let carparks = USUAL;
    await open(page, { carparks: () => carparks });
    await expectCurrent(page, 'Space Road', '1 of 3');
    await lookElsewhere(page);
    const before = await pinX(page, 'Space Road');
    carparks = USUAL.map((c) => (c === SPACE ? { ...c, available: 131 } : c));
    await backgroundRefresh(page);
    await expect(card(page, 'Space Road')).toContainText('131');
    await finishMoving(page, 10);
    expect(await pinX(page, 'Space Road')).toBeCloseTo(before, 0);
  });

  test('the area button goes away when the map moves back to a pick', async ({ page }) => {
    await open(page, { carparks: USUAL });
    await expectCurrent(page, 'Space Road', '1 of 3');
    await lookElsewhere(page);
    await next(page).click();
    await finishMoving(page, 10);
    await expect(pin(page, 'Next Road')).toBeInViewport();
    await expect(areaButton(page)).toHaveCount(0);
  });

  test('a failed later trends request does not promote a carpark that was running out', async ({ page }) => {
    let trends: 'ok' | 'fail' = 'ok';
    await open(page, { carparks: [RUNNING_OUT, SPACE], trends: () => trends });
    await expect(card(page, 'Space Road')).toContainText('Top pick');
    await expect(card(page, 'Busy Road')).toContainText('Running out.');
    await expectCurrent(page, 'Space Road', '1 of 2');

    trends = 'fail';
    await page.clock.setFixedTime('2026-12-09T10:10:00+08:00');
    const failed = page.waitForResponse((r) => r.url().includes('/api/trends') && r.status() === 502);
    await backgroundRefresh(page);
    await failed;
    await page.waitForResponse((r) => r.url().includes('/api/trends') && r.status() === 502); // Its retry.
    await page.waitForTimeout(300);
    await expect(card(page, 'Space Road')).toContainText('Top pick');
    await expect(update(page)).toHaveCount(0);
  });

  test('selects a pick when space appears after every carpark was full', async ({ page }) => {
    let carparks = [FULL];
    await open(page, { carparks: () => carparks });
    await expect(map(page).getByText('Every carpark within 1 km is full right now.')).toBeVisible();
    carparks = [{ ...FULL, available: 90 }, SPACE];
    await backgroundRefresh(page);
    await expectCurrent(page, 'Full Road', '1 of 2');
  });

  test('a pin still opens its card while no carpark has space', async ({ page }) => {
    await open(page, { carparks: [FULL] });
    const message = map(page).getByText('Every carpark within 1 km is full right now.');
    await expect(message).toBeVisible();
    await tapPin(page, 'Full Road');
    await expect(single(page).getByRole('heading', { name: 'Full Road' })).toBeVisible();
    await single(page).getByRole('button', { name: 'Close' }).click();
    await expect(message).toBeVisible();
  });

  test('Refresh keeps the carpark the user chose', async ({ page }) => {
    let carparks = USUAL;
    await open(page, { carparks: () => carparks });
    await expectCurrent(page, 'Space Road', '1 of 3');
    await tapPin(page, 'Few Road');
    await expect(single(page)).toContainText('Few Road');
    carparks = USUAL.map((c) => (c === FEW ? { ...c, available: 4 } : c));
    await page.getByRole('button', { name: 'Refresh availability' }).click();
    await expect(single(page)).toContainText('4lots free');

    // A chosen card in the strip follows its carpark to its new place.
    await showPicks(page).click();
    await next(page).click();
    await expectCurrent(page, 'Next Road', '2 of 3');
    carparks = USUAL.map((c) => (c === SPACE ? { ...c, available: 0 } : c));
    await page.getByRole('button', { name: 'Refresh availability' }).click();
    await expectCurrent(page, 'Next Road', '1 of 3');
  });

  test('opens on the strip even when the first three are full in another sort', async ({ page }) => {
    const fulls = [1, 2, 3].map((n) => ({ ...FULL, id: `F${n}`, name: `FULL ${n}`, distanceM: 200 + n }));
    await mockCarparks(page, { carparks: [...fulls, NEXT] });
    await page.goto(`${PLACE_URL}&sort=closest&full=show`);
    await expectCurrent(page, 'Full 1', '1 of 3');
    await expect(card(page, 'Full 1')).toContainText('Full right now.');
  });

  test('keyboard focus stays on the arrows at the ends of the strip', async ({ page }) => {
    await open(page, { carparks: [SPACE, NEXT] });
    await expectCurrent(page, 'Space Road', '1 of 2');
    await next(page).focus();
    await page.keyboard.press('Enter');
    await expectCurrent(page, 'Next Road', '2 of 2');
    await expect(next(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expectCurrent(page, 'Next Road', '2 of 2');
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
