# 010: List carparks that no live feed covers

Date: 2026-12-29 · Status: accepted

**Context.** The app listed a carpark only if it was in HDB's list or in the LTA DataMall feed. Hospitals
are in neither, so a search for the National Cancer Centre showed no carpark there. LTA OneMotoring lists
rates for three Singapore General Hospital (SGH) carparks, but without locations, and they are out of
date: it has Carpark H at $1.14 an hour, while SGH's own page says $2.40 and that the multi-storey part
has been closed to cars since 1 July 2026.

**Decision.** Record such carparks by hand in `data/site-carparks.json`: location, rates as the operator's
own page words them, a link to that page and the date it was read. They appear with the status "No live
count" and stay in the main list. "Unknown" still means a count is missing or too old, and still moves a
carpark to the Unavailable group. Best value ranks them after carparks known to have space and before those
nearly full, and never says they have space. A carpark whose listing says "No Entry" when the visit starts is "not
allowed".

**Consequences.** Nothing refreshes this file: re-read each operator's page now and then and update
`checkedOn`. The file suits a handful of places. Adding the hundreds of OneMotoring carparks that have
rates but no location needs a scripted OneMap lookup, a check against DataMall for duplicates, and a
decision on how far to trust OneMotoring's older rates.
