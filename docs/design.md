# Design

Direction (from the v1 spec): calm, utilitarian and trustworthy. No gradients, glows, emoji or
decorative illustration. One accent colour. Flat surfaces with 1px borders. Price and lots free are
the largest text on every card.

## Tokens

All colours, spacing and type sizes are CSS custom properties in `src/web/styles/tokens.css`. Dark
mode redefines tokens only; components never special-case the theme. Status colours meet WCAG AA
contrast in both themes.

## Layout

- **Phones (< 768px):** header, then search and a one-line filter summary, then the list or the
  map, switched by a List/Map bar at the bottom (thumb reach). Tapping a pin opens the list at that
  card; "Show on map" in Details does the reverse.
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
