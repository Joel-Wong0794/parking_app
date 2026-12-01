# Changelog

## 0.1.0 — 2026-12-01

First working version, rebuilt from the v1 prototype spec with the v2 plan.

- Nearby HDB carparks ranked by estimated cost, distance and live free lots.
- Search (OneMap), quick picks and "Use my location" with the spec's exact error messages.
- Filters sheet: duration (1–12 h), start time in Singapore time, sort, radius, hide full, free only,
  night parking. Search state lives in the URL.
- List and map views on phones; side-by-side on wider screens. OneMap tiles only, with attribution.
- Installable PWA with offline app shell; light and dark themes from tokens.
- API on Vercel Functions with Upstash Redis for shared state; at most one data.gov.sg fetch a minute.
- Offline fixture mode for development and tests; 79 unit tests and 20 browser tests with axe scans.
- Removed from v1: the OneMotoring rates scraper (licence risk) and the draggable bottom sheet.
