---
version: 0.1.0
released: false
release-date:
superseded-by: 0.1.1
---

# Streusel 0.1.0

The first release. It proves the whole packaged stack (web, API, conversion worker, Postgres) end to end on the hosted instance: audio in, Strudel code out, played in a sandbox, plus AI-assisted pattern writing with the user's own key.

`released` turns `true` only after `deploy/hosted/deploy.sh 0.1.0` verifies every component's health and release SHA, and the first-release checklist in `docs/system-docs/operations/release-strategy.md` is complete.

## Outcome: tagged, never published

`v0.1.0` was tagged on 2026-11-18 (`1907d18`). `release.yml` passed its gate and full CI, then `build (worker, arm64)` failed: `sphn` (a `demucs` dependency) has no Linux arm64 wheel and the image couldn't build it (#27). The amd64 worker build was cancelled with it, so the manifest step never ran and **no `:0.1.0` images exist**. Nothing was deployed. The tag is kept as a record; its scope ships in [0.1.1](../0.1.1/metadata.md).
