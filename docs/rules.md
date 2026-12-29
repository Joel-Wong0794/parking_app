# Business rules

Each rule links to its code and the test that proves it. Change the test first.

## Availability status (car lots only)

Code: `src/shared/domain/status.ts` · Test: `status.test.ts`

| Status      | Rule                                    |
| ----------- | --------------------------------------- |
| Unknown     | No car-lot data, total lots is 0, or the count is over 60 minutes old (or its time is unreadable) |
| Full        | 0 lots free                             |
| Almost full | 1–4 lots free, or under 5% of total     |
| Plenty      | 20+ lots free and at least 20% of total |
| Limited     | Anything else                           |
| No live count | No feed covers the carpark (`data/site-carparks.json`, or a URA carpark DataMall does not count) |

Without a published total (LTA DataMall carparks: malls, developments, URA), the status comes from the
count alone: 0 Full, 1–4 Almost full, 5–19 Limited, 20+ Plenty. These carparks have no fill bar.

Every status shows a text label and a distinct shape, never colour alone.

The card's bar fills with the share of lots free (`freeShare`), coloured by status, so a fuller bar
always means more space.

A count over 60 minutes old (`STALE_LOTS_MS`) is still shown, muted, as "Last counted <time>", with the
day added when it is not today. In a recorded live feed about 1.5% of carparks were that old.

## Lots over the past 30 minutes

Code: `src/shared/domain/lot-trend.ts`, `src/server/trends.ts` · Test: `lot-trend.test.ts`, `app.test.ts`

- HDB: `/api/trends` reads data.gov.sg's snapshot at the current 10-minute boundary and the three before
  it (its `date_time` parameter). Each snapshot is cached for an hour and shared, since it never
  changes. A snapshot that fails to load leaves a gap and is retried by the next request.
- Malls, developments and URA carparks: LTA DataMall keeps no history, so the server records the first
  DataMall count in each 10-minute slot (kept for an hour). Every live refresh records, and a QStash
  schedule calls `/api/record` every 10 minutes from 7:00 am to 11:50 pm so slots fill in while nobody
  has the app open. `/api/record` fetches DataMall only, and nothing when its slot is already recorded.
- The card compares the current count with the one at the boundary 30 minutes before the current one
  (so 30 to 40 minutes back): under 3 lots or under 5% of the total is "→ Steady for 30 min",
  otherwise "↑ N in 30 min" or "↓ N in 30 min". A fall of at least 5 lots and 10% of the total adds
  ", filling fast" in amber. Without a published total (DataMall), only the lot counts apply.
- The change is net: cars arriving and leaving in between cancel out.
- No count from 30 minutes ago, or a count over 60 minutes old, means no trend. Details show a small
  line of the counts and "<then> → <now> lots free".
- Trends feed "running out" in Best value (see Ranking). They load after the list, so the order may change
  once when they arrive, and is then held (see "Holding the order").

## Parsing data.gov.sg availability

Code: `src/server/providers/datagov.ts` · Test: `datagov.test.ts`

- Counts arrive as strings and are converted to integers; non-numbers are skipped.
- Only lot type `C` (cars) is used. Carparks without a `C` entry are skipped.
- A carpark number can appear twice; the most recently updated record wins.
- Carpark numbers not in `data/carparks.json` are ignored and counted in the logs.

## Parsing LTA DataMall availability

Code: `src/server/providers/lta.ts` · Test: `lta.test.ts`

- Pages through `CarParkAvailabilityv2` 500 records at a time (`$skip`); any failed page fails the fetch.
- Keeps lot type `C` from agencies `LTA` and `URA`. `HDB` records are skipped: data.gov.sg has their totals.
- Ids are `<agency>-<CarParkID>` (e.g. `LTA-12`), so they never clash with HDB carpark numbers.
- Skips records whose `Location` is not "lat lng" inside Singapore, and negative counts. A repeated id
  keeps the first record.
- Counts have no time of their own; `updatedAt` is the fetch time.
- If LTA DataMall fails but data.gov.sg works, HDB stays live and LTA carparks keep their last counts,
  which turn Unknown after 60 minutes. Without `LTA_ACCOUNT_KEY`, there are no
  malls, and URA carparks show "No live count".

## Estimated cost

Code: `src/shared/domain/pricing.ts`, rates in `tariffs.ts` · Test: `pricing.test.ts`

- The visit is split into 30-minute blocks; a partial block is charged in full.
- Each block is priced by the rule in force when it starts (so 5:00 pm and 10:30 pm split a visit).
- Standard rate S$0.60 per block. Central-area carparks: S$1.20 per block Mon–Sat 7:00 am–5:00 pm.
- Night blocks (10:30 pm–7:00 am) are summed per night and capped at S$5 when the carpark offers
  night parking. Without a night scheme there is no cap and a caveat is shown.
- Free parking ("SUN & PH FR 7AM-10.30PM" and similar) makes blocks free on Sundays and public holidays
  inside the window. Unrecognised text is never treated as free; it adds a caveat.
- URA carparks are priced from URA's own rates (see below). Malls and developments, and URA carparks
  URA lists no rate for, are priced from their LTA OneMotoring listing when one matches. Otherwise
  their cost is "Not listed" (`UNLISTED`).
- Season-only carparks and visits outside short-term hours are "not allowed" and go to the Unavailable group.
- All times are Singapore time (UTC+8, no daylight saving), whatever the device timezone.

## URA carpark rates

Code: `src/shared/domain/ura-rates.ts`, data in `data/ura-rates.json` and `data/ura-carparks.json` ·
Test: `ura-rates.test.ts`, `ura.test.ts`, `app.test.ts`

- Rates come from the URA Data Service ("Car Park List and Rates"), recorded with
  `npm run data:ura-rates`. They join to DataMall URA carparks by code: URA's `ppCode` is DataMall's
  `CarParkID` (all 90 URA carparks in the feed matched on 6 Dec 2026).
- DataMall counts only about 90 of URA's 657 carparks. The rest come from URA's own list
  (`data/ura-carparks.json`) with their name, location and total lots, and show "No live count". When
  DataMall does count one, its live entry is used instead, so no carpark is listed twice.
- A carpark with several map points, such as a long street, is placed at the first one. One without a
  point is left out.
- URA lists car rates as time bands, each with a weekday, Saturday and Sunday/public-holiday price per
  N minutes. "$0.00 per 0 mins" is free.
- The visit is split into 30-minute blocks (the last partial block is charged in full). Each block is
  priced by the band and day type it starts in.
- A charge covering 2 hours or more at once is a cap, such as "$5.00 per 510 mins" overnight. It limits the
  total of the blocks inside one occurrence of its window; blocks after midnight belong to the window
  that began the evening before.
- If any block has no listed rate, there is no estimate and the carpark shows "Not listed".
- Details list every band, and the map credits "Rates: URA".

## Mall rates from LTA OneMotoring

Code: `src/shared/domain/mall-rates.ts`, data in `data/mall-rates.json` · Test: `mall-rates.test.ts`

- Rates are recorded with `npm run data:mall-rates` (OneMotoring's text, unchanged) and matched to
  DataMall carparks by name: case, punctuation, a leading "The" and "Shopping Centre"/"Mall"/"Building"
  are ignored, plus a short alias list (e.g. "VivoCity P2" → "Vivocity"). No match → "Not listed".
- The day type is taken at the start of the visit: Sunday or public holiday, Saturday, or weekday.
  "Same as weekdays" and "Same as Saturday" are followed. Weekday rates combine both weekday columns.
- An estimate is given only when the whole visit falls inside one listed time band and that band's rule
  is one of: free, per entry, per hour, per N minutes, per minute, a first-hour(s) price plus a price per
  later block or per minute, or a "first hour … sub. N min" rule. Common spellings are read too ("Daily:",
  "6.00am to 5.59pm", "S$", "60¢", "half hourly", "per 10 min block"). Anything else (day-of-week
  splits, caps, surcharges, a visit crossing bands) shows "See rates" and the listed text in Details
  instead of a guess.
- When bands in the weekday and evening columns both cover the visit, they must give the same price, or
  there is no estimate: the second often adds a cap ("7.00pm-10.30pm: $2 maximum"). An evening price
  with no hours ("$7.00/entry") only fills in where the weekday column has none.
- First-entry rates (IMM: "First hour - Free (first entry only)") are priced as the day's first entry,
  and the card says "Assumes this is your first entry today."
- Every mall card links to its OneMotoring page, and the map credits "Rates: LTA OneMotoring".

## Carparks with no live count

Data: `data/site-carparks.json` · Tests: `carpark-data.test.ts`, `mall-rates.test.ts` · Decision 010

- Hospitals and similar carparks that neither HDB nor LTA DataMall covers. Location, rates and the date
  they were read (`checkedOn`) are recorded by hand from the operator's own page.
- They are priced by the mall-rate rules above and never show lots, a trend or a fill bar. The card links
  to the operator's page.
- "$0.036 per min, $2.18 per hr" is one price said twice, charged by the minute at the hourly figure. If
  the two differ by more than rounding (3 cents an hour), there is no estimate.
- A listing that says "No Entry" at the time the visit starts makes the carpark "not allowed", such as SGH
  Carpark G on weekdays before 5:30 pm.

## Ranking

Code: `src/shared/domain/ranking.ts` · Test: `ranking.test.ts`

- Unavailable group: Unknown, not allowed, or Full while "Hide full" is on. Sorted by distance.
  "No live count" is not Unavailable: it stays in the main list, and sorts last in Most space. If one leads Best value, it is a "Best chance", not a "Top pick".
- Searched place's own carpark (`src/shared/domain/destination-carpark.ts`): the nearest carpark whose
  name matches the place ("IMM Building", "Blk 285E Toh Guan Road"), else the nearest within 100 m. It
  is always in the main list, labelled "At your destination", whatever its status and the filters. In
  Best value it takes its ranked place, but never lower than third; when it had to be moved up, it shows
  no rank. The other sorts put it first. Not for "Current location" or a map area.
- Best value puts carparks in four groups, in this order (`spaceGroup`):

  | Group          | What is in it                                               | Order inside the group                          |
  | -------------- | ----------------------------------------------------------- | ----------------------------------------------- |
  | Clear space    | Plenty or Limited, not running out, with an estimated price | Lowest total, then most lots free, then nearest |
  | Price unknown  | The same, without an estimated price                        | Nearest                                         |
  | No live count  | No feed covers it, so it may be full                        | Nearest                                         |
  | Space in doubt | Almost full, running out, or full with "Hide full" off      | Most lots free, then nearest                    |

- Total = estimated cost + 40 cents per minute of walking (`WALK_CENTS_PER_MINUTE`), from the unrounded
  distance. S$3.00 at the destination therefore beats S$1.20 with a 6-minute walk. It is only for
  sorting and is never shown.
- Running out (`isRunningOut`): losing as many lots again as in the past 30 minutes would leave the
  carpark Almost full or Full. No count from 30 minutes ago means not running out. This is separate from
  the "filling fast" text: 350 to 300 of 500 lots is filling fast, but still leaves plenty of space.
- A scheduled start skips the space test, since lots free now say little about a later visit: priced
  carparks sort by total, then unpriced ones by distance.
- "Not listed" prices sort after every priced carpark in Cheapest. "Free parking only" and "Night
  parking" remove them, since neither can be confirmed.
- Cheapest: cost, then most lots free, then distance.
- Closest: distance, then cost. Most space: lots free, then distance.
- "Free parking only" and "Night parking" remove non-matching carparks entirely. When that leaves no
  carparks, the empty state names the filter and offers to show the carparks it removed.

## Holding the order

Code: `src/web/results/held-order.ts`, `useHeldOrder.ts` · Test: `held-order.test.ts`, `e2e/best-pick.spec.ts`

- Results are ranked at once, without waiting for trends. The order is held when the trends arrive or fail,
  after 3 seconds (`HOLD_AFTER_MS`), or as soon as the user taps, scrolls or types in the results.
- While held, counts and statuses keep updating, but no card moves, even when a carpark becomes full.
  Carparks that were not there before go after the held ones. Nothing is held while no carpark can be used.
- When a fresh ranking would start with another carpark that can be used, "Picks changed · Update" appears. Nothing moves
  until it is tapped.
- A new search, map area, radius, parking time, start, sort or filter, and the Refresh button, rank again.
  Refresh keeps a carpark the user chose; the others select the first pick.
- When a later trends request fails, the previous slot's counts are used for one more slot (10 minutes).

## Distance

Code: `src/shared/domain/geo.ts`. Straight-line (haversine) distance, shown as "approx. walk" at
80 m per minute. Positions are rounded to 4 decimals (about 11 m) before leaving the device.

## Coordinates

Code: `scripts/svy21.ts` · Test: `svy21.test.ts`. SVY21 (EPSG:3414) to WGS84 with proj4. Every carpark
must fall inside Singapore's bounds or the build script drops and reports it.
