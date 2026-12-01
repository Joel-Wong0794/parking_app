import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run against fixture data, so they need no accounts or network.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:5173', trace: 'retain-on-failure' },
  projects: [
    { name: 'pixel-7', use: { ...devices['Pixel 7'] } },
    { name: 'small-phone-320', use: { ...devices['Pixel 7'], viewport: { width: 320, height: 568 } } },
  ],
  webServer: {
    command: 'npm run dev:fixture',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
