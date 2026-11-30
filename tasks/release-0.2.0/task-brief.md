---
title: Release 0.2.0 from current develop
type: technical-improvement
issue: 149
status: approved
---

# Task brief: Release 0.2.0

## Links

- Product brief: [product-brief.md](product-brief.md) (R1–R8). Issue: [#149](https://github.com/wygarner/streusel/issues/149). Product PR: [#151](https://github.com/wygarner/streusel/pull/151), merged.
- Plan PR: [#152](https://github.com/wygarner/streusel/pull/152), approved by the maintainer and merged 2026-11-30.
- Durable doc: [Deployable localhost stack and release path](../../docs/product-docs/features/deployment-and-release/README.md).
- Runbook: [release-strategy.md](../../docs/system-docs/operations/release-strategy.md). Also [stack.md](../../docs/system-docs/engineering/stack.md) and [job-queue.md](../../docs/system-docs/engineering/job-queue.md).
- Depends on #146, #147 and #148. Uses #148's pinned `release.yml` for the first time.

## Findings (2026-11-30)

- **Merge:** a trial merge of `develop` into `production` has no conflicts. `production`'s own non-merge commits are release records only.
- **Migration:** one since 0.1.2, `0002_job_imported_at`, which adds a nullable column. The schema change itself is compatible with 0.1.2.
- **Rollback to 0.1.2 fails as documented.** Kysely 0.29.9, in both versions, refuses to run when an applied migration is missing from the code ("previously executed migration … is missing"). 0.1.2 doesn't have 0002, so its `migrate` step exits 1 and Compose never starts its API and worker. This affects any release that adds a migration.
- **Docs assume everyone can pull images.** `release-strategy.md` (upgrade, rollback) and `stack.md` § Releases do. The README already builds locally.
- **`.env` since 0.1.2:** `ANTHROPIC_API_KEY` and `TRACKS_HOST_DIR` added, `OPERATOR_TOKEN` removed.
- **The maintainer's own `streusel` stack is running.** Verification must not take it over.

## Engineering decisions

| # | Decision | Why |
|---|---|---|
| E1 | **Rollback across a migration = restore the pre-upgrade database dump** into a fresh volume, then run the old version. Upgrading says to take the dump first. Jobs created after the upgrade are lost; saved track files aren't touched | It uses the documented backup and restore, and no code change |
| E2 | **No change to the migrator in this release.** Open a separate Issue | The brief excludes fixes made only for the release, and 0.1.2 can't be changed anyway |
| E3 | **Two documented ways to run a release:** pull, for people with image access; build from the tag, for everyone else: `RELEASE=$(git rev-parse HEAD) pnpm stack:up` with `STREUSEL_TAG=local` | R5. Both report the commit, so `EXPECT_RELEASE` smoke works for both |
| E4 | **Verify in an isolated stack** (`COMPOSE_PROJECT_NAME=streusel-release`, its own port, a throwaway `.env`) | Same reason as #140's gate |
| E5 | Release branch is `releases/0.2.0` from `develop`, merged into `production` with a merge commit | The runbook; the `production` ruleset allows nothing else |

## Must not change

Application code, schemas, queue contract, upload deletion, localhost-only boundary, image names, and package visibility. **Database migration:** no new one; 0002 ships and runs before the API and worker start. **Logging and alerting:** none new. Notes and records contain no audio names, prompts, tracks, keys or local paths.

## Subtasks

### 1. Docs before the release (PR A, into `develop`)

- `release-strategy.md`: the pre-1.0.0 versioning rule (R7); pull or build (E3); take a dump before upgrading; the true rollback procedure (E1), correcting the claim that running the previous images is always enough; a checklist line for package visibility.
- `stack.md` § Releases and Distribution, `README.md`, `deployment-and-release/README.md`, and comments in `docker-compose.yml`: who can pull, and what everyone else does. Comments only in the Compose file.

### 2. Rehearse (no PR)

On a throwaway project and database: start 0.1.2's schema, upgrade to `develop`, confirm smoke passes, then confirm that 0.1.2's `migrate` fails and that E1 works. Build 0.1.2's API image from its tag; don't pull or run the 0.1.x worker. Record pass/fail on #149.

### 3. Release PR (into `production`)

`releases/0.2.0/`: `metadata.md` (`released: false`), `issues.md` (Issues completed since 0.1.2, from GitHub), `user-release-notes.md` (every R6 point and the rollback limit) and `internal-release-notes.md`. `[Release] 0.2.0`. Full CI green. **The maintainer approves and merges.**

### 4. Tag and build (on the maintainer's go-ahead)

Check all three packages are private, then `pnpm release:tag 0.2.0` and follow `release.yml`. If it fails, nothing is released: fix it on `develop` and use a new patch version rather than moving the tag.

### 5. Verify

Run every item in the release verification checklist in the E4 stack, at the tag, with `EXPECT_RELEASE` set to the tag's commit. Also:

- packages are still private and anonymous pulls of 0.2.0 are refused (R2);
- `deploy/check-no-weights.sh` passed for both architectures (R3);
- a fresh HTTPS clone, signed out, builds from the tag and passes smoke (R5).

The maintainer does the Chrome and Safari playback checks and accepts the Demucs terms.

### 6. Sign off (PR into `production`)

Record the results and set `released: true` with the date, only if every item passed. The maintainer then shuts #149, and #148's R5 is recorded there.

## Success criteria and tests

R1–R8 each have a recorded result on #149. For PR A: `git diff --check`, relative links resolve, `docker compose config` output is unchanged, and CI is green. The release itself is tested by full CI on the tag, the rehearsal and the checklist.

## Branches and PRs

| Purpose | Branch | Target | Issue link | PR | Status |
|---|---|---|---|---|---|
| Product brief | `docs/146-149-product-briefs` | `develop` | Refs #149 | #151 | merged |
| This plan | `docs/146-149-task-briefs` | `develop` | Refs #149 | #152 | merged |
| PR A: docs | `technical-improvement/149-release-docs` | `develop` | Refs #149 | this PR | open |
| Release | `releases/0.2.0` | `production` | Refs #149 | — | not started |
| Sign-off | `releases/0.2.0-signoff` | `production` | Refs #149 | — | not started |

## Risks

- **Rollback loses jobs** made after the upgrade (E1).
- **About 250 commits at once.** The rehearsal and full checklist are the mitigation.
- **The flaky test (#135)** can fail the tag's CI. Rerun the failed jobs; don't skip them.
- **Package visibility** is checked before the tag and after the push.
- **Rolling back to 0.1.x** brings back images with weights and network-era settings. The notes advise against it.
