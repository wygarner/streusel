---
title: Pin third-party GitHub Actions to commit SHAs
type: technical-improvement
issue: 148
status: approved
---

# Task brief: Pinned GitHub Actions

## Links

- Product brief: [product-brief.md](product-brief.md) (R1–R5). Issue: [#148](https://github.com/wygarner/streusel/issues/148). Product PR: [#151](https://github.com/wygarner/streusel/pull/151), merged.
- Plan PR: [#152](https://github.com/wygarner/streusel/pull/152), approved by the maintainer and merged 2026-11-30.
- No durable feature doc. System docs: [stack.md](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md), [release-strategy.md](../../docs/system-docs/operations/release-strategy.md).

## Findings (2026-11-30)

Eleven external Actions are used. Each is a Node 24 JavaScript Action that uses no nested Action, and each current reference is a tag, not a branch:

| Action | Tag's commit today |
|---|---|
| `actions/checkout@v7` | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/download-artifact@v8` | `9000827ccba6bdab643e8b6fd33ac0654aef8333` |
| `actions/setup-node@v7` | `949feb2413d6458794dcd2491c4babbbce0c15c1` |
| `actions/upload-artifact@v7` | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |
| `astral-sh/setup-uv@v10.3.3` | `68559e99cc807c1eb7e9238fd43a15bba460eec2` |
| `docker/build-push-action@v7` | `c3c9e263c25d99ce0380d002d59b67737d91b0dc` |
| `docker/login-action@v4` | `8aa5831fb8d48d8f76594c7ddde61ae58019f550` |
| `docker/setup-buildx-action@v4` | `f87e5991a6d7451dcb8d9637bfbc97413f497069` |
| `dorny/paths-filter@v4` | `ceb8a2b8f2d89434be7ff52d3de7ec3738c5cc9d` |
| `gitleaks/gitleaks-action@v3` | `e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e` |
| `pnpm/action-setup@v6` | `73e46992e05b19abd31f2f3c20e0e7370d762115` |

The repository setting that requires SHA pins is off. There is no Dependabot configuration.

## Engineering decisions

| # | Decision | Why |
|---|---|---|
| E1 | Pin all eleven, including `actions/*`, with the exact release in a comment (`# v7.x.y`) | R1. Resolve again at implementation time and check that the commit belongs to the Action's own repository |
| E2 | **Enforce with the repository setting** `sha_pinning_required`, turned on after the PR merges | R3 without custom code. Branches opened earlier must take in `develop` |
| E3 | **Dependabot version updates for `github-actions` only**, weekly, in one grouped PR | R4. It only opens PRs, and its runs can't read Actions secrets. A person reviews and merges |
| E4 | Don't turn on Dependabot for pnpm or uv | Outside the brief |

## Must not change

Action versions, workflow logic, permissions and secrets. `./.github/workflows/ci.yml` stays a local reference. **Migration:** none. **Logging and alerting:** none.

## Subtasks

1. **Pins (PR):** `.github/workflows/ci.yml`, `.github/workflows/release.yml`.
2. **Updates (same PR):** `.github/dependabot.yml`.
3. **Docs (same PR):** `CONTRIBUTING.md` and `stack.md`: pins are required; before merging an update, read the release notes, compare the commits, and check the SHA is the tag's commit in the Action's own repository.
4. **Setting (no PR, after merge, on the maintainer's go-ahead):** turn on `sha_pinning_required`, read it back, and run CI by hand on `develop`. If CI is refused, turn it off and report.

## Success criteria and tests

```sh
actionlint .github/workflows/*.yml
# Must print nothing:
grep -hE '^\s*-?\s*uses:' .github/workflows/*.yml | grep -vE 'uses: \./' | grep -vE '@[0-9a-f]{40} # v'
git diff --check
```

- Re-resolve every tag through the GitHub API and compare it with its pin.
- All CI jobs green: changing `ci.yml` triggers the TypeScript, Python and deploy jobs. `release.yml` is confirmed in #149 (R5).

## Branches and PRs

| Purpose | Branch | Issue link | PR | Status |
|---|---|---|---|---|
| Product brief | `docs/146-149-product-briefs` | Refs #148 | #151 | merged |
| This plan | `docs/146-149-task-briefs` | Refs #148 | #152 | merged |
| Pins, updates and docs | `technical-improvement/148-pin-actions` | Refs #148 | #158 | merged |
| Setting | none | comment on #148 | — | done 2026-11-30 |
| Record | `docs/148-pin-actions-record` | Refs #148 | this PR | open |

Starts after #146's PR merges, because both edit `ci.yml`. The maintainer shuts #148 by hand after the setting is verified; R5 is recorded in #149.

## Result (2026-11-30)

- **Setting:** `sha_pinning_required` is on; read back. The other Actions settings are unchanged.
- **`develop`:** green at `5c12adb` with the setting on, in [run 46515165825](https://github.com/wygarner/streusel/actions/runs/46515165825), started by hand.
- **Checked by CI:** seven Actions ran at their pinned SHAs. `download-artifact`, `upload-artifact`, `build-push-action` and `login-action` run only in `release.yml`, which is confirmed in #149 (R5).
- **Not probed:** that GitHub refuses an unpinned Action. The setting was read back only.

## Risks

- A wrong pin in `release.yml` shows up only at the release. Nothing is published if it fails before the manifest step.
- Dependabot adds one PR a week at most, which needs review.
