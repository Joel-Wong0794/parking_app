/**
 * Renders public/icons/icon.svg into the PNG sizes the PWA manifest and iOS need.
 * Uses Playwright's Chromium (also used by the e2e tests). Run: npm run icons
 */
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('public/icons/icon.svg', 'utf8');
// Maskable icons need a full-bleed background: the OS applies its own mask.
const fullBleed = svg.replace(/rx="\d+"/, 'rx="0"');

const outputs = [
  { file: 'icon-192.png', size: 192, source: svg },
  { file: 'icon-512.png', size: 512, source: svg },
  { file: 'icon-512-maskable.png', size: 512, source: fullBleed },
  { file: 'apple-touch-icon.png', size: 180, source: fullBleed },
];

const browser = await chromium.launch();
for (const { file, size, source } of outputs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${source.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  await page.screenshot({ path: `public/icons/${file}`, omitBackground: true });
  await page.close();
  console.log(`Wrote public/icons/${file}`);
}
await browser.close();
