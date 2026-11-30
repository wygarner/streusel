---
title: Show AGPL-3.0-or-later in the in-app source link
type: technical-improvement
issue: 147
status: approved
---

# Task brief: Source link license name

## Links

- Product brief: [product-brief.md](product-brief.md) (R1–R4). Issue: [#147](https://github.com/wygarner/streusel/issues/147). Product PR: [#151](https://github.com/wygarner/streusel/pull/151), merged.
- Plan PR: [#152](https://github.com/wygarner/streusel/pull/152), approved by the maintainer and merged 2026-11-30.
- Durable doc: [Side navigation](../../docs/product-docs/features/side-navigation/README.md), unchanged.

## Findings

- `SOURCE_LABEL` in `SourceLink.tsx` is the only source of the text. `SideNav` (expanded 224 px, collapsed 64 px) and `MobileNav` (256 px, at most 80% of the screen) both use it.
- By arithmetic, the expanded side nav leaves about 144 px for the text, so the label should wrap to two lines at `text-xs`, which the fixed 40 px row can hold. Check it in a browser.
- Three unit-test files assert the text. No e2e test does.

## Must not change

Link target, `VITE_SOURCE_URL`, position, collapsed appearance, keyboard behavior, and the sandbox. **Migration:** none. **Logging and alerting:** none.

## Subtasks (one PR)

1. `apps/web/src/features/nav/SourceLink.tsx`: the label is `Source code (AGPL-3.0-or-later)`; update the comment's license name. Change the row from a fixed to a minimum height only if the browser check needs it.
2. Tests: `apps/web/src/App.test.tsx`, `features/nav/nav.test.tsx`, `features/workspace/workspace.test.tsx`.
3. `apps/web/e2e/nav.spec.ts`: the label's text isn't clipped in the expanded side nav or the phone menu at 320 px wide, and the collapsed link keeps its size and accessible name.

## Success criteria and tests

```sh
pnpm build && pnpm lint && pnpm typecheck
pnpm --filter @streusel/web test
pnpm --filter @streusel/web exec playwright test e2e/nav.spec.ts
git grep -n 'Source code (AGPL-3.0)' -- apps     # must print nothing
git diff --check
```

No Python is touched. Full CI must be green.

## Branches and PRs

| Purpose | Branch | Issue link | PR | Status |
|---|---|---|---|---|
| Product brief | `docs/146-149-product-briefs` | Refs #147 | #151 | merged |
| This plan | `docs/146-149-task-briefs` | Refs #147 | #152 | merged |
| Label and tests | `technical-improvement/147-source-link-license` | the closing PR for #147 | this PR | open |

Independent of #146 and #148.

## Risks

- At 320 px, text may wrap to three lines. If so, use the minimum height from subtask 1.
