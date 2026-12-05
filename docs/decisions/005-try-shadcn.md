# 005: Trial shadcn/ui on the parking-time picker

Date: 2026-12-05 · Status: trial

**Context.** We want UI parts that Claude can build and change reliably. shadcn/ui copies component
source into the repo (`src/web/components/ui/`), is widely known, and ships an MCP server and docs for
coding agents. The app styles everything with CSS Modules; shadcn needs Tailwind.

**Decision.** Try shadcn/ui (Base UI primitives) on one control, the 1h–4h picker beside Filters, while
CSS Modules stay the default everywhere else.

- `src/web/styles/tailwind.css` loads Tailwind's theme and utilities only. Tailwind's reset is left out,
  so existing screens are unchanged.
- shadcn colour names map onto our tokens in `tokens.css`. shadcn's own `:root` variables are not used,
  because its `--border` and `--accent` would clash with ours.
- `base.css` sits in the `base` cascade layer so utilities on shadcn parts can override element
  defaults. CSS Modules stay unlayered and still win over everything.
- `@/` points to `src/web/` (`tsconfig.json`, `vite.config.ts`). Add parts with
  `npx shadcn@latest add <name>`.

**Lessons so far.**

- shadcn's default sizes are below our 44px touch target; set `min-h-(--touch) min-w-(--touch)`.
- shadcn's focus ring is faint and its `outline-none` hides our focus outline. Restore it with
  `focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary`.
- The picker's presets became toggle buttons (`aria-pressed`) instead of radio buttons.

**Consequences.** Two styling systems sit side by side until we decide. Keep it if new UI work with
shadcn is noticeably faster and the accessibility checks stay green. Otherwise remove Tailwind and shadcn
and restore the radio picker from git.
