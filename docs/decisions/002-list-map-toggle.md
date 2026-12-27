# 002: List/Map toggle instead of a draggable bottom sheet

Date: 2026-12-01 · Status: accepted

**Context.** The v1 spec used a three-position draggable sheet over the map, plus nested scroll rules.
Three of its acceptance criteria existed only to police that sheet's scrolling. Draggable sheets are a
common source of mobile and accessibility bugs.

**Decision.** On phones, show the list or the map, switched by a bottom List/Map bar. Filters open in a
`<dialog>` sheet. Wider screens show both side by side.

**Consequences.** Simpler code and fewer scroll bugs. Users switch views with one tap instead of
seeing both at once. Revisit only if user testing asks for it.

**Update 2026-12-06.** Phones now open on the map, and tapping a pin shows the carpark's card floating
over the lower half of the map instead of switching to the list. The card is fixed, not draggable: it
is at most half the screen tall and scrolls inside itself when Details are open, so the scroll problems
above don't come back. The List/Map bar stays.

**Update 2026-12-28.** The map now opens with a strip of three suggested carparks in that place
([009](009-best-pick-strip.md)). It moves sideways only, with the browser's own scroll snapping, and is
still at most half the screen tall, so it is not a draggable sheet.
