# Model weights setup: operators fetch Demucs weights themselves

**Issue:** [#76](https://github.com/wygarner/streusel/issues/76) (`technical-improvement`)  
**Status:** Ready for engineering planning  
**Blocks:** [Structured imports](../structured-imports/README.md) #66 PR 2, and Streusel's first public open-source release  
**Builds on:** [Deployment and release](../deployment-and-release/README.md), [Saved tracks](../saved-tracks/README.md) (conversion on Imports)

## Problem

Audio conversion separates stems with Demucs. Its code is MIT, but its author states that the pre-trained weights "are not covered by the MIT license, and are provided only for scientific purposes" ([facebookresearch/demucs#327](https://github.com/facebookresearch/demucs/issues/327); also [#508](https://github.com/facebookresearch/demucs/issues/508), [#267](https://github.com/facebookresearch/demucs/issues/267), which cites the MUSDB training data's license).

Streusel bakes those weights into the worker images it publishes, so the project **redistributes** them. Streusel's own AGPL license can't cover them. Before Streusel is published as open source, it must stop distributing them.

## Outcome

Streusel's images and repository contain **no Demucs weights**. Each operator who wants audio conversion downloads them **once, deliberately**, from Meta's official source, after being shown the terms. Everything else in Streusel works without them. Conversion stays off, and says why, until they're installed.

## Target user

The operator: the person who installs and runs Streusel on their own machine, and usually also its only user. They are comfortable running a documented command, but shouldn't have to read Demucs issues to understand the terms.

## Operator decision (2026-11-22)

- **Option 2:** Streusel doesn't redistribute the weights; the operator fetches them. Switching to a differently licensed model, and keeping the weights in the images, were both rejected.
- **An explicit setup step, not an automatic download:** the operator runs one command; the worker never downloads models on its own.

## User-facing behavior

### The setup step

- The operator runs **one documented command once**, for example `docker compose run --rm worker fetch-models` (engineering chooses the exact form and name).
- Before downloading anything, it shows a **short, plain notice**:
  - Streusel uses Meta's Demucs model for stem separation;
  - its authors say the weights are for research or scientific purposes only and aren't covered by Demucs's MIT license;
  - the operator downloads them directly from Meta and is responsible for using them within those terms;
  - links to the statements above;
  - the download size, and that the download goes from this machine to Meta's servers.
- It then asks the operator to **confirm**. Nothing downloads without a yes. *(Assumption)* A non-interactive form exists for scripted setups, but it still requires an explicit "I accept" flag. There's no environment-variable default that accepts silently.
- It downloads **only from Meta's official source**, never from a Streusel mirror, and **only the weights this Streusel version needs**.
- It **verifies** what it downloaded. Corrupt or unexpected files are rejected and not used.
- It ends with a clear result: either "Audio conversion is ready" or a plain failure ("Couldn't reach Meta's download server. Check your connection and run the command again", "The download didn't match the expected file …").
- The weights land in **persistent storage** that survives restarts, `docker compose down`/`up` and upgrades. Running the command again when they're already present and valid just says so.
- When an upgrade needs **different weights** (for example #66's six-stem model), conversion stays off until the operator runs the setup step again. The step shows the notice again for the new model.

### Before setup (or when the weights are missing or invalid)

- **Imports** shows that audio conversion isn't set up and how to set it up: the command, and a one-line reason ("Streusel doesn't ship the separation model; you download it from Meta once."). The upload controls are disabled. **No audio can be uploaded** while conversion can't run, so no file is ever accepted only to fail.
- Everything else works as usual: Create, the Create agent, Library, Patterns, the existing Imports list (open, rename, delete) and Sounds.
- The app reports Streusel as healthy. Conversion "not set up" is a normal state, not an error.
- `CONVERSION_ENABLED=false` still turns conversion off entirely, as today. "Not set up" is a separate, explained state.

### After setup

- Conversion works exactly as today: the same limits, progress, auto-save to Imports, and audio deletion.
- The running worker still **never** downloads models, and nothing reaches the network at runtime for models.

### Documentation the operator sees

- The README quick start and the setup docs include the step, the notice's substance and the links.
- The third-party notice lists the weights as "not redistributed; fetched by the operator", with the terms.
- The release notes for the version that ships this say: "After upgrading, audio conversion is off until you run `<command>` once."

## Non-goals

- Switching to another separation model, or training one.
- A web-app button that downloads the weights. Setup is an operator action on the machine, by decision.
- Legal advice, or deciding whether a given operator's use is within Meta's terms.
- Changing Basic Pitch (Apache-2.0), which may stay in the images.
- Changing conversion quality, limits or audio handling.
- Any telemetry or reporting of who set up the weights.

## Acceptance criteria

1. **No weights are distributed.** Published worker images, the repository, and CI release artifacts contain no Demucs weight files. A check proves it for every release.
2. **Explicit consent:** the setup step shows the notice and downloads nothing without an explicit yes. The non-interactive form requires an explicit accept flag.
3. **Official source and verification:** downloads come only from Meta's official source, and files that fail verification are rejected and never used.
4. **Persistence:** after setup, conversion works across restarts, `down`/`up` and an upgrade that needs the same weights, with no new download.
5. **Before setup, Imports** explains how to set it up and accepts no audio. Every other area works, and Streusel reports healthy.
6. **Changed weights:** an upgrade that needs different weights turns conversion off with the same explanation until setup runs again, and that run shows the notice again.
7. **Unchanged conversion:** after setup, conversion behaves exactly as before, including deletion of the audio on every path.
8. **No runtime downloads:** the running worker makes no network calls for models.
9. **Docs:** the README, setup docs, third-party notice and release notes describe the step and the terms. The incorrect "htdemucs, MIT" in `stack.md` is corrected.
10. **Release verification** still proves an end-to-end conversion. Engineering defines how the weights are present for that check without being distributed.

## Privacy and security

- **Uploaded audio stays temporary.** Nothing about uploads or deletion changes, and no audio can be uploaded before setup.
- **No AI key or account is involved.** The download carries no Streusel identifier, token or telemetry. Meta's server sees the operator's IP address, and the notice says the download goes to Meta.
- **Integrity:** only verified files are used. A tampered or partial download is rejected, so the worker never loads unverified model files.
- **The sandbox is untouched.**
- **Logs:** the setup step and the worker log outcomes only (for example "weights ready", "weights missing", "verification failed"), never paths outside the configured storage or anything about audio.

## Decisions and assumptions

- **Decision (operator):** option 2 with an explicit setup step, as above.
- **Assumption:** a non-interactive form exists with an explicit accept flag, for scripted installs.
- **Assumption:** the notice is Streusel's plain summary plus links to the author's statements. It doesn't reproduce a license, because none exists.
- **For engineering:**
  - where the weights live (a named volume or a host folder), and how the worker and API learn that conversion is ready;
  - the exact command;
  - how verification works (for example pinned checksums);
  - how the API refuses uploads before setup (a new error code or a status field), and how Imports learns this;
  - how CI and release verification get weights for testing without them entering any published artifact;
  - the native (non-Docker) developer path;
  - which tests need real weights;
  - how #66's switch to `htdemucs_6s` fits (fetch whatever the current worker needs).

## Open product questions

1. **The notice's exact wording.** Should it be reviewed by someone with licensing knowledge before the public release? The brief proposes plain wording plus links.
2. ~~**Developer and CI use of the weights.**~~ **Decided (operator, 2026-11-22):** test-only downloads are allowed. The test image and CI run the same consented fetch step into caches that are never published, so the end-to-end ML tests keep running. Published images and release artifacts still contain no weights.

## Risks

- **Licence ambiguity remains for operators.** Streusel stops distributing the weights, but operators who use them may still be outside the terms. The notice makes this visible; it doesn't resolve it.
- **Meta's URLs may change or disappear**, which would break new setups. A failure must be clear, with no fallback mirror.
- **Upgrade friction:** existing operators lose conversion until they run the step. Release notes and the Imports message must make this obvious.
- **Release verification and CI** currently assume baked weights and need rework.
- **#66 PR 2 is blocked** until this lands, because it changes the model to download.

## Related constraints

- [Architecture: conversion pipeline, no audio retention](../../../system-docs/engineering/architecture.md)
- [Stack: conversion models, releases, distribution](../../../system-docs/engineering/stack.md)
- [Configuration and secrets: worker settings, `HF_HUB_OFFLINE`, `CONVERSION_ENABLED`](../../../system-docs/security/configuration-and-secrets.md)
- [Release strategy: smoke and release verification](../../../system-docs/operations/release-strategy.md)
- [Job queue](../../../system-docs/engineering/job-queue.md)
- [Third-party content](../../../third-party-content.md)
