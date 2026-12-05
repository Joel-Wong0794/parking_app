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

Without a published total (LTA DataMall carparks: malls, developments, URA), the status comes from the
count alone: 0 Full, 1–4 Almost full, 5–19 Limited, 20+ Plenty. These carparks have no fill bar.

Every status shows a text label and a distinct shape, never colour alone.

The card's bar fills with the share of lots free (`freeShare`), coloured by status, so a fuller bar
always means more space.

A count over 60 minutes old (`STALE_LOTS_MS`) is still shown, muted, as "Last counted <time>", with the
day added when it is not today. In a recorded live feed about 1.5% of carparks were that old.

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
  which turn Unknown after 60 minutes. Without `LTA_ACCOUNT_KEY`, only HDB carparks are listed.

## Estimated cost

Code: `src/shared/domain/pricing.ts`, rates in `tariffs.ts` · Test: `pricing.test.ts`

- The visit is split into 30-minute blocks; a partial block is charged in full.
- Each block is priced by the rule in force when it starts (so 5:00 pm and 10:30 pm split a visit).
- Standard rate S$0.60 per block. Central-area carparks: S$1.20 per block Mon–Sat 7:00 am–5:00 pm.
- Night blocks (10:30 pm–7:00 am) are summed per night and capped at S$5 when the carpark offers
  night parking. Without a night scheme there is no cap and a caveat is shown.
- Free parking ("SUN & PH FR 7AM-10.30PM" and similar) makes blocks free on Sundays and public holidays
  inside the window. Unrecognised text is never treated as free; it adds a caveat.
- LTA DataMall carparks are priced from their LTA OneMotoring listing (see below) when one matches;
  otherwise their cost is "Not listed" (`UNLISTED`).
- Season-only carparks and visits outside short-term hours are "not allowed" and go to the Unavailable group.
- All times are Singapore time (UTC+8, no daylight saving), whatever the device timezone.

## Mall rates from LTA OneMotoring

Code: `src/shared/domain/mall-rates.ts`, data in `data/mall-rates.json` · Test: `mall-rates.test.ts`

- Rates are recorded with `npm run data:mall-rates` (OneMotoring's text, unchanged) and matched to
  DataMall carparks by name: case, punctuation, a leading "The" and "Shopping Centre"/"Mall"/"Building"
  are ignored, plus a short alias list (e.g. "VivoCity P2" → "Vivocity"). No match → "Not listed".
- The day type is taken at the start of the visit: Sunday or public holiday, Saturday, or weekday.
  "Same as weekdays" and "Same as Saturday" are followed. Weekday rates combine both weekday columns.
- An estimate is given only when the whole visit falls inside one listed time band and that band's rule
  is one of: per entry, per hour, per N minutes, per minute, or a first-hour(s) price plus a price per
  later block. Anything else (day-of-week splits, caps, surcharges, a visit crossing bands) shows
  "See rates" and the listed text in Details instead of a guess.
- Every mall card links to its OneMotoring page, and the map credits "Rates: LTA OneMotoring".

## Ranking

Code: `src/shared/domain/ranking.ts` · Test: `ranking.test.ts`

- Unavailable group: Unknown, not allowed, or Full while "Hide full" is on. Sorted by distance.
- "Not listed" prices sort after every priced carpark in Best value and Cheapest. "Free parking only"
  and "Night parking" remove them, since neither can be confirmed.
- Best value: cost, then distance, then most lots free.
- Cheapest: cost, then most lots free, then distance.
- Closest: distance, then cost. Most space: lots free, then distance.
- "Free parking only" and "Night parking" remove non-matching carparks entirely. When that leaves no
  carparks, the empty state names the filter and offers to show the carparks it removed.

## Distance

Code: `src/shared/domain/geo.ts`. Straight-line (haversine) distance, shown as "approx. walk" at
80 m per minute. Positions are rounded to 4 decimals (about 11 m) before leaving the device.

## Coordinates

Code: `scripts/svy21.ts` · Test: `svy21.test.ts`. SVY21 (EPSG:3414) to WGS84 with proj4. Every carpark
must fall inside Singapore's bounds or the build script drops and reports it.
