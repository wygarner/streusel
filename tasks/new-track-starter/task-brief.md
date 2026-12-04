---
title: New-track starter code follows the code standard
type: enhancement
issue: 93
status: approved
---

# Task brief: new-track starter code

- Product brief: [product-brief.md](product-brief.md). Doc: [code standard §10](../../docs/product-docs/features/code-standard/README.md). Issue [#93](https://github.com/wygarner/streusel/issues/93). The implementation PR uses `Closes #93`.
- **Change:** `STARTER_CODE` in `apps/web/src/App.tsx` becomes the product brief's code exactly. Nothing else changes: `useTracks` already treats the starter as clean, and visuals and sliders already work in Create (#68).
- **Tests:**
  - A web unit test checks that `STARTER_CODE` passes `checkStandard({ kind: 'create', labels: true })` and evaluates headlessly, with kicks on every beat and hats on every offbeat over 4 cycles.
  - The existing tests that look for "Write your own pattern here" keep passing.
  - The e2e suite (sandbox, visuals) is run.
- **Contracts:** no API, schema, player, CSP or storage change. No migration. No new logging.
- **Commands:** `pnpm --filter @streusel/web test`, `pnpm typecheck`, eslint (excluding `tracks/`), prettier, `apps/web: pnpm build && pnpm exec playwright test`. CI is unavailable (billing).

| Branch | Into | Status |
|---|---|---|
| `enhancement/93-new-track-starter` | `develop` | Merged in [#94](https://github.com/wygarner/streusel/pull/94) |
| `enhancement/95-starter-part-sliders` (#95: separate kick and hats sliders) | `develop` | Merged in [#96](https://github.com/wygarner/streusel/pull/96) |
| `enhancement/111-starter-909-bass` (#111: 909/D-70 drums, jvbass line, full sliders) | `develop` | Merged in [#112](https://github.com/wygarner/streusel/pull/112) |
