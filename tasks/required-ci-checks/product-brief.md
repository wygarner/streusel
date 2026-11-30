---
title: Require CI checks before merging into develop and production
type: technical-improvement
issue: 146
status: ready-for-engineering-planning
---

# Product brief: Required CI checks

Issue: [#146](https://github.com/wygarner/streusel/issues/146). No durable feature doc: app behavior doesn't change. System docs: [stack.md](../../docs/system-docs/engineering/stack.md), [release-strategy.md](../../docs/system-docs/operations/release-strategy.md). Background: decision E3 in the [public-repo plan](../public-repo/task-brief.md).

## Problem and intended outcome

`develop` and `production` accept changes only through PRs, but a PR with failing CI can still be merged. Now that outsiders can open PRs, that depends on the maintainer noticing.

**Outcome:** a PR with failing or unfinished CI can't be merged into either branch.

## Scope

Merge requirements on both branches, the CI changes needed to make them reliable, and the docs that describe them.

## Non-goals

- Adding tests or changing what CI checks.
- Requiring reviews, or letting anyone bypass the rules.
- Fixing the flaky test in [#135](https://github.com/wygarner/streusel/issues/135).

## Requirements and acceptance criteria

1. A PR with a failing blocking job can't merge into `develop` or `production`.
2. A failure that makes other jobs skip also blocks the merge. In particular, a failed `changes` job does.
3. A docs-only PR, whose other jobs are skipped on purpose, can merge.
4. `prompt-eval` never blocks, including on fork PRs, where it has no key.
5. A fork PR can meet the requirement once the maintainer approves its workflow run.
6. The weekly run, manual runs and the release workflow still work.
7. `stack.md` and `CONTRIBUTING.md` say what is required.
8. The requirement is shown to block a deliberately failing PR, and to allow a docs-only one. The failing PR is closed unmerged.

## Privacy and security

Fork PRs still read no secrets, and workflow permissions don't widen.

## Decisions and assumptions

- **Decision (2026-11-30, maintainer):** plan this follow-up from #140.
- **Assumption:** every job except `prompt-eval` is blocking.
- **For engineering:** how the requirement is expressed. GitHub's docs say a job skipped by a condition reports success, and one skipped because a job it needs failed may not block.

## Open questions

None.

## Risks

- A wrong check name would block every merge, with no bypass configured.
- The flaky test (#135) will block unrelated PRs until it is rerun or fixed.
- If Actions billing blocks jobs again, merging stops.

## Source request

The maintainer asked for Issues for the public-repo follow-ups, then for all of them to be planned.
