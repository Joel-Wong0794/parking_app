# Design

Direction (from the v1 spec): calm, utilitarian and trustworthy. No gradients, glows, emoji or
decorative illustration. One accent colour. Flat surfaces with 1px borders. Lots free and walking
time are the largest text on every card, with price beside them when prices differ. HDB rates are
flat, so when every carpark in the list costs the same, the count line states it once ("all S$2.40
for 2h") and the cards drop the repeated price; Details always lists the estimated cost.

## Tokens

All colours, spacing and type sizes are CSS custom properties in `src/web/styles/tokens.css`. Dark
mode redefines tokens only; components never special-case the theme. Status colours meet WCAG AA
contrast in both themes.

## Layout

- **Phones (< 768px):** header, then search, then one row with parking time (1h–4h, always in view
  because it changes every price) and the Filters button with its summary, then the map or the
  list, switched by a List/Map bar at the bottom (thumb reach). Phones open on the map. Tapping a pin
  shows that carpark's card floating over the lower half of the map, with Directions and Details;
  × or a tap on the map closes it. "Show on map" in a list card's Details does the reverse.
  "Use my location" centres the map on you at street level and shows every carpark in view.
- **Map pins:** status colour, a small icon for how the carpark is built (floors for multi-storey, bays
  for surface, an arrow below ground for basement, "P" when unknown, as for malls and URA), then the
  lots free. The pin's title names the type too.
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
- A polite live region says "Results updated" at most once a minute.
- Touch targets are at least 44px. `prefers-reduced-motion` turns off fades and smooth scrolling.
- The e2e suite runs axe on key screens and fails on serious or critical issues.
