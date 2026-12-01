# Parkwise: Consolidated Build Instructions

You are building a working prototype of a web app that helps drivers in Singapore find a nearby carpark that is both cheap and likely to have space. Follow this spec literally. Where the spec says "verify", check the live API response before coding against it. Where something is not specified, choose the simplest option and note it in the README.

Updated 1 December 2026. This is the main instruction set: it integrates compact cards, collapsed filters and unobstructed details directly into the layout, components, interactions and acceptance criteria. It also retains the accepted token-only OneMap setup and separate OneMotoring Rates view. No separate UI addendum is required. The original supplied specification is archived as `carpark-finder-spec-original.md`; external rates, endpoints and terms must still be reverified before a future rebuild.

## 1. Product definition

| Item | Decision |
|---|---|
| Primary user | A driver heading to a destination who wants the cheapest carpark nearby that still has free lots |
| Core question the app answers | "Where can I park near X for the next N hours, how much will it cost, and is there space right now?" |
| Platform | Responsive web app, mobile first (drivers use phones), usable on desktop |
| Coverage in this prototype | Live availability, map pins and nearby estimated-cost recommendations: HDB only. A separate Rates view displays OneMotoring tariffs without live lots or verified coordinates. |
| Out of scope | Accounts, payments, navigation turn-by-turn, reservations, native apps, historical prediction |
| Success for the prototype | A user can search a destination, see ranked carparks with live availability and an estimated cost, and open one in Google Maps or Waze, in under 15 seconds |

## 2. Data sources

| # | Source | Used for | Notes |
|---|---|---|---|
| 1 | HDB Carpark Availability, data.gov.sg dataset `d_ca933a644e55d34fe21f28b8052fac63` | Live lots available per carpark | Updated every minute. API key is optional but gives higher rate limits. Create one and keep it server side. |
| 2 | HDB Carpark Information, data.gov.sg dataset `d_23f946fa557947f93a8043bbef41dd09` | Address, coordinates, carpark type, free parking, night parking, gantry height, short term parking hours | Static, updated roughly monthly. Download once and cache. Coordinates are in SVY21 (Singapore's local projected coordinate system) and must be converted. |
| 3 | OneMap API (Singapore Land Authority), search endpoint | Turning a typed address or postal code into latitude and longitude | Needs a free OneMap account and an access token. See section 2.1. |
| 4 | OneMap API, reverse geocode endpoint | Turning the device's GPS position into a readable address label | Same token as above. |
| 5 | OneMap base map tiles | Base map layer in the browser | Show OneMap attribution at all times. |
| 6 | Browser Geolocation API | Finding the user's current position | Needs HTTPS (or localhost) and user permission. See section 2.2. |
| 7 | LTA OneMotoring parking-rate pages | Separate display-only Rates directory | Preserve raw tariffs and source dates; no availability, coordinate inference or HDB price replacement. See section 14. |

**Verify against the API spec file** (the dataset page offers "Download API Specs"): endpoint URL, optional `date_time` query parameter, and exact field names. The expected shape of the availability response, from the v1 endpoint, is:

```json
{
  "items": [{
    "timestamp": "2026-12-01T11:41:00+08:00",
    "carpark_data": [{
      "carpark_number": "HE12",
      "update_datetime": "2026-12-01T11:40:12",
      "carpark_info": [
        { "total_lots": "105", "lot_type": "C", "lots_available": "32" }
      ]
    }]
  }]
}
```

Rules for parsing:
- `total_lots` and `lots_available` arrive as strings. Convert to integers.
- `lot_type` values: `C` car, `H` heavy vehicle, `Y` motorcycle. Use `C` only. Ignore carparks with no `C` entry.
- Match availability to carpark information on `carpark_number` = `car_park_no`. Drop records that fail to match and log the count.
- Treat `total_lots = 0` as "no data", not "full".

### 2.1 OneMap integration (map base, search, reverse geocode)

OneMap is the only map provider in this app. Do not add Google Maps, Mapbox or OpenStreetMap tiles.

| Need | Endpoint (verify against https://www.onemap.gov.sg/docs/) | Called from |
|---|---|---|
| Access token | `POST https://www.onemap.gov.sg/api/auth/post/getToken` with the OneMap account email and password | Server only |
| Address search | `GET /api/common/elastic/search?searchVal={q}&returnGeom=Y&getAddrDetails=Y&pageNum=1` | Server proxy |
| Reverse geocode | `GET /api/public/revgeocode?location={lat},{lng}&buffer=40&addressType=All` | Server proxy |
| Base map tiles | `https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png` (also `Night`, `Grey`, `Original` styles) | Browser, directly by Leaflet |

Rules:
- Support the user's server-only `ONEMAP_ACCESS_TOKEN`. It takes precedence over account credentials and requires manual replacement on expiry; never promise automatic renewal in token-only mode.
- Optional automatic-renewal mode uses server-only `ONEMAP_EMAIL` and `ONEMAP_PASSWORD`. Cache the provider's `expiry_timestamp`, refresh 10 minutes early and retry once on HTTP 401. Follow actual provider expiry, not the original three-hour assumption.
- Never ship tokens, credentials or authentication responses to the browser. Base-map tiles need no token in the recorded implementation; reverify provider requirements before rebuilding.
- The browser calls only our own `/api/geocode?q=` and `/api/reverse?lat=&lng=` routes. The server adds the token, caches results for 24 hours (key = lowercased query or coordinates rounded to 4 decimals), and trims responses to `{ label, lat, lng, postal }`.
- If the tile URL or token requirement differs from the table above, follow the current OneMap docs and record the change in `CHANGELOG`.
- Tile layer settings: `maxZoom: 19`, `minZoom: 11`, `detectRetina: true`, and `maxBounds` set to Singapore (southwest 1.13, 103.55; northeast 1.50, 104.15).
- Required attribution string, always visible: `<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:20px;width:20px;"/>&nbsp;<a href="https://www.onemap.gov.sg/" target="_blank" rel="noopener noreferrer">OneMap</a>&nbsp;&copy;&nbsp;contributors&nbsp;&#124;&nbsp;<a href="https://www.sla.gov.sg/" target="_blank" rel="noopener noreferrer">Singapore Land Authority</a>`
- Use the `Default` tile style in light theme and `Night` in dark theme, switched by `prefers-color-scheme`.

### 2.2 Geolocation

The "Use my location" feature must work end to end, not just exist as a button.

**Flow**
1. On first load, do not prompt for permission. Show the "Use my location" button and wait for a tap. Prompting without a user action is poor UX and often auto-denied.
2. On tap, call `navigator.geolocation.getCurrentPosition` with `{ enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }`. Show the button in a loading state ("Locating...") while waiting.
3. On success:
   - Reject positions outside the Singapore bounds (lat 1.15 to 1.50, lng 103.60 to 104.10) with: "Your location is outside Singapore. Search for an address instead."
   - Call `/api/reverse` to get an address label. If that fails, use the label "Current location".
   - Set the destination to the coordinates, draw a blue accuracy circle using `coords.accuracy` (cap the drawn radius at 500 m), and fetch carparks.
   - Fill the search input with the label and mark it with a small location icon.
4. Optional "Follow me" toggle (default off): uses `watchPosition`, and re-queries only when the user has moved more than 150 m from the last query point. Clear the watch when toggled off or the page is hidden.
5. A "Recentre on me" control button on the map (bottom right, 44 by 44 px) re-runs step 2.

**Error copy (exact)**

| Error code | Message |
|---|---|
| `PERMISSION_DENIED` | "Location access is off. Allow it in your browser settings, or search for an address." |
| `POSITION_UNAVAILABLE` | "Can't get your position right now. Search for an address instead." |
| `TIMEOUT` | "Locating took too long. Try again or search for an address." |
| API not supported | Hide the button entirely. |

**Distinguish two points on the map and in the data:** the *origin* (user's real position, blue dot) and the *destination* (searched place, dark pin). When the user used geolocation, origin and destination are the same until they search something else. Walking distance on cards is measured from the destination. Add a small secondary line on each card, "1.2 km from you", only when a live origin exists.

**Privacy:** the position is held in memory only. Do not store it in `localStorage`, cookies or server logs. Send it to our server only as rounded coordinates (4 decimals) for the reverse geocode and carpark query.

**HTTPS:** geolocation only works on secure origins. State this in the README. For local development, `localhost` is fine.

## 3. Data pipeline

Build a small backend so the browser never calls data.gov.sg directly and the API key stays private.

1. **Startup job (run once, then monthly):** download the HDB Carpark Information dataset, convert each `x_coord`, `y_coord` from SVY21 (EPSG:3414) to WGS84 latitude and longitude, and store as `carparks.json`. Use `proj4` with this definition:
   `+proj=tmerc +lat_0=1.366666666666667 +lon_0=103.8333333333333 +k=1 +x_0=28001.642 +y_0=38744.572 +ellps=WGS84 +units=m +no_defs`
   Sanity check: every result must fall inside latitude 1.15 to 1.50 and longitude 103.60 to 104.10. Drop and log any that do not.
2. **Live fetch:** `GET /api/availability` on your server calls the data.gov.sg availability endpoint, caches the parsed result in memory for 60 seconds, and returns it. Never fetch more than once per minute regardless of client count.
3. **OneMap proxy routes:** `GET /api/geocode?q=` and `GET /api/reverse?lat=&lng=` as defined in section 2.1.
4. **Merged endpoint:** `GET /api/carparks?lat=&lng=&radius=&hours=` returns carparks within `radius` metres (default 1000, max 3000) of the point, each with distance, lots, status, estimated cost, and flags. Sorting is described in section 5.
5. **Failure handling:** if the live fetch fails, serve the last good response and set `stale: true` plus its timestamp. If there has never been a good response, return HTTP 503 with a plain message.

## 4. Pricing logic

The availability API has no prices. Do not invent per-carpark prices. HDB uses a fixed tariff, so estimate cost from carpark attributes and clearly label it "Estimated".

Put all rates in one config file `pricing.config.ts` so they can be changed without touching logic. Starting values (**verify against the current HDB website before shipping**):

| Condition | Rate |
|---|---|
| Standard HDB carpark, per 30 minutes | S$0.60 |
| Central area carparks, 7:00 am to 5:00 pm, Monday to Saturday, per 30 minutes | S$1.20 |
| Central area carparks, outside those hours | S$0.60 per 30 minutes |
| Night parking (10:30 pm to 7:00 am) | Cap the eligible night's calculated charge at S$5 when `night_parking = YES`; do not charge a flat S$5. Keep the cap in config. |
| Free parking | If `free_parking` text covers the visit window (for example "SUN & PH FR 7AM-10.30PM"), cost is S$0.00 for that window. |

Implementation notes:
- The dataset has no "central area" flag. Maintain a hand-written list of central-area carpark numbers in `central-area.json`. Start it empty, seed it with whatever you can confirm, and show no price premium for unlisted carparks. State this limitation in the README.
- Cost function signature: `estimateCost(carpark, startTime, hours) => { amount: number, basis: 'free' | 'standard' | 'central' | 'night', note?: string }`. Round up to the next 30 minute block. Handle a visit that crosses 5:00 pm or 10:30 pm by splitting into segments.
- Parse `free_parking` into a structured form (days, start, end). Unparseable text means "not free" plus a short visible warning such as "Check pricing in Details". Preserve the full explanation and raw rule in Details; never silently guess.
- Public holidays: include a small list of 2026 and 2027 dates in config.
- The user selects duration (1, 2, 3, 4 hours, or custom up to 12). Start time is "now" by default, with an option to set a time. Interpret scheduled dates/times in `Asia/Singapore`, regardless of device timezone.
- Exclude season-only carparks and visits outside known short-term operating hours. Document unmodelled peak/special tariffs, day caps, grace periods and electronic minute billing rather than claiming exact prices.

## 5. Ranking and status

**Availability status per carpark** (car lots only):

| Status | Rule | Colour token |
|---|---|---|
| Plenty | `lots_available >= 20` and `>= 20%` of total | `--status-good` |
| Limited | `lots_available >= 5` and not Plenty | `--status-warn` |
| Almost full | `1` to `4` lots, or under 5% of total | `--status-bad` |
| Full | `0` lots | `--status-full` |
| Unknown | No data or `total_lots = 0` | `--status-neutral` |

Never rely on colour alone. Pair every status with a text label and an icon shape.

**Default sort ("Best value"):**
1. Exclude Full and Unknown from the top results (show them in a collapsed "Unavailable" group).
2. Sort ascending by estimated cost for the chosen duration.
3. Break ties by walking distance, then by lots available descending.

**Alternative sorts** (dropdown in filters): "Closest", "Most space", "Cheapest". Persist only the sort choice in `localStorage`.

**Distance:** straight line (haversine) is acceptable for the prototype, labelled "approx. walk" and converted at 80 metres per minute. Do not claim routed walking time.

## 6. Tech stack

| Layer | Choice |
|---|---|
| Frontend | Vite, React 18, TypeScript (strict) |
| Map | Leaflet with `react-leaflet`, OneMap `Default` and `Night` tile layers (section 2.1) |
| Styling | Plain CSS with custom properties (design tokens). No UI kit, no Tailwind component presets. |
| State and fetching | TanStack Query, 60 second refetch interval, refetch on window focus |
| Backend | Node 20, Fastify or Express, single file service plus the cache |
| Tests | Vitest for cost estimation, SVY21 conversion, status rules, and parsing |
| Config | Server-only `.env`: `ONEMAP_ACCESS_TOKEN`, optional alternative `ONEMAP_EMAIL`/`ONEMAP_PASSWORD`, optional `DATA_GOV_SG_API_KEY`, and `PORT=3000`. Commit only a credential-free `.env.example`; omit `PORT` or give it a valid value, not an empty string. |

Folder structure:

```
/server
  index.ts
  onemap.ts            # token cache, search, reverse geocode
  availability.ts      # fetch, parse, cache
  carparks.ts          # load and convert static data
  pricing.ts
  pricing.config.ts
  central-area.json
/web
  src/
    components/ (SearchBar, ResultCard, ResultList, MapView, FilterBar, StatusBadge, EmptyState, ErrorBanner)
    components/ParkingRates.tsx
    lib/ (api.ts, format.ts, geo.ts, useGeolocation.ts)
    styles/ (tokens.css, base.css, components.css)
    App.tsx
/data
  carparks.json        # generated
  supplementary/onemotoring-rates.json
/scripts
  refresh-onemotoring.py
/docs
  carpark-finder-spec.md # these consolidated instructions
README.md
```

## 7. UX and UI specification

### 7.1 Design direction

Calm, utilitarian, and trustworthy, in the spirit of a transport authority or a good banking app. It should look designed by a person, not generated. Concretely:

- No gradients, glassmorphism, glows, drop shadow stacks, emoji, or decorative illustrations.
- No purple or neon accents. One accent colour only.
- Flat surfaces separated by 1px borders and spacing, not heavy shadows.
- Copy is short, plain, and specific. No exclamation marks, no "Oops", no marketing phrases.
- Numbers are the hero: price and lots available are the largest text on each card.

### 7.2 Design tokens (`tokens.css`)

| Token | Value |
|---|---|
| `--bg` | `#F6F7F9` |
| `--surface` | `#FFFFFF` |
| `--border` | `#DDE1E7` |
| `--text` | `#14181F` |
| `--text-muted` | `#5A6472` |
| `--accent` | `#0B5FFF` |
| `--accent-hover` | `#084BCC` |
| `--status-good` | `#12794A` |
| `--status-warn` | `#9A6200` |
| `--status-bad` | `#B42318` |
| `--status-full` | `#5A6472` |
| `--status-neutral` | `#626D7C` (contrast-adjusted from the original `#8A93A0`) |
| Radius | `6px` for inputs and buttons, `10px` for cards |
| Spacing scale | 4, 8, 12, 16, 24, 32 px |
| Font | `Inter`, falling back to `system-ui, -apple-system, Segoe UI, sans-serif` |
| Type scale | 12 / 14 / 16 / 20 / 28 px. Weights 400 and 600 only. |
| Numerals | `font-variant-numeric: tabular-nums` on all prices and lot counts |

All text and status colours must meet WCAG 2.1 AA contrast (4.5:1 for body text) against their backgrounds. Check and adjust values if any fail.

### 7.3 Layout

**Mobile (under 768px):** map fills the top 45% of the screen. A draggable bottom sheet holds the search bar, filters, and results list. Sheet has three snap points: collapsed (search bar only), half, and full. Tapping a map pin scrolls the list to that card and highlights it.

**Desktop (768px and above):** two columns. The left column is 420px wide and the right area is the map. Fit the sidebar within the available viewport height; do not impose a minimum height that pushes the footer offscreen.

**Scrolling:** search, filter disclosure and results share one vertically scrolling region with `min-height: 0`. Controls scroll away instead of staying fixed above a shrinking results viewport. Keep the sheet handle and footer outside this scroller, in normal flex layout—not overlaid on content. Expanded filters and long Details must remain reachable on short windows and mobile half/full sheets. No clipped actions or horizontal page overflow. Keep OneMap attribution visible.

**Header:** product name, Live HDB/Rates switch, and plain text "Updated 11:41 am" with a small refresh button in the live view. No logo graphic needed.

### 7.4 Components

**Search bar**
- Single input with placeholder "Search address, building or postal code".
- Debounce 300ms, show up to 5 suggestions from OneMap in a listbox.
- A "Use my location" button beside the input (location crosshair icon plus the text label on desktop, icon only with `aria-label` on narrow screens). Behaviour is defined in section 2.2.
- Suggestions come from `/api/geocode`. Each suggestion shows the building or place name in regular weight and the address and postal code in muted text.
- Selecting a result sets the destination, drops a distinct destination marker, and fetches carparks within the default 1000m radius.
- After selection, hide the introductory heading visually and do not repeat the destination below the input. Preserve an accessible page heading.

**Filters** (collapsed by default)

Use a keyboard-accessible disclosure labelled "Filters". Its compact summary shows duration, radius and sort, for example `2h · 1km · Best value`; reflect active scheduled/free/night/include-full settings without adding paragraphs. Opening reveals the controls below, in the shared scroll flow—not a fixed overlay. The expanded controls remain a horizontally scrollable row on mobile.

- Duration: segmented control `1h 2h 3h 4h Custom`
- Start: `Now` or a time picker
- Sort: dropdown with Best value, Closest, Most space, Cheapest
- Toggles: "Hide full", "Free parking only", "Night parking" (default on, off, off respectively)
- Radius: `500 m`, `1 km`, `2 km`

**Result card:** fewer words, with price and lots dominant. Keep primary information and actions above secondary details:

```
[Rank #]  Block 253 Ang Mo Kio Street 21                 [Status badge]

 S$2.40                 32                          6 min
 Estimated · 2h         lots free / 105              approx. walk
                       Updated 1 min ago            480 m

 [4px occupancy bar]
 Height limit 2.1 m                 (only if known)
 1.2 km from you                    (only with a live origin)
 Check pricing in Details          (only when a caveat requires review)

 [Directions]   [Details]
```

- Rank number only on the top 3 under Best value, otherwise omitted.
- Price line reads "Free" in `--status-good` when applicable, never "S$0.00". Retain `Estimated · {hours}h` for both paid and Free estimates.
- Always retain lots free/total, status text/icon, per-carpark update, approximate walking time and destination distance. Unknown lots are "—"/"Lots unavailable", never a fabricated zero.
- Add a thin 4px horizontal bar showing occupancy (filled portion = used lots), coloured by status. It supplements the text, never replaces it.
- Move type/system, free-parking rules and full pricing notes into Details. Keep vehicle height, origin distance and a short pricing-uncertainty warning visible when applicable; do not silently suppress caveats.
- "Directions" opens `https://www.google.com/maps/dir/?api=1&destination={lat},{lng}`. Offer Waze as a secondary option in the Details sheet: `https://waze.com/ul?ll={lat},{lng}&navigate=yes`.
- "Details" expands in place, without a modal or nested vertical scroller. Include full address, carpark number, type/system, short-term hours, night/free rules, gantry height, total lots, decks/basement, exact update time, full pricing note, flags and Waze. Retain "Price is an estimate based on standard HDB rates."
- Keep Directions/Details before expanded content. Opening reveals the toggle and first detail rows by minimally scrolling only the sidebar, without moving focus or scrolling the whole page/map. Every row and the final Waze action must be reachable.
- Details exposes expanded state and its controlled panel. Escape closes it and restores focus to a visible Details toggle. Escape inside open filters closes that disclosure and focuses its summary.

**Map**
- Pins are small rounded rectangles showing the lots count (for example "32"), coloured by status, not generic teardrops. Destination uses a distinct dark pin.
- Cluster pins when more than 40 are visible, using a simple grid cluster showing a count.
- Selected pin gets a 2px accent outline and its card gets the same outline.
- Map recentres to fit the destination plus the top 5 results on each search.
- Base map is OneMap (section 2.1). Attribution control visible at all times.
- Origin marker: blue dot with white ring and translucent accuracy circle. Destination marker: dark pin. Both can coexist.
- "Recentre on me" control button as in section 2.2.

**Status badge:** text label plus a leading shape icon (filled circle for Plenty, half circle for Limited, triangle for Almost full, square with a cross for Full, dashed circle for Unknown).

### 7.5 States

| State | Behaviour |
|---|---|
| Initial | Map centred on Singapore, search focused, helper line "Enter where you're going to see nearby carparks." |
| Loading | Skeleton cards (3) with no spinner overlay on the map |
| Results | Cards plus pins, count line "14 carparks within 1 km" |
| No results | "No carparks found within 1 km." Button "Search 2 km" |
| All full | "Every carpark within 1 km is full right now." Button "Widen search to 2 km" and the Unavailable group expanded |
| Stale data | Yellow-toned banner: "Live data is delayed. Showing figures from 11:20 am." |
| Server error | Banner: "Can't load availability. Try again." with a Retry button. Keep the last results visible if any. |
| Changed-query error | If a new destination/filter query fails, label retained cards: "Showing the last successful results. They may not match your latest search or filters." |
| Outside Singapore | Block with "This tool covers Singapore only." |

### 7.6 Interaction details

- List and map stay in sync on hover and selection.
- Changing any filter updates results without clearing the list, with a 150ms opacity change only.
- Auto refresh every 60 seconds. Update numbers in place with no layout shift. Show "Updated 11:41 am" and a subtle change indicator (a small up or down arrow with the delta, shown for 10 seconds) when lots change by 5 or more.
- Keyboard: all controls reachable by Tab, visible 2px accent focus ring, Escape closes suggestions/filters/details, Up and Down arrows navigate suggestions. Restored focus must remain visible, not hidden above the scroller or behind the footer.
- Touch targets at least 44 by 44 px.
- Respect `prefers-reduced-motion`: disable the sheet and fade animations.
- Respect `prefers-color-scheme`: provide a dark theme by redefining tokens only (no per-component overrides).

### 7.7 Copy rules

- Sentence case everywhere. No title case buttons.
- Use "lots free", not "slots" or "spaces".
- Times in 12 hour format with am and pm. Currency as `S$2.40`.
- Use compact labels such as `Estimated · 2h`, `lots free / 79` and `approx. walk`. Remove repeated metadata and generic explanatory paragraphs from collapsed cards; preserve their meaning in Details rather than truncating away important information.
- Do not state availability as certain. Under the list show: "Availability is a snapshot and can change quickly."

## 8. Accessibility checklist

- Semantic landmarks (`header`, `main`, `nav` where relevant). The list is a `ul` of `article` elements.
- Search suggestions use the ARIA combobox pattern.
- Map is supplementary: every pin's information is available in the list, so the map container gets `aria-label="Map of nearby carparks"` and the pins are not required for task completion.
- Live region (`aria-live="polite"`) announces "Results updated" after a refresh, throttled to once per minute.
- The shared scroll region is keyboard accessible and labelled. Disclosure controls expose their state; opening Details does not steal focus. Enlarged text must not cause filter/footer overlap or inaccessible actions.
- Verify with an automated axe scan and a manual keyboard pass.

## 9. Performance and reliability

- Static carpark data is bundled or fetched once and cached for 24 hours.
- Server filters by bounding box first, then haversine, so each request is sub-50ms.
- Client payload under 150 KB per search.
- Lighthouse targets on mobile: Performance 85 or higher, Accessibility 95 or higher.

## 10. Acceptance criteria

1. Searching "Ang Mo Kio Hub" (or any valid address) returns at least one result and a map centred correctly.
2. Every card shows lots free, total lots, status label, estimated cost for the selected duration, and distance.
3. Changing duration from 1h to 4h changes estimated costs consistently with section 4.
4. A carpark with `free_parking` covering the chosen window shows "Free".
5. A carpark with 0 car lots never appears in the main list when "Hide full" is on.
6. Disconnecting the network after one successful load keeps results on screen and shows the stale or error banner. If a changed destination/filter query fails, also show the explicit last-successful-results mismatch warning from section 7.5.
7. All SVY21 conversions land inside Singapore bounds. Unit test with at least 5 known carparks.
8. Unit tests pass for: cost estimation across the 5:00 pm and 10:30 pm boundaries, string to integer parsing, status thresholds, free parking parsing.
9. Keyboard only run through search, filter, and Directions works.
10. No console errors on load.
11. The map renders OneMap tiles, with OneMap attribution visible, and no requests go to any other tile provider.
12. OneMap tokens never appear in browser traffic or bundles. Account mode renews/retries as specified; token-only mode reports expiry safely and supports secure manual replacement without exposing the token.
13. Tapping "Use my location" with permission granted shows the blue dot, an address label, and carparks within 1 km. With permission denied it shows the exact message from section 2.2 and search still works.
14. A position outside Singapore is rejected with the specified message.
15. No permission prompt appears before the user taps the button.
16. Filters start collapsed with a current settings summary. Expanded duration/start/sort/radius/preferences remain usable, including custom duration and scheduled start. Verify scheduled times remain Singapore-local with a non-Singapore device timezone.
17. At 1024×556 desktop and mobile half/full sheets, search/filters scroll away and never cover or consume the results viewport. Check 390×844 half, 390×667 full and 320×568 narrow layouts, plus a 1280×600 window with text enlarged 25%; no clipped footer/actions, horizontal page overflow or page scrolling caused by Details.
18. Cards show the compact primary summary and actions before secondary content. Full type/system, free-parking rules and pricing explanations remain in Details; estimate, walking uncertainty, height and short review warnings remain visible as applicable.
19. Opening Details keeps focus and exposes its first rows. Its last row/Waze is scrollable into view. Escape restores a visible Details toggle; filter Escape restores its summary. Verify in light/dark themes with long content.
20. Rates-only listings remain separate from live HDB results. Check all seven categories, raw tariff preservation, search/pagination, source/retrieval dates, malformed-source/GST/reuse warnings and "Availability not supplied"; infer no lots or coordinates.

## 11. Build order

1. Server: load and convert static carpark data, unit test conversion.
2. Server: availability fetch, parse, cache, merged endpoint.
3. Pricing module with tests.
4. Frontend shell, tokens, layout without data.
5. Search, compact result cards and expandable Details within the shared sidebar scroller.
6. Map and sync with list.
7. Collapsed filter disclosure, controls, sorting and sort-only persistence.
8. OneMap token service, geocode and reverse proxy routes, OneMap tile layer.
9. Geolocation hook, origin marker, accuracy circle, error states.
10. Separate OneMotoring Rates view, snapshot/API and manual refresh tooling.
11. States, error handling and accessibility; verify short-screen/mobile scrolling, enlarged text and visible Escape focus.
12. README with run instructions (including OneMap modes and HTTPS), consolidated build instructions and known limitations.

## 12. Known limitations to document in the README

- Only HDB carparks have live availability, map pins and nearby visit-cost recommendations. The separate OneMotoring Rates directory supplies raw tariffs only, not private/mall availability or verified locations.
- Prices are estimates from the standard HDB tariff. Season parking and special carparks are not modelled.
- The central area list is manually maintained.
- Walking distance is straight line. OneMap also offers a routing endpoint, which could replace this in a later phase.
- OneMap direct tokens need manual replacement; automatic renewal requires account credentials. Reverify tile/endpoint paths at build time.
- Browser geolocation accuracy varies indoors and on desktop (Wi-Fi based positions can be hundreds of metres off).
- Availability for a few carparks can lag or show zero totals.
- Provider caches are per process in this prototype; multiple replicas need shared coordination to enforce a global fetch limit. Container refresh files are temporary; retain a bundled/versioned baseline.
- OneMotoring downloads are not operator verification or an open-data licence. Preserve GST/date uncertainty and obtain the appropriate LTA permission for republication.

## 13. Deliverables

A runnable repository with `npm install` and `npm run dev` starting both server and client, README, these consolidated instructions, tests passing under `npm test`, a short `CHANGELOG` and credential-free recreation documentation. Include `npm run check`/build results and focused scroll/keyboard evidence; distinguish fixture tests from live-provider verification and historical performance measurements. Never package active credentials, `.env`, Git credentials, dependencies or build caches. Keep publication status separate from saved-code status.

## 14. OneMotoring Rates directory and manual refresh

Provide a separate `/#rates` view and `/api/parking-rates?q=&region=all&offset=0&limit=20`. Search names, filter by category and paginate at 20 per page, capped at 50 records per API request. Expand weekday-before, weekday-after, Saturday and Sunday/public-holiday tariff text. Every listing says "Availability not supplied". A supplementary-data failure must not break live HDB, health or config routes.

The recorded 1 December 2026 baseline contains 424 source listings, not necessarily 424 unique physical facilities. Use these explicit official categories; do not infer a missing page number:

| Category | Key | Baseline listings | Source |
|---|---|---|---|
| Orchard | `orchard` | 66 | https://onemotoring.lta.gov.sg/content/onemotoring/home/owning/ongoing-car-costs/parking/parking_rates.1.html |
| Central, North & North East | `central-north-northeast` | 44 | https://onemotoring.lta.gov.sg/content/onemotoring/home/owning/ongoing-car-costs/parking/parking_rates.2.html |
| East | `east` | 39 | https://onemotoring.lta.gov.sg/content/onemotoring/home/owning/ongoing-car-costs/parking/parking_rates.3.html |
| South & CBD | `south-cbd` | 143 | https://onemotoring.lta.gov.sg/content/onemotoring/home/owning/ongoing-car-costs/parking/parking_rates.4.html |
| West | `west` | 45 | https://onemotoring.lta.gov.sg/content/onemotoring/home/owning/ongoing-car-costs/parking/parking_rates.5.html |
| Hotels | `hotels` | 63 | https://onemotoring.lta.gov.sg/content/onemotoring/home/owning/ongoing-car-costs/parking/parking_rates.6.html |
| Singapore Attractions | `attractions` | 24 | https://onemotoring.lta.gov.sg/content/onemotoring/home/owning/ongoing-car-costs/parking/parking_rates.8.html |

Preserve each source name and all four raw tariff cells, with only whitespace flattened. Keep malformed text unchanged and flag it for review; dashes mean unspecified, not zero/free. Preserve "same as" lineage rather than inventing prices. Record source URLs, checksums, page dates and SGT retrieval timestamps separately. The captured pages said 16 April 2026; downloading later does not verify each tariff. Show guide-only, possible-GST-exclusion and change-without-notice warnings.

Store the versioned snapshot at `data/supplementary/onemotoring-rates.json`. Do not assign HDB IDs, infer coordinates/lots, put these facilities on the map, calculate arbitrary visit prices or join them into live/cheapest recommendations.

Refresh only on an explicit ad hoc request—no recurring schedule. Recheck source terms/robots rules, pace requests and stop on access/schema failures without overwriting the last good snapshot. Stage raw HTML, CSV, JSON and a change report, then review added/changed/missing rows. Protect Excel CSV exports from formula execution without altering raw JSON/HTML.

```bash
python3 -m pip install -r scripts/requirements-onemotoring.txt
python3 scripts/refresh-onemotoring.py             # stage and review
python3 scripts/refresh-onemotoring.py --apply-data # explicitly apply supplementary data only
npm run check && npm test && npm run build
# Restart the server after an approved data update.
```

The scraper must not modify HDB data/pricing, geocode facilities, commit, publish or schedule itself. Load the snapshot per process and restart after applying an update. LTA's recorded terms require prior written permission for republication and restrict caching/linking/framing; robots compliance is not a reuse licence. No permission was obtained in this work. Recheck terms and obtain appropriate permission for public reuse.
