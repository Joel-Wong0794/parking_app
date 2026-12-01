# 002: List/Map toggle instead of a draggable bottom sheet

Date: 2026-12-01 · Status: accepted

**Context.** The v1 spec used a three-position draggable sheet over the map, plus nested scroll rules.
Three of its acceptance criteria existed only to police that sheet's scrolling. Draggable sheets are a
common source of mobile and accessibility bugs.

**Decision.** On phones, show the list or the map, switched by a bottom List/Map bar. Filters open in a
`<dialog>` sheet. Wider screens show both side by side.

**Consequences.** Simpler code and fewer scroll bugs. Users switch views with one tap instead of
seeing both at once. Revisit only if user testing asks for it.
