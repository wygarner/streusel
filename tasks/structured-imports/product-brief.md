---
title: Structured imports — chord names, song sections and instrument parts
type: enhancement
issue: 66
status: implementation-in-progress
---

# Product brief: Structured imports

Durable product doc: [docs/product-docs/features/structured-imports/README.md](../../docs/product-docs/features/structured-imports/README.md). The doc is the source of truth; this brief summarizes it for planning. Code layout follows the [Streusel code standard](../../docs/product-docs/features/code-standard/README.md) (#68), which settles naming, grouping, muting, visuals and sliders.

## Problem and intended outcome

Today an import is one `stack(...)` with a block per Demucs stem (`drums`, `bass`, `vocals`, `other`), and each pitched block is a bar-by-bar `note(...)` string for the whole song. Harmony shows up as raw pitches, the song has no visible structure, and guitar and keys are hidden in `other`, and the vocals come out as a `vocals` note part.

**Outcome:** an import reads like a song chart.

- **Song sections:** unclassified blocks lettered `section A`, `section B`… in order of first appearance, each written once, with an arrangement that plays them in song order.
- **Instrument parts:** a labelled, independently mutable part per available stem in each section (`drums`, `bass`, `other`). The additive contract and renderer understand future guitar and piano stems, but the current worker does not claim to separate them.
- **No vocals:** all vocal transcription is removed. Imports have no vocal part, and the sung melody doesn't reappear in another part.
- **Chords:** chordal parts are written as chord names (`C`, `Am7`, `G/B`) instead of individual notes, played in the original strum rhythm where possible. Bass and lead stay as notes.

## Scope

- Detect song sections and repeats, and letter them in order of first appearance. No role classification.
- Keep the production four-stem separation model and label mixed accompaniment neutrally as `other`; do not guess guitar or keys from that mixture.
- Recognize chords in chordal parts on the bar grid. Keep notes for any stretch that can't be named.
- New generated layout: tempo, an "estimates" comment, section blocks with instrument parts, then the arrangement. Playing one section alone is a simple, discoverable one-line change.
- New fixtures (known structure, known progressions, strum patterns, and forward-compatible guitar roles) and snapshots.
- Remove today's `vocals` block from new imports.
- New conversions only.

## Non-goals

- Any vocal transcription (melody, lyrics, harmonies).
- Strum direction, accents or string spread, picking patterns, tabs, or extended jazz harmony. Strum timing is in scope.
- Timbre-matched sounds.
- Classifying sections by role (intro, verse, chorus, bridge, outro…).
- User-chosen structure or labels, or re-structuring existing imports.
- Migrating or rewriting existing imports, which are read-only (#40).
- Any AI or external service in conversion.
- Separate guitar/piano stems and rhythm/lead guitar output from current conversions. Their performance, quality and possible GPU execution are deferred to [#81](https://github.com/wygarner/streusel/issues/81).
- Changes to Create AI, the agent's tools or Sounds.

## Requirements and acceptance criteria

The full list is in the [product doc § Acceptance criteria](../../docs/product-docs/features/structured-imports/README.md#acceptance-criteria). In summary:

1. Fixture sections are detected within one bar, repeats are written once, and the arrangement plays them in order.
2. Sections are lettered in order of first appearance, with the same letter for every repeat. No role names appear in the code or comments.
3. Each section lists only the instruments playing in it, in a fixed order. Commenting out any part keeps the code valid.
4. Current worker results use neutral `other` for mixed accompaniment rather than guessing guitar or keys. Forward-compatible guitar/piano result fields remain valid and render safely.
5. Chordal parts use chord names from the supported list, with at least 90% of fixture bars having the correct root and major or minor quality.
6. Chords play at the original strum onsets within one 16th cell (at least 90%) in a known-strum fixture, and are held for their harmonic length when the rhythm is sustained or unreadable.
7. Bass and other note fallbacks keep today's onset and pitch round-trip tolerance.
8. Headless evaluation of the arrangement matches the expected section sequence.
9. No vocal part, and no part reproduces the vocal melody, for a fixture with a distinct sung melody.
10. Fallbacks: no structure gives one section, an unnameable stretch keeps its notes, and an empty result stays silent and valid.
11. A typical import is noticeably shorter than today's, with snapshots guarding the layout.
12. Existing imports and the upload, progress, auto-save, naming and audio-deletion behaviour are unchanged.
13. A manual check on real recordings is recorded as pass or fail notes, with no filenames, titles or audio.

## Privacy and security

- **Temporary audio:** structuring runs within the existing job or on derived data. No audio, stems or features persist, and the deletion and two sweeps stay as they are.
- **No AI and no external calls in conversion:** new models are baked into the image and run offline. The AI provider key is irrelevant to this flow and stays API-only.
- **Sandbox:** imports remain untrusted code that runs only in the opaque-origin player.
- **Logs:** today's fields only. Never chord progressions, section or instrument lists, or names.

## Links

- Product doc: [structured-imports](../../docs/product-docs/features/structured-imports/README.md)
- Related product docs: [pattern-gen](../../docs/product-docs/features/pattern-gen/README.md), [saved-tracks](../../docs/product-docs/features/saved-tracks/README.md)
- System docs: [architecture.md](../../docs/system-docs/engineering/architecture.md), [stack.md](../../docs/system-docs/engineering/stack.md), [job-queue.md](../../docs/system-docs/engineering/job-queue.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)
- Issue: [#66](https://github.com/wygarner/streusel/issues/66)

## Assumptions

- Current conversions use `drums`, `bass`, and `other`. The additive contract also accepts `guitar` and `piano` for future workers.

## Decisions already made

- Classified as an **enhancement** to import.
- Chords apply to chordal parts only.
- Sections are not classified by role, only lettered (operator decision, 2026-11-22).
- Fixed instrument names with neutral fallbacks.
- No vocal transcription (operator decision, 2026-11-22).
- Chords keep the original strum rhythm where possible, with a harmonic-rhythm fallback (operator decision, 2026-11-22).
- New conversions only.
- Keep four-stem `htdemucs` for #66. A six-stem CPU run exceeded the 151-second baseline by more than 5.1× and was stopped after 780 seconds; instrument-specific separation is deferred to #81 (operator decision, 2026-11-23).

## For engineering to decide

- Section and chord detection methods, and whether they run in the worker or in pattern-gen.
- Whether the worker stops transcribing the vocals stem or pattern-gen drops it, and how vocal bleed into other parts is kept out.
- The `ConversionResult` contract change and how it is versioned.
- The Strudel constructs for sections, the arrangement and chords.
- Any stack.md update.

## Open questions

None. All were settled by the operator on 2026-11-22.

## Risks

- Strum onsets may blur in dense mixes, so the harmonic-rhythm fallback may be common.

- Four-stem Demucs has no guitar or keys stem. Current conversions deliberately retain neutral `other`; #81 owns investigation of instrument-specific separation.
- Section boundaries and repeat matching on real recordings are untested.
- Chord accuracy on real recordings is untested. All tuning so far is on synthesized audio.
- Structure analysis adds CPU work to the roughly 151-second conversion baseline; PR 2 remeasures it. The rejected six-stem experiment is not shipped.
- A cross-cutting contract change touches the worker, shared contracts, pattern-gen and fixtures.

## Source request (summarized)

The operator asked for three changes to imports: write chords instead of notes, split the song into sections (intro, chorus, bridge, etc.), and split it into instrument parts (bass line, drums, rhythm guitar, lead guitar, etc.). Follow-ups asked to remove all vocal transcription, not to classify sections by role, and to keep the strum rhythm where possible.
