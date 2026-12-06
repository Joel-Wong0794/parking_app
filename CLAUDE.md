# Parkwise

Phone-first web app ranking HDB carparks in Singapore by estimated cost, distance and live free lots.
React PWA (`src/web`) and a Hono API on Vercel (`src/server`), sharing pure rules in `src/shared`.

## Commands

- `npm run dev:fixture`: run offline from recorded data (no accounts needed). `npm run dev` uses live data.
- `npm run check`: lint, format check, type check and unit tests. Run before every commit.
- `npm run e2e`: Playwright tests on phone viewports against fixture data.
- `npm run build`: production build into `dist/`.

## Where things live

Each fact has one home. Link to it instead of copying it.

| Topic                                             | Location                                     |
| ------------------------------------------------- | -------------------------------------------- |
| Business rules (pricing, status, ranking)         | `docs/rules.md`, code in `src/shared/domain` |
| Tariff values and public holidays                 | `src/shared/domain/tariffs.ts`               |
| API contract                                      | `src/shared/api-schemas.ts`                  |
| Code conventions, branching, commits              | `CONTRIBUTING.md`                            |
| Architecture decisions                            | `docs/decisions/`                            |
| Architecture and logic diagram                    | `docs/architecture.excalidraw`               |
| Setup, deploy, environment variables, limitations | `README.md`                                  |

## How to work here

- **Goals vs procedures.** When a request names a goal without a clear finish line, ask a few short
  questions or propose a plan first: objective and why, what good looks like, how it will be verified, and
  where the result goes. When the steps are already known, follow them without re-planning.
- **Leave room.** If a better approach turns up partway through, take it and say why.
- **Verify with pass/fail checks, not a general re-read.** For code, that's `npm run check`, plus
  `npm run e2e` when the UI changes. For other work, use a yes/no checklist with measurable items. Before
  reporting done, list each check as pass or fail with its evidence (command output, counts, a screenshot).
- **Fresh eyes for review.** For a significant change, suggest reviewing it in a separate session that
  didn't see the reasoning behind it.
- **Repeat work becomes a skill.** When a task has been done the same way more than once, offer to save it
  in `.claude/skills/<name>/SKILL.md`, with what it does and when to use it, the steps (including the one
  that's easy to forget), and what done looks like. When a skill gets something wrong, fix the skill file.
- **Keep the architecture diagram current.** A change that adds or alters a route, external service,
  Redis key, schedule, data file or the search or trend flow updates `docs/architecture.excalidraw` in
  the same PR, following `.claude/skills/update-architecture/SKILL.md`. `npm run check` fails when a
  route or Redis key is missing from the diagram.
- **Keep this file lean.** Under 200 lines, a map rather than a manual. New detail goes into the file listed
  above that owns it, with a pointer here only if it's needed in every session.

## Session habits

- Build at lower effort and verify at higher effort. Use high effort for debugging unfamiliar code.
- Start a new session, or `/clear`, when switching to an unrelated task.
- Review saved auto-memory with `/memory` from time to time and delete notes that no longer hold.
