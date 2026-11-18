---
title: Deployable self-hosted stack and hosted release path
type: technical-improvement
issue: 9
status: ready-for-engineering-planning
---

# Product brief: Deployable self-hosted stack and hosted release path

## Problem and intended outcome

Operators need a reliable clean-clone deployment path and a verifiable hosted release process. The first `0.1.0` release must prove that the packaged web, API, worker, and database stack works end to end and can be rolled back safely.

## Scope

- One-command local/clean-clone stack, tagged multi-architecture images, and hosted pull-based deployment.
- Release-commit health reporting, compatible pre-traffic migrations, component health/SHA verification, and prior-tag rollback.
- An authenticated hosted tunnel with personal policy configuration outside the repository.
- Developer setup and release/rollback documentation, including measured upload-size compatibility with the tunnel.

## Non-goals

- Changes to application APIs, worker conversion, schemas, retention, user accounts, public sharing, or secrets-management policy.
- A release that bypasses green CI or verified deployment health.
- Committing credentials, personal OAuth policy details, user data, audio, or filenames.

## User-visible requirements and acceptance criteria

An operator can run the complete stack from a clean checkout and convert a synthesized fixture. A tagged release provides identifiable images for both supported architectures. Before it is treated as live, migrations run, every component is healthy and reports the expected commit, and the last tag can be restored. The hosted endpoint admits the approved OAuth identity and rejects another one. The tunnel upload limit is measured against the documented operator upload setting.

## Links and constraints

- Durable product document: [Deployment and release](../../docs/product-docs/features/deployment-and-release/README.md)
- Issue: [#9](https://github.com/wygarner/streusel/issues/9)
- [Architecture](../../docs/system-docs/engineering/architecture.md)
- [Stack](../../docs/system-docs/engineering/stack.md)
- [Job queue contract](../../docs/system-docs/engineering/job-queue.md)
- [Configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md)

## Assumptions, decisions, open questions, and risks

- A tag is not a completed release: green CI plus deployment health and commit verification is the product release gate.
- `0.1.0` is the first release target and must prove the full stack.
- No open product question blocks planning. Engineering must design the container, workflow, migration, and host integration details within the established stack decisions.
- Risks: unknown tunnel request limit, slow/fragile multi-architecture builds, rollback-incompatible migrations, and host/OAuth availability.

## Source request

GitHub Issue #9 requests images, compose, tag-driven GHCR publishing, hosted Mac deployment, ngrok authentication, backups, and operating documentation. This brief frames those as a verifiable operator outcome and makes green CI plus deployment commit verification an explicit release gate.
