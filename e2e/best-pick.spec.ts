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
