---
title: Make this repository public
type: technical-improvement
issue: 140
status: ready-for-engineering-planning
---

# Product brief: Public repository

Issue: [#140](https://github.com/wygarner/streusel/issues/140). There is no durable feature doc: app behavior doesn't change. The lasting decision is recorded in [stack.md § Public repo](../../docs/system-docs/engineering/stack.md).

## Problem and intended outcome

Streusel is AGPL-3.0 and the app links to `wygarner/streusel` as its source. The repository is private, so nobody else can follow that link, clone or fork Streusel, or propose a change.

**Outcome:** `wygarner/streusel` is public, under the same name and with its history, Issues and PRs. Someone who has never seen it can understand it, run it and contribute, and publishing exposes nothing beyond what the maintainer accepted below.

## Scope

- Readiness checks of everything that becomes public.
- Bringing public-facing docs up to date.
- Adding contribution and vulnerability-reporting guidance.
- Repository settings: branch protection, and approval for outside contributors' workflows.
- Changing the visibility, then verifying the result signed out.

## Non-goals

- Publishing a copy, or rewriting history.
- Changing the app, API, worker, data contracts or localhost-only boundary.
- Cutting a release, or making any container image public.
- Announcing or promoting Streusel.

## Requirements and acceptance criteria

1. Signed out, the repository, its README and its license are readable, and `git clone` over HTTPS works.
2. The app's source link opens this repository signed out.
3. From a clean clone, the README's steps bring up the stack. The steps don't need published images.
4. Before the change, a secret scan covers every ref that becomes public, including PR refs, at the commits current at that time. It has no unreviewed finding.
5. Before the change, Issues, PRs, their comments and attachments, and Actions logs and artifacts are checked for credentials, user audio, filenames, prompts and tracks. Anything found is removed, and any exposed credential is revoked, first.
6. No image containing Demucs weights is public before or after the change. The `v0.1.0`–`v0.1.2` worker images contain them (their Dockerfiles bake them in; #76 removed that).
7. `develop` and `production` reject force-pushes and deletion, and changes reach them through PRs. This is in place as soon as possible after the change, since the current private plan doesn't offer it.
8. Workflows from outside contributors need approval, and PRs from forks can't read secrets.
9. Public-facing docs don't contradict the code. Known cases: the status lines in `stack.md` ("Nothing is built yet") and `architecture.md` ("Not yet implemented"), and the AI-key promise in `.claude/commands/product.md`, which predates #57.
10. The repository says how to contribute, and how to report a vulnerability privately.
11. Package metadata states the license.
12. CI has run green on `develop` after the change, or the reason it can't is recorded.
13. The change happens last, after 4–6 and 9–11 are done, and only on the maintainer's explicit go-ahead at that time.

## Privacy and security

Uploaded audio stays temporary, the AI key stays with the operator's local server, and patterns stay in the opaque-origin sandbox. Publishing adds no telemetry, hosting or network exposure. Docs must keep telling operators not to expose the app.

Making the repository private again wouldn't recall anything already cloned, forked or cached.

## Decisions already made

- **(2026-11-30, maintainer) Change this repository's visibility.** This replaces "a copy, not a visibility flip". The reason to switch: a copy would break Issue and PR links and lose their history, and the readiness audit found no secrets.
- **(2026-11-30, maintainer) Accepted as public:** commit author names and email addresses, all branches and tags, Issues and PRs, and past Actions logs. The checks in 4–6 still apply: this doesn't cover credentials, user content or model weights.

## Evidence so far (2026-11-30)

- gitleaks on a fresh mirror (52 branches, 3 tags, 100 PR refs; 199 commits): one finding, the fake test value already listed in `.gitleaksignore`. No audio or model files in history.
- Issue and PR text was only pattern-matched. Actions logs and artifacts, attachments, and container-package visibility were **not checked**.
- CI is red: Actions refuses to start jobs because of account billing.

## Assumptions

- The name `wygarner/streusel` and the default branch `develop` stay.
- Contributions arrive as Issues and fork PRs, under AGPL-3.0, with no contributor agreement.
- Vulnerabilities are reported through GitHub's private reporting.
- Task briefs, agent commands and decisions that name the maintainer stay public.

## Open questions

1. Are the `v0.1.x` images to be deleted, or just kept private? Keeping them private satisfies this brief.
2. Does any employer or client have a claim on this code? The maintainer should confirm before the change.
3. Should stale branches be deleted first? They're harmless but clutter the public view.

## Risks

- **Irreversible:** anything missed becomes public permanently.
- **Weights:** a package's visibility could change alongside the repository's. Engineering must confirm how the existing images behave before the change.
- **Unprotected window** between the change and branch protection.
- **CI:** public runners are free, but the billing block may persist.
- **Outdated `production`:** it is well behind `develop`, so someone who picks it sees old code.

## Source request

The maintainer asked to make Streusel public, then chose changing this repository's visibility after engineering compared it with a copy.
