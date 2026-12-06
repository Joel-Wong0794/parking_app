---
name: update-architecture
description: Update docs/architecture.excalidraw, the architecture and logic diagram, in the same pull request as any change that adds, removes or alters an API route, external service, stored state (Redis keys), schedule, data file, build script, or the steps of a search or of lot trends. Also use when architecture-diagram.test.ts fails.
---

# Update the architecture diagram

`docs/architecture.excalidraw` shows how Parkwise works in four sections:

1. **System**: who talks to whom (phone, Vercel function, Upstash, external services, data, CI)
2. **A search, end to end**: the numbered steps from choosing a place to the rendered list
3. **Lot trends**: how the 30-minute arrows get their numbers
4. **Where things live**: pointers to each fact's one home

It is a map, not a manual. Numbers and thresholds belong in `docs/rules.md`; the diagram names the file that owns each step and points there.

## When to use it

Update the diagram when a change does any of these:

- adds, removes or renames an API route, provider, external service or the env var that enables one
- adds or changes a Redis key, a schedule (QStash, GitHub Actions) or a data file or `data:*` script
- changes what happens during a search (section 2) or how trends are computed (section 3)
- makes `npm run check` fail in `src/server/architecture-diagram.test.ts`

Skip it for styling, copy and threshold changes; those go in their own home only (see CLAUDE.md).

## Steps

1. **List what changed.** Run `git diff main --stat` and name the boxes and arrows affected, section by section.
2. **Edit the diagram.** Use either method:
   - **In Excalidraw.** At excalidraw.com, Menu → Open → `docs/architecture.excalidraw`, edit, then Menu → Save to → overwrite the same file. Or edit it in place with the VS Code "Excalidraw" extension.
   - **In the JSON.** Each box is a `rectangle` with id `<id>`. Its text is a `text` element `<id>-t` whose `containerId` is `<id>`, and both are listed in the rectangle's `boundElements`.
     - Change the words in both `text` and `originalText`.
     - Add 20 to the box's `height` for each added line (16 px font).
     - Arrows have `startBinding` and `endBinding`, and appear in both boxes' `boundElements`. A new arrow needs all four entries.
     - Keep ids unique and readable (`redis`, `a-vercel-redis`).
3. **Keep the conventions.**
   - Colours: blue `#a5d8ff` = our app; light blue `#d0ebff` = shared rules; green `#b2f2bb` = Upstash and recorded state; yellow `#ffec99` = external services; grey `#e9ecef` = build time and CI.
   - Dashed arrows: imports or build time only.
   - Every box names the file that owns it (`availability.ts`, `lot-trend.ts`).
   - Write Redis keys and routes in full (`availability:refresh-lock`, `/record`). The test looks for them.
4. **Update each fact's own home too:** `docs/rules.md`, README (setup, env vars, limitations), `api-schemas.ts`, a decision in `docs/decisions/` (see the table in CLAUDE.md).
5. **Run the checks:** `npx vitest run src/server/architecture-diagram.test.ts`, then `npm run check`.
6. **Look at it.** This is the step that is easy to forget: the test cannot see layout.
   - Open the file in Excalidraw and press Shift+1 to fit. Check that no boxes overlap, no text spills out of a box, and every arrow is still attached to both ends.
   - Claude in the browser pane:
     1. Gzip and base64 the elements.
     2. On excalidraw.com, decode them with `DecompressionStream` and store them in `localStorage['excalidraw']`, then reload.
     3. Measure each bound text with canvas `measureText` (16px Helvetica). It must fit in its box's width minus 20.
     4. Check the rectangles for overlaps.
7. **Ship it with the change.** Commit the diagram in the same pull request, and say "Architecture diagram updated" in the description.

## Done when

- `architecture-diagram.test.ts` and `npm run check` pass.
- The visual check shows no overlaps, no overflowing text and no detached arrows.
- The diagram changed in the same pull request as the code it describes.

If this skill gets a step wrong, fix this file.
