# Contributing

## Workflow

1. Branch from `main` (`feat/...`, `fix/...`, `docs/...`, `data/...`).
2. Keep each pull request small and about one thing. No drive-by refactors.
3. `npm run check` and `npm run e2e` must pass locally; CI runs the same on every pull request
   (see "CI/CD" in the README). After merging, check the Deploy smoke test run for production.
4. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, …).
5. If the change adds or alters a route, external service, Redis key, schedule, data file or the search or
   trend flow, update `docs/architecture.excalidraw` in the same pull request
   (`.claude/skills/update-architecture/SKILL.md`).

## Code conventions

- One responsibility per file; split a file when it needs scrolling to understand (aim under ~200 lines).
- Named exports only. No barrel `index.ts` files.
- No `any`. Data from outside (APIs, files, env) enters only through a zod schema.
- `src/shared` never imports from `src/server` or `src/web` (enforced by ESLint).
- Server and shared code use `.js` on relative imports (Node ESM on Vercel needs it). Web code may omit it.
- No abstraction until there is a second real use.
- Errors: providers throw `ProviderError` / `NotConfiguredError`; routes turn them into HTTP statuses
  and user-safe messages. Never swallow an error without logging it. Never log positions.
- Money is integer cents. Times are Singapore time via `src/shared/domain/sg-time.ts`, never the
  device's timezone.
- Comments explain why, not what. Magic numbers become named constants or live in `tariffs.ts`.

## Changing business rules

Rules live in `src/shared/domain` and are listed in `docs/rules.md`. Write or update the test first,
then the code, then the doc. Tariff values change in `tariffs.ts` only.

## Secrets

Never commit `.env` or real credentials (`.gitignore` blocks the usual files). Production values live in
Vercel environment variables. The repository is public.
