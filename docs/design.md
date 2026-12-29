# Design

Direction (from the v1 spec): calm, utilitarian and trustworthy. No gradients, glows, emoji or
decorative illustration. One accent colour. Flat surfaces with 1px borders. Lots free and walking
time are the largest text on every card, with price beside them when prices differ. HDB rates are
flat, so when every carpark in the list costs the same, the count line states it once ("all S$1.20
for 1h") and the cards drop the repeated price; Details always lists the estimated cost.

## Tokens

All colours, spacing and type sizes are CSS custom properties in `src/web/styles/tokens.css`. Dark
mode redefines tokens only; components never special-case the theme. Status colours meet WCAG AA
contrast in both themes.

## Layout

- **Phones (< 768px):** header, then search, then one row with parking time (1h–4h, 1h by default, always in view
  because it changes every price) and the Filters button with its summary, then the map or the
  list, switched by a List/Map bar at the bottom (thumb reach). Phones open on the map. The first three
  carparks of the list sit in a strip over its lower half, one card at a time with the edge of the next in
  view: label, status, price, lots free, walk, a one-line reason, "Navigate with …" and Details. The strip
  moves sideways only. Its card and pin are highlighted together, and its pins never join a cluster.
  Tapping another pin shows that carpark's card alone; × or a tap on the map closes it, and "Show picks"
  brings the strip back. "Show on map" in a list card's Details selects that carpark on the map.
  Errors, delayed data and empty results show in the strip's place, with the same buttons as in the list.
- **Labels:** "Top pick" only for a carpark that seems to have space. When none does, the first card says
  "Best chance" and warns. A full, unknown or not-allowed carpark is never called a pick.
  "Use my location" centres the map on you at street level and shows every carpark in view.
- **Map pins:** status colour and lots free. Malls and developments are shopping bags (a handle on top); HDB and URA
  carparks are rounded rectangles; groups of nearby carparks are circles.
- **Wider screens:** 420px results column beside the map; the List/Map bar is hidden.
- Filters open in a bottom sheet (`<dialog>`), so they never squeeze the results area.
- Safe areas (`env(safe-area-inset-*)`) are respected for notches and home indicators.

## Copy rules

- Sentence case. "lots free", never "slots" or "spaces". Times like "11:41 am". Money like "S$2.40";
  zero is "Free".
- Availability is never stated as certain: "Availability is a snapshot and can change quickly."
- Error and empty-state wording follows the v1 spec exactly (see `docs/v1-build-instructions.md` §2.2, §7.5).

## Accessibility

- Search uses the ARIA combobox pattern; Up/Down/Enter/Escape work.
- Details are disclosures (`aria-expanded`, `aria-controls`); Escape closes and returns focus.
- The map is supplementary: everything on it is also in the list.
- Previous and next buttons (44px) move the strip, so swiping is never the only way; the card they reach is
  read out. The navigate button stays in view when Details make the card scroll.
- A polite live region says "Results updated" at most once a minute.
- Touch targets are at least 44px. `prefers-reduced-motion` turns off fades and smooth scrolling.
- The e2e suite runs axe on key screens and fails on serious or critical issues.
