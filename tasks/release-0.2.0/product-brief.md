---
title: Release 0.2.0 from current develop
type: technical-improvement
issue: 149
status: ready-for-engineering-planning
---

# Product brief: Release 0.2.0

Issue: [#149](https://github.com/wygarner/streusel/issues/149). Durable doc: [Deployable localhost stack and release path](../../docs/product-docs/features/deployment-and-release/README.md). System docs: [release-strategy.md](../../docs/system-docs/operations/release-strategy.md), [stack.md](../../docs/system-docs/engineering/stack.md), [third-party-content.md](../../docs/third-party-content.md).

## Problem and intended outcome

`production` was last changed on 2026-11-18, for 0.1.2. In the public repository it shows code that predates the localhost-only change (#57) and the removal of model weights (#76).

**Outcome:** 0.2.0 is released from current `develop`, so `production` and the latest tag match what Streusel is today.

## Scope

- Release 0.2.0 by the documented flow, including verification and sign-off.
- Release notes for operators.
- Making the docs accurate for people who can't pull the private images.

## Non-goals

- Making any container image public, or deleting the `v0.1.x` images.
- New features or fixes made only for this release.
- A hosted or network-accessible deployment.

## Requirements and acceptance criteria

1. The version is **0.2.0**, tagged `v0.2.0` on `production`, released only from green CI.
2. All three packages are private before and after the release, and anonymous pulls are refused.
3. The new worker images contain no Demucs weights on either architecture.
4. Every item in the release verification checklist has a recorded result before `released: true`.
5. Someone with no access to the images can run 0.2.0 from its tag by building it locally. The README, upgrade and rollback instructions say who can pull images and what everyone else does.
6. The release notes cover, for operators coming from 0.1.2:
   - localhost-only, with no login, and the removal of the hosted and tunnel setup (#57);
   - `ANTHROPIC_API_KEY` moving to the server (#57);
   - conversion staying off until `fetch-models` is run once (#76), in the wording `release-strategy.md` requires;
   - any other `.env` change, and the main new features since 0.1.2.
7. The versioning rule says that before 1.0.0 a minor version may contain breaking changes for self-hosters, so 0.2.0 follows the documented rule.
8. Rolling back to 0.1.2 is either confirmed to work with the new database schema, or the notes say plainly what doesn't.

## Privacy and security

No audio, filenames, prompts, tracks or keys in notes, logs or images. Docs must keep saying not to expose the app. Publishing rights stay limited to the release workflow.

## Decisions already made

- **(2026-11-30, maintainer) Version 0.2.0**, although #57 and #76 change operator setup and the current rule would call that a major version. Requirement 7 resolves the conflict.
- **(2026-11-30, maintainer) Images stay private.** The existing worker images contain research-only weights, and a package's visibility covers all its versions.

## Assumptions

- The release is cut from `develop` after #146, #147 and #148 are merged. If one of them stalls, the maintainer decides whether to wait.
- GHCR packages keep their current names.

## Open questions

None.

## Risks

- About 250 commits ship at once, so regressions are more likely and harder to trace.
- The flaky test (#135) can fail the release's CI run.
- The pinned release workflow (#148) runs for the first time here.
- Rolling back to a 0.1.x version brings back its network-era configuration and images that contain weights.

## Source request

The maintainer asked for a release from current `develop`, chose 0.2.0, and chose to keep the images private.
