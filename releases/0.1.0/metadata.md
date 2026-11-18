---
version: 0.1.0
released: false
release-date:
---

# Streusel 0.1.0

The first release. It proves the whole packaged stack (web, API, conversion worker, Postgres) end to end on the hosted instance: audio in, Strudel code out, played in a sandbox, plus AI-assisted pattern writing with the user's own key.

`released` turns `true` only after `deploy/hosted/deploy.sh 0.1.0` verifies every component's health and release SHA, and the first-release checklist in `docs/system-docs/operations/release-strategy.md` is complete.
