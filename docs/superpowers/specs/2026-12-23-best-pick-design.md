# Best pick on the map

Date: 2026-12-23 · Status: approved · Size: small change (one pull request, several commits)

Plan: [2026-12-23-best-pick.md](../plans/2026-12-23-best-pick.md)

"Decided" means the user chose it. "Proposed" means it is Claude's call and open to change.

## Why

The user opens Parkwise near the destination, while still choosing a first carpark. Today they must
compare many carparks themselves. "Best value" sorts by price, then distance, then lots free. Most HDB
carparks cost the same, so the nearest one usually wins, even with 2 lots left.

## Goals

- Show one trustworthy first pick on the map, with a reason and one tap to navigate.
- Keep two backups one swipe away.
- Keep the map and the list in the same order.

## Non-goals

- Finding the user's location automatically, recent places and saved places.
- Alerts or rerouting while a navigation app is open.
- A vehicle height filter.
- Changes to the wide-screen layout. Wide screens get the new order only.

It fails if the pick changes under the user's thumb, or if a carpark with almost no space is shown as a
confident pick.

## Approaches

| Approach                       | Trade-off                                                          |
| ------------------------------ | ------------------------------------------------------------------ |
| **A. Improve "Best value"**    | One rule for map and list. The current list order changes. Decided |
| B. Add a separate "Best pick"  | The list is untouched, but the pick may not match its first card   |
| C. Add a new "Park now" screen | Fastest to read, but the most work, and it hides the area          |

For the screen, the user chose a swipeable strip over a stacked card and over labels on the map.

## The ranking rule ("Best value")

Carparks go into three groups, in this order:

| Group             | What is in it                                                  | Order inside the group       |
| ----------------- | -------------------------------------------------------------- | ---------------------------- |
| 1. Clear space    | Status Plenty or Limited, not running out, price known         | Lowest total, then most lots |
| 2. Price unknown  | Status Plenty or Limited, not running out, no price estimate   | Nearest                      |
| 3. Space in doubt | Almost full, running out, or full when "Hide full" is off      | Most lots free               |

- **Running out (proposed)** = the carpark would be Almost full 30 minutes from now if it loses as many lots
  again as in the last 30. "Filling fast" alone is not enough: a drop from 350 to 300 of 500 lots gets that
  label today, but still leaves plenty of space. The "filling fast" text on cards does not change.
- **Total** = estimated cost + 40 cents for each minute of walking. At 80 m per minute that is 0.5 cents
  per metre, using the unrounded distance. It is used for sorting only and is never shown as a price.
- The user prefers S$3.00 at the destination to S$1.20 with a 6-minute walk, so a minute is worth at least
  30 cents to them. 40 is proposed, kept as one named constant.
- **Price unknown (proposed).** Group 2 can lead only when group 1 is empty. A mall with 230 lots free and
  no price is a better first try than an HDB carpark with 2. Its card says "See rates".
- **Start later (proposed).** Lots free now say little about a later visit, so a scheduled start skips the
  space test: priced carparks sort by total, then unpriced ones by distance.
- The other three sorts do not change. The Unavailable group does not change.

### The destination's own carpark (proposed)

Today it always leads the list. In "Best value" it will take its ranked place instead, but never lower
than third, so it is always in the strip. It keeps the "At your destination" label. The other sorts still
put it first. A full, unknown or not-allowed carpark is never labelled as a pick.

## The strip (phones, map view)

- The strip shows the first three carparks of the list, whatever the sort. It replaces the single floating
  card when results arrive.
- Each card shows the name, status, price, lots free, walk, a one-line reason, a large navigate button and
  Details. "1 of 3" and the edge of the next card show that there is more.
- The height limit is not on the strip card (decided: not critical). It stays in Details.
- It moves sideways only, using the browser's own scroll snapping and no new library. It is at most half the
  screen tall. This keeps to decision 002.
- 44px previous and next buttons mean swiping is never the only way.
- The card in view and its pin are highlighted together. The three pins are never merged into a cluster.
- Tapping one of the three pins moves the strip to its card. Tapping any other pin shows that carpark's card
  alone. Tapping the map closes the card. In both cases a "Show picks" button brings the strip back.
- On phones, "Can't load availability", "Live data is delayed", "Every carpark is full" and "No carparks found"
  show only in the list today. The map shows them too, where the strip sits, with the same buttons (Retry,
  Widen search).

First card label:

| Situation                                | Label                                                   |
| ---------------------------------------- | ------------------------------------------------------- |
| "Best value", first card in group 1 or 2 | Top pick                                                |
| "Best value", first card in group 3      | Best chance, with "No nearby carpark clearly has space" |
| "Best value" with a later start          | Best value                                              |
| Any other sort                           | The name of the sort, such as "Closest"                 |

### The reason line

It is a plain comparison built from the same numbers as the ranking. Examples:

- "Nearest has only 2 lots free."
- "S$1.80 more than the cheapest, but 6 min closer."
- Backups compare with the pick: "Same price, 1 min further."

### Navigate button (proposed)

The button names the app: "Navigate with Google Maps" at first. Details offers the other app. Using either
one remembers it on the device (the app name only, no location).

## When the order may change

1. Results arrive and are ranked without trends, so the list is never delayed.
2. If trends arrive within 3 seconds, the order may update once.
3. The order is then held for the strip and the list. A tap, swipe or scroll holds it sooner. Counts and
   statuses keep updating on the cards, including at each one-minute refresh.
4. If fresh data would give a different top pick, a "Picks changed · Update" button appears. Nothing moves
   until the user taps it.
5. A new search, area, parking time, start, filter or sort, or the Refresh button, ranks again.

Trends load for every carpark found, not for the ranked list. Otherwise ranking would need trends and trends
would need the ranking.

A carpark without trend data counts as not running out.

## What it touches

| Area                                            | Change                                                      |
| ----------------------------------------------- | ----------------------------------------------------------- |
| `src/shared/domain/ranking.ts`                  | Groups, total, destination carpark's place                  |
| `src/shared/domain/` (new file)                 | Reason line, as a pure function                             |
| `src/web/results/useCarparkResults.ts`          | Passes trends to the ranking and holds the order            |
| `src/web/App.tsx`, `src/web/map/MapView.tsx`    | Strip instead of the single card, pins kept out of clusters |
| `src/web/results/`                              | New strip component, navigate button on the card            |
| `docs/rules.md`, `docs/design.md`, decision 002 | New ranking rule, strip, and why it is not a sheet          |
| `docs/architecture.excalidraw`                  | The search steps, because trends now affect the order       |

No API, server, Redis or data file changes.

## Limits to know

- After "Use my location", walks are measured from the user, so the pick favours carparks closest to them.
- Walking time is a straight-line estimate, so the total is only as good as that.
- CI limits JavaScript to 152 KB gzipped. The current size was not measured for this design.
- The "Best chance" and "See rates" cards were only mocked up in the stacked layout, not in the strip.

## Done when

- Unit tests written first cover: S$3.00 at 0 m beats S$1.20 at 480 m; a farther carpark with space beats a
  nearer one that is almost full or running out at the same price; 350 to 300 of 500 lots is not running
  out; groups 2 and 3; a later start; the destination's carpark never below third; every reason line.
- Browser tests cover: swipe, previous and next, pin taps, "Show picks", the held order, "Picks changed",
  the error and empty messages on the map, and the remembered navigation app.
- The strip is checked at 320px and 375px wide, in light and dark mode, with no serious axe issues.
- `npm run check`, `npm run e2e` and the bundle size check pass.

## Left to the builder

Exact spacing, wording of the remaining reason lines, component names and how the held order is stored.
