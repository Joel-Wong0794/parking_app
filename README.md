# Parkwise

Phone-first web app that answers: **"Where can I park near X for the next N hours, how much will it
cost, and is there space right now?"** It ranks nearby HDB carparks in Singapore by estimated cost,
distance and live free lots, lists malls, developments and URA carparks with their live free lots, and
opens the chosen one in Google Maps or Waze.

It installs to a phone's home screen as a Progressive Web App (PWA). The name is a placeholder: to
rename, change `src/web/brand.ts`, the `<title>` in `index.html`, and this README.

## Run it

Needs Node.js 22.

```bash
npm install
npm run dev:fixture   # fully offline from recorded data, no accounts needed
```

Open http://localhost:5173. For live data, copy `.env.example` to `.env` and run `npm run dev`.
Live availability works without any account; address search needs a token from a free OneMap account
(`ONEMAP_ACCESS_TOKEN`). Without it, the quick-pick places and "Use my location" still work.

"Use my location" needs HTTPS (or `localhost`). Vercel provides HTTPS.

| Command                   | What it does                                                                     |
| ------------------------- | -------------------------------------------------------------------------------- |
| `npm run dev`             | API (port 8787) and web app (port 5173) with live data                           |
| `npm run dev:fixture`     | Same, offline from `data/fixtures`                                               |
| `npm run check`           | Lint, format check, type check, unit tests                                       |
| `npm run e2e`             | Browser tests on phone viewports (fixture data), with axe scans                  |
| `npm run build`           | Production build of the web app into `dist/`                                     |
| `npm run data:carparks`   | Re-download HDB carpark details into `data/carparks.json`                        |
| `npm run data:fixtures`   | Re-record the offline availability sample                                        |
| `npm run data:ura-rates`  | Re-record URA carparks and rates into `data/ura-*.json` (needs `URA_ACCESS_KEY`) |
| `npm run data:mall-rates` | Re-record mall rates from LTA OneMotoring into `data/mall-rates.json`            |
| `npm run icons`           | Re-render PNG app icons from `public/icons/icon.svg`                             |
| `npm run smoke -- URL`    | Check a deployed site end to end (shell, API, live lots)                         |

First time running e2e or icons: `npx playwright install chromium`.

## How it is built

```
Phone (React PWA)  ──/api/*──►  Vercel Function (Hono)  ──►  data.gov.sg (HDB live and past lots)
  src/web                         src/server               ──►  LTA DataMall (mall/URA live lots)
                                                           ──►  OneMap (address search)
      └──── both import src/shared (pure rules + API schemas) ────┘
                                       └──►  Upstash Redis (shared state)
                Upstash QStash ──every 10 min──► /api/record (mall/URA trend recordings)
```

The full picture, including a search step by step and how lot trends work, is in
[docs/architecture.excalidraw](docs/architecture.excalidraw). Open it at excalidraw.com (Menu → Open) or
with the VS Code Excalidraw extension.

- **`src/shared/domain`**: the business rules (pricing, availability status, ranking, Singapore time,
  distance). Pure functions: no network, no clock, no environment. Most tests live here.
- **`src/shared/api-schemas.ts`**: the API contract (zod). Change the API here first.
- **`src/server`**: thin Hono routes, one file per external provider (`providers/`), and `store.ts`
  for shared state. `availability.ts` makes sure the live feeds are fetched at most once a minute
  across all function instances.
- **`src/web`**: React app by feature (`search/`, `results/`, `filters/`, `map/`). Cost, status and
  sort are computed on the phone, so changing duration or filters never waits for the network.
- **`data/carparks.json`**: 2,276 HDB carparks with converted coordinates, one per line for readable
  diffs. Rebuilt monthly by a GitHub Action that opens a pull request.

Business rules are listed in [docs/rules.md](docs/rules.md), design in [docs/design.md](docs/design.md),
decisions in [docs/decisions](docs/decisions). The full plan is [docs/plan-v2.md](docs/plan-v2.md);
the original prototype spec is [docs/v1-build-instructions.md](docs/v1-build-instructions.md).

## Deploy to Vercel

1. Import this GitHub repository in Vercel. It detects Vite; keep the defaults.
2. Add **Upstash Redis** from Vercel → Storage / Marketplace (free tier, Singapore region) and connect
   it to the project. It sets `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_*`).
   Without it each function instance keeps its own state and the once-a-minute limit is not shared.
3. In Project → Settings → Environment Variables add `ONEMAP_ACCESS_TOKEN` and `LTA_ACCOUNT_KEY` (and
   optionally `DATA_GOV_SG_API_KEY`) for Production and Preview. Without `LTA_ACCOUNT_KEY` the app lists
   no malls, and URA carparks show "No live count". The OneMap token expires about every 3 days:
   replace it and redeploy when address search stops working. To have it renewed automatically, set
   `ONEMAP_EMAIL` and `ONEMAP_PASSWORD` instead. Never put real values in `.env.example` or any
   committed file.
4. Deploy. `vercel.json` pins functions to Singapore (`sin1`) and bundles `data/carparks.json`.
5. For mall and URA trends, add a schedule in Upstash Console → QStash → Schedules: destination
   `https://<your-domain>/api/record`, method POST, cron `CRON_TZ=Asia/Singapore */10 7-23 * * *`
   (every 10 minutes, 7:00 am to 11:50 pm). It needs no secret. Without it, mall and URA trends
   appear only after the app has been open for about 30 minutes. HDB trends need nothing extra.

Vercel's free Hobby plan is for non-commercial use only.

## CI/CD

```
pull request ──► CI (GitHub Actions) ─┬─ Lint, types and unit tests ─┐
             │                        ├─ Production build ───────────┼─► required to merge
             │                        └─ End-to-end (phone viewports)┘
             └─► Vercel preview deployment ──► Deploy smoke test
merge to main ──► CI again ──► Vercel production deployment ──► Deploy smoke test
```

- **CI** (`.github/workflows/ci.yml`) runs three parallel jobs on every pull request and on `main`.
- **CD** is Vercel's Git integration: a preview per pull request, production on every merge to `main`.
- **Deploy smoke test** (`.github/workflows/deploy-smoke.yml`) runs `scripts/smoke.ts` against each
  successful Vercel deployment, so a deployment that builds but does not work (missing variables,
  broken function, live data not arriving) is reported. It can also be run by hand from the Actions tab.
- **Data refresh** (`.github/workflows/refresh-data.yml`) opens a pull request each month when HDB
  carpark details change; the dataset integrity tests in CI guard that pull request.

One-time repository settings:

1. Settings → Branches → add a rule for `main`: require a pull request and the three CI checks above.
   Vercel deploys production straight from `main`, so this rule is what keeps untested code out.
2. Optional, to smoke-test protected previews: in Vercel → Project → Settings → Deployment Protection,
   create a **Protection Bypass for Automation** secret, and add it to GitHub as the repository secret
   `VERCEL_AUTOMATION_BYPASS_SECRET`. Without it, preview checks report that the deployment is protected;
   production is public and is always tested.

## Data sources and terms

| Source                                                                                                                                                                                                    | Used for                                               | Notes                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| [HDB Carpark Availability](https://data.gov.sg/datasets/d_ca933a644e55d34fe21f28b8052fac63/view)                                                                                                          | Live car lots, every minute                            | Singapore Open Data Licence                                                                                                                      |
| [HDB Carpark Information](https://data.gov.sg/datasets/d_23f946fa557947f93a8043bbef41dd09/view)                                                                                                           | Address, type, hours, location                         | Singapore Open Data Licence                                                                                                                      |
| [LTA DataMall Carpark Availability](https://datamall.lta.gov.sg/content/datamall/en/dynamic-data.html)                                                                                                    | Live car lots for malls, developments and URA carparks | [LTA API terms](https://datamall.lta.gov.sg/content/datamall/en/api-terms-of-service.html); account key                                          |
| [URA Data Service: Car Park List and Rates](https://www.ura.gov.sg/maps/api/)                                                                                                                             | Rates, locations and total lots of URA public carparks | [URA API terms](https://www.ura.gov.sg/eservices-info/maps/api-terms-of-service/) (Singapore Open Data Licence); access key; credited on the map |
| [OneMap](https://www.onemap.gov.sg/docs/)                                                                                                                                                                 | Map tiles, search, reverse geocode                     | Attribution always shown                                                                                                                         |
| [LTA OneMotoring parking rates](https://onemotoring.lta.gov.sg/content/onemotoring/home/owning/ongoing-car-costs/parking/parking_rates.1.html)                                                            | Rates for malls and developments                       | Recorded by hand; LTA's terms ask for written permission to republish, **not obtained** (decision 008)                                           |
| [NCCS](https://www.nccs.com.sg/clinic-visit/planning-for-your-visit/getting-to-nccs) and [SGH](https://www.sgh.com.sg/patient-services/visiting-information/getting-to-sgh/carpark-and-fee) visitor pages | Rates for hospital carparks                            | Recorded by hand (decision 010)                                                                                                                  |
| [OpenStreetMap](https://www.openstreetmap.org/copyright)                                                                                                                                                  | Location of SGH Carparks G and H                       | © OpenStreetMap contributors, Open Database License                                                                                              |

Verified on 1 Dec 2026: the availability and carpark-information endpoints need no key; OneMap map
tiles need no token; **OneMap search and reverse geocoding now require a token**. Re-check terms
before any public or commercial launch.

## Known limitations

- LTA DataMall carparks (malls, developments, URA) have live free lots but no total or opening hours.
  LTA gives no time per count, so "Updated" is when the server fetched it.
- DataMall keeps no history, so mall and URA trends come from the server's own recordings. The QStash
  schedule skips midnight to 7 am, so there are no mall and URA trends before about 7:30 am.
- Most URA carparks (567 of 656) have no live lots: DataMall does not count them.
- URA carparks are priced from URA's rates as recorded in `data/ura-rates.json`; re-run
  `npm run data:ura-rates` when URA revises them.
- Mall prices come from OneMotoring rates recorded on the date in `data/mall-rates.json`; they go stale
  until re-recorded. About two-thirds of mall visits get an estimate; the rest show "See rates".
- Hospital carparks have no live lots. Their rates in `data/site-carparks.json` are typed in by hand and go
  stale until someone re-reads the operator's page (`checkedOn` has the date).
- **OneMotoring rates are used without LTA's written permission** (decision 008).
- HDB prices are estimates from the standard HDB tariff in `src/shared/domain/tariffs.ts`,
  which has **not yet been re-verified against hdb.gov.sg**; 2027 public holidays are provisional.
- The central-area list is HDB's published list of 16 carparks, maintained by hand.
- Walking time is straight-line distance at 80 m per minute, not a routed walk.
- OneMap search and reverse geocoding have not been exercised with a real account yet (no credentials
  were available while building). The code follows OneMap's documented API.
- Offline, the app shell opens but results need a connection; the last results are not stored on the
  device (they can include your position).
- Live availability for a few carparks can lag or report zero total lots (shown as "Unknown").

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
