# 004: Host on Vercel with Upstash Redis for shared state

Date: 2026-12-01 · Status: accepted

**Context.** The owner chose Vercel. Vercel Functions start and stop on demand and share no memory, so
an in-memory cache cannot guarantee "fetch data.gov.sg at most once a minute", keep the last good data,
or hold the OneMap token. CDN caching alone cannot help `/api/carparks`, whose URL differs per location.

**Decision.** Hono app behind one Vercel Function (`api/index.ts`) in Singapore (`sin1`). Upstash Redis
holds the availability snapshot, a refresh lock and the OneMap token (`src/server/store.ts`). Geocoding
responses use CDN caching (`s-maxage`). Locally and in tests, `store.ts` uses an in-memory map.

**Consequences.** One extra service and secret to manage. Each `/api/carparks` call reads the snapshot
(roughly 150 KB) from Redis; watch Upstash usage. Hono also runs as a plain Node server, so moving to a
container host later is small.
