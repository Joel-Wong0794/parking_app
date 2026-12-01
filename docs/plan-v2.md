# Parkwise v2: Build Plan (phone-first, maintainable)

Status: draft for review, 1 December 2026
Supersedes the build approach in `docs/v1-build-instructions.md` (v1 spec). The v1 spec stays the reference for product rules, copy and data quirks; this plan changes **how** it is built and **what ships first**.

Planning lens: the `karpathy-guidelines` skill (plugin `andrej-karpathy-skills@karpathy-skills`). Think before coding (surface assumptions), simplicity first (nothing speculative), surgical changes (small, reviewable diffs), goal-driven execution (every milestone has a check that proves it is done). Section 13 records what the skill review cut from the first draft.

---

## 1. What is wrong with v1 as a build plan

The v1 product thinking is strong. The problems are structural and will hurt maintenance:

| # | Problem in v1 | Consequence | v2 fix |
|---|---|---|---|
| 1 | One 440-line file mixes product rules, pixel layout, API details, legal notes and acceptance tests | Nobody can tell what is a rule vs. a preference; every change touches one giant doc | Split into small docs with one purpose each (section 9) |
| 2 | Business logic (pricing, status, ranking, SVY21, free-parking parsing) lives in the server folder next to HTTP code | Hard to test in isolation; the client cannot reuse it | A pure `src/shared/domain` folder with no I/O |
| 3 | API response shapes are described in prose; client and server types drift | Silent bugs when a field changes | One `api-schemas.ts` file of zod schemas used by both sides |
| 4 | External APIs are trusted ("verify the field names") | A provider change breaks the app quietly | Validate every provider response at the boundary; fail loudly, serve last good data |
| 5 | Development and tests need live credentials | Contributors cannot run it; tests are flaky | Fixture mode: whole app runs offline from recorded responses |
| 6 | OneMotoring Python scraper, second language, and the spec itself says no republication permission was obtained | Legal risk plus a second toolchain to maintain | Removed from v1 of the build. Replace later with official URA/LTA APIs (section 8) |
| 7 | Two OneMap auth modes (manual token + credentials) | Two code paths, one of which expires every few days | One mode: credentials with auto-renew. Manual token only as a local-dev override |
| 8 | Draggable 3-snap bottom sheet plus nested scroll rules (acceptance criteria 17-19 exist only to police it) | The single biggest source of mobile bugs and accessibility issues | List / Map toggle on phones. Revisit a sheet only if user testing asks for it |
| 9 | "Phone usage" is only responsive CSS | No install, no offline shell, no home-screen icon | Progressive Web App (installable, offline shell, last results cached) |
| 10 | No CI, linting, formatting, dependency updates or deployment plan | Quality depends on whoever last touched it | CI quality gate on every pull request, Dependabot, automatic Vercel deploys from GitHub |
| 11 | Static data refresh is "run once, then monthly" by hand | It will be forgotten | Scheduled job opens a pull request with a reviewed data diff |
| 12 | Name hard-coded across copy | Renaming later is a search-and-replace hunt | `APP_NAME` and branding in one config file |

---

## 2. Scope

### v1 release (this plan)
- Search a destination (OneMap) or use current location.
- Nearby HDB carparks with live car lots, status, estimated cost for a chosen duration and start time, approx. walk.
- Sort (Best value, Closest, Most space, Cheapest), filters (duration, start, radius, hide full, free only, night parking).
- List view and Map view, with Directions to Google Maps or Waze.
- Installable PWA, works on a 320px-wide phone, dark mode, WCAG 2.2 AA.

### Explicitly not in this release
Accounts, payments, reservations, native app-store apps, history/prediction, the OneMotoring rates directory, draggable bottom sheet, "Follow me" live tracking. Each is a separate decision later, not a stub now.

### Kept from v1 unchanged (reference the v1 spec sections)
Data-parsing rules (§2), geolocation flow and exact error copy (§2.2), pricing rules and HDB tariff values (§4, re-verify before ship), status thresholds and sort order (§5), design direction, tokens and copy rules (§7.1, 7.2, 7.7), privacy rules for location.

---

## 3. Assumptions to confirm before coding

| # | Assumption | If wrong |
|---|---|---|
| A1 | A PWA is enough for phone use; App Store / Play Store presence is not needed yet | Wrap the same web app with Capacitor later; the architecture does not change |
| A2 | Hosting on Vercel (decided): web app as static files, API as Vercel Functions in the Singapore region (`sin1`) | Hono also runs as a plain Node server, so moving to Render/Fly is a small change |
| A3 | Upstash Redis (via the Vercel Marketplace, Singapore region, free tier) is acceptable as the one extra service | Without it there is no reliable shared state between function instances; see section 4 |
| A4 | GitHub (decided): https://github.com/Joel-Wong0794/parking_app, **public**, for code, CI, the data-refresh job and Vercel deploys. Because it is public, `.env` stays git-ignored and secrets live only in Vercel and GitHub secret settings | Equivalent CI works; workflows are plain YAML |
| A5 | HDB-only live coverage is acceptable for v1 | Add the LTA DataMall provider (section 8) |

---

## 4. Architecture

```
 Phone browser (PWA)          Vercel                                              External
 ───────────────────          ──────                                              ────────
 React UI  ◄── static files ── CDN (built web app)
    │
    └─TanStack Query─► /api/* ─► Vercel Function (Hono, Node 22, sin1)
                                   ├─ routes ─► providers (fetch + validate) ──► data.gov.sg
                                   │                                          ──► OneMap
                                   ├─ store.ts ──────────────────────────────► Upstash Redis
                                   │   (live-lots snapshot, last good data,      (Singapore)
                                   │    OneMap token, refresh lock)
                                   └─ src/shared/domain (pure logic) + carparks.json (bundled)

 src/shared/api-schemas.ts (zod) is imported by both the React UI and the function.
```

How the serverless parts work (function instances start and stop on demand and share no memory, so all shared state lives in Redis):
- **Live lots, at most one fetch per minute.** Redis holds the latest availability snapshot with its fetch time. A request that finds it older than 60 s tries to take a 10-second lock (`SET NX EX`). The winner fetches data.gov.sg and writes the new snapshot; everyone else uses the current one. If the fetch fails, the old snapshot is served with `stale: true`. With no snapshot ever, return 503.
- **Address lookups.** `/api/geocode` and `/api/reverse` responses send `Cache-Control: s-maxage=86400`, so Vercel's CDN answers repeat queries. This works because the same query always has the same URL. It does **not** work for `/api/carparks`, whose URL differs per location; that is why live lots use Redis.
- **OneMap token.** Stored in Redis with its expiry; renewed 10 minutes early by whichever request finds it near expiry, retried once on HTTP 401.
- **Static carpark data.** `carparks.json` and `tariffs.json` are bundled into the function at build time; no runtime download.
- **Local dev and tests.** With no Redis credentials set, `store.ts` uses an in-memory map. Combined with fixture mode, the app still runs offline with no accounts.

Rules that keep it maintainable:
1. **Domain logic is pure.** `src/shared/domain` has no network, no clock, no environment. Time is passed in. Everything in it is unit-testable with plain inputs.
2. **Each provider is one file.** It fetches, validates (zod) and maps to our own types. Nothing outside it knows the provider's field names.
3. **One schema file is the API.** Request and response schemas live in `api-schemas.ts`; the server validates with them and the client infers its types from them. No hand-written duplicate types.
4. **`shared` imports nothing from `server` or `web`.** Enforced by an ESLint import rule.
5. **Secrets never leave the server.** The browser only calls `/api/*`. Secrets live in Vercel environment variables.
6. **No state in function memory.** Anything that must survive between requests goes through `store.ts`.

---

## 5. Repository layout

One package, one `package.json`, TypeScript strict. Three folders: `web`, `server`, and `shared` code both import. (A multi-package monorepo was considered and rejected: more config files for no benefit at this size.)

```
parkwise/
├─ src/
│  ├─ web/                         # Vite + React PWA
│  │  ├─ App.tsx                   # shell, providers, error boundary
│  │  ├─ search/                   # SearchBar, useGeocode, useGeolocation
│  │  ├─ results/                  # ResultList, ResultCard, CardDetails, StatusBadge
│  │  ├─ filters/                  # FilterSheet, useFilters (URL-synced)
│  │  ├─ map/                      # MapView, markers, clustering
│  │  ├─ api.ts                    # typed fetch helpers
│  │  ├─ styles/                   # tokens.css, base.css
│  │  └─ brand.ts                  # APP_NAME and copy constants
│  ├─ server/
│  │  ├─ app.ts                    # Hono app: /api/carparks, /geocode, /reverse, /health
│  │  ├─ availability.ts           # snapshot age check, refresh lock, stale fallback
│  │  ├─ providers/                # datagov.ts, onemap.ts, fixtures.ts
│  │  ├─ store.ts                  # Upstash Redis, or in-memory map when no credentials
│  │  └─ env.ts                    # env parsed and validated with zod at startup
│  └─ shared/
│     ├─ domain/                   # pricing, status, ranking, geo, free-parking, time (+ tests)
│     └─ api-schemas.ts            # zod schemas for /api
├─ data/
│  ├─ carparks.json                # generated, committed, with checksum + source date
│  ├─ tariffs.json                 # HDB rates, central-area list, holidays, each with source + verified date
│  └─ fixtures/                    # recorded provider responses for offline dev/tests
├─ scripts/
│  └─ build-carparks.ts            # download HDB info, convert SVY21, validate, write data/
├─ e2e/                            # Playwright tests (mobile viewports)
├─ docs/                           # see section 9
├─ api/[[...route]].ts             # thin Vercel entry point that hands requests to src/server/app.ts
├─ .github/workflows/              # ci.yml, refresh-data.yml
├─ vercel.json                     # region sin1, build output
└─ README.md
```

Code conventions (written into `CONTRIBUTING.md`):
- One responsibility per file; aim under ~200 lines, split when a file needs scrolling to understand.
- Named exports only, no default exports, no barrel (`index.ts` re-export) files.
- No interface or abstraction until there is a second real implementation.
- No `any`; external data enters only through a zod parse.
- Errors: providers throw typed errors; services decide fallback (stale data); routes map to HTTP status. Never swallow an error without logging it.
- Comments explain *why*, not *what*. Every magic number lives in a named constant or `data/tariffs.json`.

---

## 6. Technology choices

Chosen for being widely used, well documented and boring.

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript 5, `strict`, `noUncheckedIndexedAccess` | Catches the string-number and missing-field bugs this data has |
| Web | Vite, React 19, no router (one screen; state in the URL query) | Standard, fast, small |
| Data fetching | TanStack Query (60 s refetch, refetch on focus) | Caching, retries, stale handling for free |
| Map | Leaflet + react-leaflet + leaflet.markercluster, OneMap tiles only | Free, light; clustering is a maintained plugin, not hand-rolled |
| Styling | CSS Modules + `tokens.css` custom properties | Scoped styles, no framework lock-in, dark mode by token swap |
| PWA | `vite-plugin-pwa` (Workbox) | Manifest, icons, offline shell, update prompt |
| Server | Node 22 LTS, Hono on Vercel Functions | Small; runs on Vercel and as a plain Node server, so no lock-in |
| Shared state | Upstash Redis (`@upstash/redis`, HTTP client) | Works across stateless function instances; free tier; Singapore region |
| Validation | zod (+ `@hono/zod-validator`) | One schema = runtime check + TypeScript type |
| Time | `date-fns` + `@date-fns/tz` | Asia/Singapore handling regardless of device timezone |
| Coordinates | `proj4` (build-time script only) | Conversion happens once, not per request |
| Unit tests | Vitest | Same config style as Vite |
| E2E + a11y | Playwright (iPhone/Android viewports) + `@axe-core/playwright` | Real mobile layouts, automated accessibility |
| Mocking | Fixture providers selected by `PROVIDER_MODE=fixture` | Offline dev and deterministic tests without a mocking framework |
| Quality | ESLint (typescript-eslint, import rules, jsx-a11y), Prettier, `tsc --noEmit` | Enforced in CI, not by memory |
| Deps | Dependabot (built into GitHub), weekly | Small regular updates; nothing extra to install |
| Deploy | Vercel Git integration: every pull request gets a preview URL, `main` deploys to production. Node version pinned in `package.json` `engines` | No server to manage; HTTPS and scaling included |
| Errors in prod | Vercel function logs only for now | Add an error-reporting service only if real bugs go unseen |

---

## 7. Phone-first UX changes from v1

- **Layout:** full-screen list by default with a sticky top bar (search + filter summary chip). A bottom tab-style toggle switches **List / Map**; both read the same state, so selecting a pin opens its card and "Show on map" on a card selects its pin.
- **Thumb reach:** primary actions (Directions, Use my location, List/Map toggle) in the lower half; 48px touch targets.
- **Filters:** a bottom sheet dialog (native `<dialog>`, focus-trapped, Escape closes) instead of an inline disclosure. One compact summary chip: `2h · 1 km · Best value`.
- **State in the URL:** destination, duration, radius and sort live in query params, so results are shareable, survive reload and the back button works as expected. Only sort is also remembered in `localStorage` (as v1).
- **Offline/poor signal:** app shell loads offline; last results shown with the stale banner; nothing blank.
- **Install:** manifest, maskable icons, theme colour; no install nag or custom install UI.
- **Safe areas:** respect `env(safe-area-inset-*)` for notches and home indicators.
- **Card content:** unchanged from v1 §7.4 (price and lots dominant, details expand in place).

---

## 8. Future-proofing without building it now

Ideas only, recorded so nobody builds them early. Each new data source would be one more file in `providers/`. All need their endpoints and terms verified first.

- **LTA DataMall Carpark Availability** (HDB, LTA and URA carparks): broader coverage than HDB alone. Needs an account key.
- **URA Data Service carpark rates and availability**: an official, licensed alternative to the OneMotoring scraper.
- **OneMap routing** for real walking times instead of straight-line distance.
- **Capacitor** wrapper if app-store presence is needed.

---

## 9. Documentation set (replaces the single giant spec)

| File | Contents | Changes when |
|---|---|---|
| `README.md` | What it is, scope and non-goals, run in 3 commands (fixture mode), env vars, architecture diagram, data sources with terms and last-verified dates, deploy | Setup, structure or provider changes |
| `docs/rules.md` | Parsing, status, ranking, pricing rules, each linked to its test file | A business rule changes |
| `docs/design.md` | Tokens, copy rules, components, states | Visual/UX changes |
| `docs/decisions/NNN-*.md` | Short decision records: why PWA, why no bottom sheet, why OneMotoring was dropped, auth mode, why Vercel + Upstash Redis | Each significant decision |
| `CONTRIBUTING.md` | Conventions from section 5, branch/PR flow, Conventional Commits | Rarely |
| `CHANGELOG.md` | Short notes per release | Every release |

---

## 10. Quality gates

CI (`.github/workflows/ci.yml`) runs on every pull request and must pass before merge:
1. `npm run lint` and `npm run format:check`
2. `npm run typecheck` across all workspaces
3. `npm test` (Vitest): `src/shared/domain` coverage at least 90% lines; it is pure, so this is cheap
4. `npm run build`
5. `npm run e2e` (Playwright in fixture mode, Pixel 7 and iPhone SE viewports, axe scan on each screen)
6. Bundle size check: initial JS under 150 KB gzipped

Separate scheduled job (`refresh-data.yml`, monthly): runs `scripts/build-carparks.ts`, and if the data changed opens a pull request showing counts added / removed / moved. A human merges it.

Live-provider smoke test (`npm run smoke:live`, run by hand before each release): one real call to each provider to catch API changes. Kept out of the PR gate so outages do not block work.

---

## 11. Milestones

Each milestone is one or a few small pull requests and ends with a check anyone can run.

| # | Milestone | Done when |
|---|---|---|
| M0 | Repo skeleton: TS strict, ESLint, Prettier, Vitest, CI, Dependabot, Vercel project linked to GitHub (region `sin1`) | Empty app builds; CI green on a PR; the PR gets a working Vercel preview URL |
| M1 | `scripts/build-carparks.ts` + `data/carparks.json` | Script reproduces the file; test with 5 known carparks inside Singapore bounds; dropped-record count logged |
| M2 | `src/shared/domain`: status, ranking, distance, free-parking parser, pricing engine (tests written first) | Table-driven tests pass for every v1 §10 rule incl. 5 pm and 10:30 pm boundaries, night cap, public holiday, unparseable free text, non-SG device timezone |
| M3 | `api-schemas.ts` + server: providers (live + fixture), `store.ts`, availability refresh with lock, `/api/carparks`, `/geocode`, `/reverse`, `/health` | `PROVIDER_MODE=fixture npm run dev` serves results with no credentials; tests cover stale-on-failure, 503-when-never-loaded, and 20 parallel requests on an expired snapshot causing exactly one provider fetch; tokens absent from all responses |
| M4 | Web shell: tokens, dark mode, top bar, List/Map toggle, empty and loading states | Playwright: renders at 320, 375, 412px with no horizontal overflow; axe passes |
| M5 | Search + results list + card details | E2E: search "Ang Mo Kio Hub" → ranked cards with price, lots, status, walk; Directions link correct |
| M6 | Filters sheet + URL state | E2E: change 1h→4h changes prices; hide-full removes 0-lot carparks; reload keeps filters |
| M7 | Map view: OneMap tiles, attribution, status pins, clustering, selection sync | E2E: no requests to any non-OneMap tile host; tapping a pin opens its card |
| M8 | Geolocation | E2E with mocked geolocation: granted, denied, timeout, outside Singapore, each with exact v1 copy; no prompt before tap |
| M9 | PWA + resilience: manifest, offline shell, stale banner, retry | Lighthouse mobile: Performance ≥ 85, Accessibility ≥ 95, installable; offline reload shows last results with banner |
| M10 | Production deploy on Vercel with Upstash Redis connected + docs | Production URL works on a real phone; Vercel logs show at most one data.gov.sg fetch per minute under load; README fresh-clone-to-running in under 5 minutes |

---

## 12. Open questions for you

1. Is a PWA (home-screen install, no app store) acceptable for now? (assumption A1)
2. Hosting: decided, Vercel. Will this ever be commercial (ads, payments, a business)? Vercel's free Hobby plan is non-commercial only; commercial use needs Pro.
3. GitHub repository: decided, https://github.com/Joel-Wong0794/parking_app (public, empty as of 1 December 2026).
4. Is dropping the OneMotoring rates view from this release acceptable, with official URA/LTA APIs as the later path?
5. Name: keep "Parkwise" as a placeholder; renaming touches only `src/web/brand.ts`, the PWA manifest and the README.

---

## 13. Karpathy-guidelines review log

Checked against the installed `karpathy-guidelines` skill after the first draft.

| Principle | Finding | Change |
|---|---|---|
| Simplicity first | Four-package monorepo (`apps/*`, `packages/core`, `packages/contracts`) is too much config for one small app | One package with `web`, `server`, `shared` folders |
| Simplicity first | `Cache` interface "for Redis later" is an abstraction with one implementation | Plain `cache.ts`. Superseded by the Vercel decision below: `store.ts` now has two real implementations (Redis, in-memory for local/tests) |
| Simplicity first | React Router plus an `/about` page nobody asked for | No router; one screen |
| Simplicity first | Sentry, Renovate, nightly smoke runs: extra services to set up and watch | Server logs, built-in Dependabot, smoke test by hand before release |
| Simplicity first | Nine docs files | Six; architecture and data sources folded into README |
| Simplicity first | `/api/v1` versioning with a single client that ships with the server | `/api` |
| Think before coding | Hosting, PWA vs. store, GitHub, OneMotoring removal are assumptions | Listed in sections 3 and 12; to confirm before M0 |
| Goal-driven execution | Each milestone needs a runnable check | Every row in section 11 has one; domain logic written test-first |
| Surgical changes | Applies during the build | Each milestone is its own small pull request; no drive-by refactors |
| Think before coding | Switching to Vercel (user decision): function instances share no memory, so the in-memory cache, "once per minute" limit, last-good fallback and token cache would silently fail. CDN caching alone cannot cover `/api/carparks` because each location is a different URL | Upstash Redis added as the one shared store; CDN caching only for geocode/reverse; Dockerfile dropped; Fastify replaced by Hono |
