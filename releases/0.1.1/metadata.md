---
version: 0.1.1
released: false
release-date:
superseded-by: 0.1.2
---

# Streusel 0.1.1

The first published release. It ships everything planned for [0.1.0](../0.1.0/metadata.md), whose images were never published, plus the arm64 worker fix and the deploy scripts.

`released` turns `true` only after `pnpm hosted:deploy 0.1.1` verifies every component's health and release SHA, and the first-release checklist in `docs/system-docs/operations/release-strategy.md` is complete.

## Outcome: deployed, not released

Published and deployed to the hosted instance on 2026-11-18; `deploy.sh` verified all three components at `790b952`. Playback failed behind the hosted ngrok sign-in (#30): the sandboxed player's script requests carry no cookies, so ngrok answered them with its login and warning pages. Fixed in [0.1.2](../0.1.2/metadata.md).
