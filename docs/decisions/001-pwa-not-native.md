# 001: Ship as a Progressive Web App, not a native app

Date: 2026-12-01 · Status: accepted

**Context.** The app is for phones. Native apps mean two codebases or a cross-platform framework,
store review and slower updates.

**Decision.** A responsive web app that installs to the home screen (PWA via `vite-plugin-pwa`), with an
offline app shell.

**Consequences.** One codebase and instant updates. No store listing. If store presence is needed
later, the same app can be wrapped with Capacitor without changing the architecture.
