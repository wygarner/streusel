---
title: Require CI checks before merging into develop and production
type: technical-improvement
issue: 146
status: approved
---

# Task brief: Required CI checks

## Links

- Product brief: [product-brief.md](product-brief.md) (R1–R8 are its list). Issue: [#146](https://github.com/wygarner/streusel/issues/146). Product PR: [#151](https://github.com/wygarner/streusel/pull/151), merged.
- Plan PR: [#152](https://github.com/wygarner/streusel/pull/152), approved by the maintainer and merged 2026-11-30.
- No durable feature doc. System docs: [stack.md](../../docs/system-docs/engineering/stack.md), [release-strategy.md](../../docs/system-docs/operations/release-strategy.md).

## Findings

- GitHub's docs: a job skipped by a condition reports success, and a job skipped because one it needs failed may not block. So requiring today's jobs one by one would let a failed `changes` through. A check that never reports stays pending and blocks.
- All check runs come from the GitHub Actions app (id 15368).
- `secret-scan` is skipped on a tag push by design. In `release.yml`, `ci.yml` runs as a called workflow with event `push`.
- `actionlint` is available locally.

## Engineering decisions

| # | Decision | Why |
|---|---|---|
| E1 | **One summary job, `ci-ok`**, in `ci.yml`: `if: always()`, `needs` every job except `prompt-eval` | One stable name to require; new jobs are added in one place |
| E2 | **Passing rule:** `changes` and `audit` must be `success`. `secret-scan` must be `success`, or `skipped` only on `push`. Every other job must be `success`, or `skipped` only on `pull_request`. Anything else, including `cancelled`, fails | Covers R1–R4 and R6 |
| E3 | **Require only `ci-ok`**, from app 15368, on both rulesets. Branches don't have to be up to date first | A same-named status from elsewhere can't satisfy it. With one maintainer, forced updates add little |
| E4 | `prompt-eval` stays outside `ci-ok` | R4 |
| E5 | No bypass is added. **Recovery:** the maintainer edits the ruleset | Keeps #140's decision |

## Must not change

What each job runs, workflow permissions, secrets, path filters, triggers, and the app. **Migration:** none. **Logging and alerting:** none; `ci-ok` prints job names and results only.

## Subtasks

1. **`ci-ok` (PR):** add the job to `.github/workflows/ci.yml`. Read results from `toJSON(needs)` through an environment variable, never by interpolating into the script.
2. **Docs (same PR):** `stack.md` § Branch model and `CONTRIBUTING.md`: `ci-ok` must pass, what it covers, and that `prompt-eval` doesn't block.
3. **Rulesets (no PR, after merge, on the maintainer's go-ahead):** confirm `ci-ok` is green on `develop`, then add `required_status_checks` to both rulesets with a full `PUT` that keeps every existing rule. Read both back.
4. **Probe (no PR merged):** one PR that breaks lint and one whose `changes` job fails; confirm each is blocked, then shut them unmerged and delete their branches. Confirm a docs-only PR is mergeable. Record results on #146.

## Success criteria and tests

```sh
actionlint .github/workflows/*.yml
git diff --check
```

- The PR touches `ci.yml`, so every path-filtered TypeScript, Python and deploy job runs; all must be green.
- Exercise the passing rule locally with sample `needs` data: all success; docs-only; `changes` failed with the rest skipped; one cancelled; `push` with `secret-scan` skipped; `pull_request` with `secret-scan` skipped (must fail).
- R1–R3 and R8 by the probe. R5 is confirmed at the first real fork PR; its run needs approval first. R6 by a manual run now, the weekly run, and #149.

## Branches and PRs

| Purpose | Branch | Issue link | PR | Status |
|---|---|---|---|---|
| Product brief | `docs/146-149-product-briefs` | Refs #146 | #151 | merged |
| This plan | `docs/146-149-task-briefs` | Refs #146 | #152 | merged |
| `ci-ok` and docs | `technical-improvement/146-required-ci-checks` | Refs #146 | #153 | merged |
| Rulesets and probe | `probe/146-*`, deleted | Refs #146 | #155, #156 (shut unmerged) | done 2026-11-30 |
| Record | `docs/146-required-ci-record` | Refs #146 | this PR | open |

The maintainer shuts #146 by hand after the probe.

## Result (2026-11-30)

- **Rulesets:** `ci-ok` (app 15368) is required on `develop` and `production`. Read back: the other rules are unchanged and there is still no bypass.
- **`develop`:** green at `0da82e0` in [run 46506941529](https://github.com/wygarner/streusel/actions/runs/46506941529), started by hand, including `ci-ok`.
- **Lint failure (#155):** `typescript` and `ci-ok` failed; the PR was blocked.
- **`changes` failure (#156):** the path-filtered jobs were skipped, `ci-ok` failed, and the PR was blocked.
- **Docs-only:** the PR that adds this record is the control; its merge state is noted on #146.
- **Not yet shown:** a fork PR (R5), the weekly run, and the release workflow (R6, in #149). On `production`, the rule was read back, not probed.

## Risks

- A wrong check name blocks every merge: E5's recovery applies.
- The flaky test (#135) will block unrelated PRs until rerun.
- A future job left out of `needs` wouldn't block. A comment on `ci-ok` says so.
