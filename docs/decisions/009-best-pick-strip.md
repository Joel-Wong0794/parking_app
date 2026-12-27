# 009: One trustworthy pick on the map, with two backups

Date: 2026-12-28 · Status: accepted

**Context.** People open Parkwise near the destination, still choosing a first carpark. "Best value"
sorted by price, then distance. Most HDB carparks cost the same, so the nearest one led even with two lots
left, and comparing the rest was up to the user.

**Decision.**

- Improve "Best value" itself instead of adding a second ranking, so the map and the list always agree. It
  puts carparks that clearly have space first, then adds 40 cents per minute of walking to the price
  (`docs/rules.md`). The owner prefers S$3.00 at the destination to S$1.20 with a 6-minute walk, so a
  minute is worth at least 30 cents.
- Use the 30-minute trends to see which carparks are running out. Trends load for every carpark found, not
  for the ranked list, because the ranking needs them.
- Hold the order once trends arrive, after 3 seconds, or when the user first touches it. A pick must not
  change under someone's thumb. A better one is offered with "Picks changed · Update".
- On phones, show the first three carparks in a strip over the map, each with a one-line reason.

**Turned down.** A separate "Best pick" beside the list (it could disagree with the list's first card). A
"Park now" screen (most work, and it hides the area). A stacked card and labels on the map, instead of the
strip. A height limit on the card (not critical; it stays in Details).

**Consequences.** The default order of the list changed. Walking time is a straight-line estimate, so the
order is only as good as that. A carpark without trend data counts as not running out. The JavaScript
budget went from 152 KB to 156 KB gzipped.
