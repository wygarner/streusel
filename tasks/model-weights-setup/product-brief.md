---
title: Don't distribute Demucs weights; operators fetch them in an explicit setup step
type: technical-improvement
issue: 76
status: ready-for-engineering-planning
---

# Product brief: Model weights setup

Durable product doc: [docs/product-docs/features/model-weights-setup/README.md](../../docs/product-docs/features/model-weights-setup/README.md). The doc is the source of truth; this brief summarizes it for planning.

## Problem and intended outcome

The Demucs author states that the pre-trained weights aren't MIT-licensed and are for research or scientific purposes only (facebookresearch/demucs #327, #508 and #267). Streusel bakes them into its published worker images, so it redistributes them. Streusel will soon be published as open source.

**Outcome:** no Demucs weights in Streusel's images, repository or release artifacts. The operator downloads them once, from Meta, in an explicit setup step that shows the terms and asks for confirmation. Until then, conversion is off and explains itself, and everything else works.

## Scope

- An operator command (for example `docker compose run --rm worker fetch-models`). It shows a notice, asks for confirmation, downloads only the weights this version needs from Meta's official source, verifies them, and stores them persistently.
- A non-interactive form for scripted installs, which still requires an explicit accept flag.
- A "conversion isn't set up" state:
  - Imports explains the command and accepts no audio;
  - every other area works;
  - Streusel reports healthy.
- Detecting missing, invalid or outdated weights, which puts conversion back into that state until the step runs again (with the notice again).
- The worker images stop containing Demucs weights, and the running worker still never downloads models.
- Release verification and CI still prove conversion without putting weights into any published artifact.
- Docs:
  - the README quick start;
  - setup docs;
  - the third-party notice;
  - release notes;
  - corrections to `stack.md` and `configuration-and-secrets.md`.

## Non-goals

- Another separation model.
- A web-app download button.
- Legal advice, or judging an operator's use.
- Changes to Basic Pitch.
- Changes to conversion quality, limits or audio handling.
- Telemetry.

## Requirements and acceptance criteria

The full list is in the [product doc § Acceptance criteria](../../docs/product-docs/features/model-weights-setup/README.md#acceptance-criteria). In summary:

1. No Demucs weights in images, the repo or release artifacts, checked for every release.
2. Nothing downloads without an explicit yes, or an explicit accept flag when non-interactive.
3. Downloads come only from Meta's official source, and unverified files are never used.
4. The weights persist across restarts, `down`/`up` and same-weights upgrades.
5. Before setup, Imports explains the step and accepts no audio, and everything else works and is healthy.
6. Different weights after an upgrade turn conversion off until setup runs again, which shows the notice again.
7. Conversion after setup is unchanged, including audio deletion on every path.
8. No runtime model downloads.
9. The docs are updated and "htdemucs, MIT" is corrected.
10. Release verification still proves end-to-end conversion.

## Privacy and security

- Upload, deletion and the sandbox are unchanged.
- No audio is accepted before setup.
- The download carries no Streusel identifier, and the notice says it goes to Meta.
- Only verified files are loaded.
- Logs record outcomes only.

## Links

- Product doc: [model-weights-setup](../../docs/product-docs/features/model-weights-setup/README.md)
- Related:
  - [structured-imports](../../docs/product-docs/features/structured-imports/README.md) (#66 PR 2, blocked by this);
  - [deployment-and-release](../../docs/product-docs/features/deployment-and-release/README.md);
  - [saved-tracks](../../docs/product-docs/features/saved-tracks/README.md).
- System docs:
  - [architecture.md](../../docs/system-docs/engineering/architecture.md);
  - [stack.md](../../docs/system-docs/engineering/stack.md);
  - [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md);
  - [release-strategy.md](../../docs/system-docs/operations/release-strategy.md);
  - [job-queue.md](../../docs/system-docs/engineering/job-queue.md);
  - [third-party-content.md](../../docs/third-party-content.md).
- Issue: [#76](https://github.com/wygarner/streusel/issues/76)

## Decisions already made (operator, 2026-11-22)

- Option 2: the operator fetches the weights, and Streusel doesn't redistribute them.
- An explicit setup step, not an automatic download, and no runtime downloads.

## Assumptions

- A non-interactive form exists, with an explicit accept flag.
- The notice is a plain summary plus links, since there's no license text to reproduce.

## For engineering to decide

- Where the weights live and how the worker and API learn that conversion is ready.
- The exact command.
- Verification (for example pinned checksums).
- How the API refuses uploads before setup, and how Imports learns this.
- How CI and release verification get weights without distributing them.
- The native development path.
- How a future model change such as #81 fits.

## Open questions

1. Should someone with licensing knowledge review the notice wording before the public release?
2. ~~Is downloading the weights for CI and developer tests acceptable?~~ **Decided (operator, 2026-11-22): yes, test-only.** Test images and CI may download them, using the same consented fetch step, into caches that are never published.

## Risks

- Operators may still be outside Meta's terms; the notice makes that visible but doesn't fix it.
- Meta's URLs may change or disappear, and there's no mirror by design.
- Upgrade friction for existing operators.
- CI and release verification need rework.
- #66 PR 2 is blocked until this lands.

## Source request (summarized)

The operator learned that the Demucs weights are research-only and that Streusel redistributes them in its images. Ahead of publishing Streusel as open source, they chose to stop distributing the weights and to have operators fetch them in an explicit, consented setup step.
