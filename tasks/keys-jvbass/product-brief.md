---
title: "Keys: make jvbass available as a pitched sound"
type: enhancement
issue: 113
status: ready-for-engineering-planning
---

# Product brief: `jvbass` on Keys

**Source request (operator, 2026-11-24), summarized:** explain why the new-track starter's `jvbass` sound is unavailable in Keys, then proceed with the recommended narrow product change that makes it available without exposing the full Dirt samples catalog.

**Durable product doc:** [Keys virtual keyboard](../../docs/product-docs/features/virtual-keyboard/README.md), especially Sound, Playing, acceptance criterion 4, and Privacy and security.

**Issue:** [#113](https://github.com/wygarner/streusel/issues/113)

**Relevant system docs:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code, privacy), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (Keys protocol and catalog validation), [stack.md](../../docs/system-docs/engineering/stack.md), and [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md). Related product docs: [Code standard](../../docs/product-docs/features/code-standard/README.md) and [Sounds catalog](../../docs/product-docs/features/strudel-sound-parity/README.md).

## Classification

`enhancement`: Keys already exists and already plays pitched catalog sounds. This request expands that existing behavior to one sound that the product now uses as a pitched bass.

## Problem and intended outcome

The new-track starter uses `jvbass` with `note(...)`, presenting it as a pitched bass users can hear and edit. Keys nevertheless omits it because `jvbass` belongs to the Dirt samples group, which Keys currently treats wholesale as one-shot sounds. A user cannot choose the starter's bass sound to try a melody, play a chord, or record a matching take.

After this enhancement, a user can find and choose `jvbass` in Keys and use every existing Keys workflow with it. The change stays narrow: it does not turn Keys into a sample-pad interface or expose unrelated Dirt sounds.

## Scope

- Add `jvbass` to the searchable Keys sound picker, labelled within the Dirt samples group.
- Treat `jvbass` as pitched for all existing Keys behaviors: loading, held notes, hand-played chords, chord mode, recording, take playback and insertion.
- Keep catalog validation and existing failure behavior: if the trusted catalog does not contain or cannot load `jvbass`, show the normal text failure and keep the previous sound active.
- Keep `piano` as the default sound and preserve a user's valid remembered sound preference.
- Keep all existing accessibility, keyboard focus, latency and one-sound-at-a-time behavior.

## Non-goals

- Adding any Dirt sound other than `jvbass`.
- Inferring automatically that a sample is pitched from its name, file count, filenames or audio.
- Making the full Dirt group, drum machines, drum pads or arbitrary one-shots playable from Keys.
- Changing the Sounds catalog, its upstream sample maps, sample hosting, licenses or attribution.
- Changing the starter track, inserted take notation, Keys UI layout, scales, chords or recording rules.
- Adding APIs, server work, AI behavior, browser-storage keys, database changes or configuration switches.

## User-visible requirements

1. Searching the Keys sound dialog for `jvbass` shows one selectable result under Dirt samples.
2. Choosing `jvbass` makes it the active Keys sound after it loads; during loading and on failure, the existing status and fallback behavior remain unchanged.
3. Pointer, touch and computer-key presses play and release `jvbass` notes under the existing Keys rules.
4. Chord mode plays `jvbass` triads and sevenths exactly as it does with other sounds.
5. A user can record a `jvbass` take, play it once, and insert it. The inserted code names `jvbass` and otherwise follows the existing take format.
6. No other Dirt entry appears in the picker or is accepted through the Keys playback or take paths.
7. `piano` remains the default for a user without a valid remembered sound preference.

## Acceptance criteria

1. With the trusted Dirt catalog available, a case-insensitive partial search finds `jvbass` under Dirt samples and selecting it succeeds.
2. Held-note release, simultaneous notes and chord mode work with `jvbass` without changing the existing Keys latency budget.
3. Record, Play take and Insert work with `jvbass`; the inserted snippet evaluates and reproduces the take through the sandboxed player.
4. Representative non-`jvbass` Dirt entries remain absent from search and are rejected if a caller attempts to use them in any Keys message.
5. A missing or failed `jvbass` load produces the existing accessible text error, does not replace the active sound, and does not expose sample URLs or other unsafe details.
6. Existing Keys accessibility, focus isolation, sandbox isolation, startup budget and privacy checks continue to pass.

## Privacy and security

- Every note and take still sounds inside the existing opaque-origin preview-only player. The app must not gain a pattern evaluator.
- `jvbass` must be validated against the trusted catalog in both the parent-facing selection path and the player. A name alone is not authority to load an arbitrary sound.
- Only the catalog group and sound name plus the existing bounded numeric note/timing fields cross the player boundary. No code, credentials, prompts, customer data or app state is added to the protocol.
- No new network host is needed: `jvbass` already comes from the pinned Dirt sample source allowed by the player CSP.
- Keys continues to call no Streusel API or AI service. Notes and takes are not logged or stored. The existing non-sensitive remembered sound preference may hold `dirt-samples` / `jvbass`; no new browser-storage key is needed.
- Uploaded audio, temporary storage and deletion guarantees are unaffected.

## Decisions already made

- **Operator, 2026-11-24:** make `jvbass` available in Keys.
- **Product:** use a narrow curated exception. `jvbass` is the only Dirt entry in scope; the rest of Dirt remains unavailable.
- **Product:** show `jvbass` under Dirt samples rather than disguising its source as a synth or another group.
- **Product:** `jvbass` gets the complete existing Keys workflow; it is not playback-only.
- **Product:** `piano` remains the default.

## Assumptions

- The pinned trusted catalog continues to contain an entry named exactly `jvbass` in `dirt-samples`.
- Existing group labels and search behavior can identify the result as Dirt samples without a new UI concept.
- Existing Keys preference migration behavior falls back safely if an older build reads a remembered `jvbass` selection it does not support.

## Decisions for engineering

- How to represent a sound-level pitched exception without weakening the typed player protocol for all Dirt entries.
- Where the curated eligibility rule lives so the picker, stored-preference validation, live-note loading, take playback and player-side rejection cannot drift.
- Which focused protocol, player, picker and browser tests best prove both the positive `jvbass` path and rejection of other Dirt entries.

These are implementation and contract-design choices. The required product result is the same whichever representation engineering chooses.

## Open questions

None blocking. Any proposal to add more Dirt instruments requires a separate product decision with the specific names and user value documented.

## Risks

1. A picker-only change could display `jvbass` while the typed protocol or player still rejects it.
2. Broadening a group enum instead of checking the sound name could accidentally expose every Dirt entry.
3. Eligibility rules duplicated across the parent and player could drift, causing remembered preferences or take playback to fail.
4. Sample-loading or pitch behavior could differ from synths across the keyboard range; focused browser coverage is needed without changing the existing latency promise.
