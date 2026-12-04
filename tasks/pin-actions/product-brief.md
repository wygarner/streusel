---
title: Pin third-party GitHub Actions to commit SHAs
type: technical-improvement
issue: 148
status: ready-for-engineering-planning
---

# Product brief: Pinned GitHub Actions

Issue: [#148](https://github.com/wygarner/streusel/issues/148). No durable feature doc: app behavior doesn't change. System docs: [stack.md](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md § CI secrets](../../docs/system-docs/security/configuration-and-secrets.md), [release-strategy.md](../../docs/system-docs/operations/release-strategy.md).

## Problem and intended outcome

The workflows reference Actions by tag. Whoever controls a tag can change the code it runs, and the release jobs can publish the images operators run.

**Outcome:** CI and releases run only Action code that was chosen deliberately, and updating it stays easy.

## Scope

Every Action used in `.github/workflows/`, and a documented way to update them.

## Non-goals

- Upgrading Actions to new versions, or replacing them.
- Changing what the workflows do, their permissions or their secrets.
- Pinning container base images or tools that Actions install.

## Requirements and acceptance criteria

1. Every `uses:` from outside this repository names a full commit SHA, with its version beside it in a comment.
2. Each SHA is the commit its current tag points to in the Action's own repository at the time of the change.
3. A new unpinned Action is refused or fails CI.
4. The docs say how to update a pin and what to check first.
5. CI is green with the pins. The release workflow is confirmed at the next release (#149).

## Privacy and security

Reduces supply-chain exposure. Update tooling must not get write access beyond opening PRs, or read repository secrets.

## Decisions and assumptions

- **Decision (2026-11-30, maintainer):** plan this follow-up from #140.
- **Assumption:** "third-party" means anything outside this repository, including GitHub's own `actions/*`.
- **For engineering:** how requirement 3 is enforced, and whether updates are proposed automatically or made by hand.

## Open questions

None.

## Risks

- Pins go stale and miss security fixes if nobody updates them.
- A wrong pin in `release.yml` shows up only at the next release.
- It edits the same workflow as #146, so the two shouldn't run in parallel.

## Source request

The maintainer asked for Issues for the public-repo follow-ups, then for all of them to be planned.
