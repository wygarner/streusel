---
title: Structured imports — chord names, song sections and instrument parts
type: enhancement
issue: 66
status: ready-for-engineering-planning
---

# Product brief: Structured imports

Durable product doc: [docs/product-docs/features/structured-imports/README.md](../../docs/product-docs/features/structured-imports/README.md). The doc is the source of truth; this brief summarizes it for planning. Code layout follows the [Streusel code standard](../../docs/product-docs/features/code-standard/README.md) (#68), which settles naming, grouping, muting, visuals and sliders.

## Problem and intended outcome

Today an import is one `stack(...)` with a block per Demucs stem (`drums`, `bass`, `vocals`, `other`), and each pitched block is a bar-by-bar `note(...)` string for the whole song. Harmony shows up as raw pitches, the song has no visible structure, and guitar and keys are hidden in `other`, and the vocals come out as a `vocals` note part.

**Outcome:** an import reads like a song chart.

- **Song sections:** unclassified blocks lettered `section A`, `section B`… in order of first appearance, each written once, with an arrangement that plays them in song order.
- **Instrument parts:** a labelled, independently mutable part per instrument in each section (`drums`, `bass`, `rhythm guitar`, `lead guitar`, `keys`, `other`).
- **No vocals:** all vocal transcription is removed. Imports have no vocal part, and the sung melody doesn't reappear in another part.
- **Chords:** chordal parts are written as chord names (`C`, `Am7`, `G/B`) instead of individual notes. Bass and lead stay as notes.

## Scope

- Detect song sections and repeats, and letter them in order of first appearance. No role classification.
- Identify instrument parts beyond the four stems, including a rhythm and lead guitar split, falling back to `guitar` or `other`.
- Recognize chords in chordal parts on the bar grid. Keep notes for any stretch that can't be named.
- New generated layout: tempo, an "estimates" comment, section blocks with instrument parts, then the arrangement. Playing one section alone is a simple, discoverable one-line change.
- New fixtures (known structure, known progressions, rhythm and lead guitar) and snapshots.
- Remove today's `vocals` block from new imports.
- New conversions only.

## Non-goals

- Any vocal transcription (melody, lyrics, harmonies).
- Tabs, strumming or picking patterns, or extended jazz harmony.
- Timbre-matched sounds.
- Classifying sections by role (intro, verse, chorus, bridge, outro…).
- User-chosen structure or labels, or re-structuring existing imports.
- Migrating or rewriting existing imports, which are read-only (#40).
- Any AI or external service in conversion.
- Changes to Create AI, the agent's tools or Sounds.

## Requirements and acceptance criteria

The full list is in the [product doc § Acceptance criteria](../../docs/product-docs/features/structured-imports/README.md#acceptance-criteria). In summary:

1. Fixture sections are detected within one bar, repeats are written once, and the arrangement plays them in order.
2. Sections are lettered in order of first appearance, with the same letter for every repeat. No role names appear in the code or comments.
3. Each section lists only the instruments playing in it, in a fixed order. Commenting out any part keeps the code valid.
4. Separate `rhythm guitar` and `lead guitar` parts appear when both roles exist. Otherwise one correctly named part.
5. Chordal parts use chord names from the supported list, with at least 90% of fixture bars having the correct root and major or minor quality.
6. Bass and lead keep today's onset and pitch round-trip tolerance.
7. Headless evaluation of the arrangement matches the expected section sequence.
8. No vocal part, and no part reproduces the vocal melody, for a fixture with a distinct sung melody.
9. Fallbacks: no structure gives one section, an unnameable stretch keeps its notes, and an empty result stays silent and valid.
10. A typical import is noticeably shorter than today's, with snapshots guarding the layout.
11. Existing imports and the upload, progress, auto-save, naming and audio-deletion behaviour are unchanged.
12. A manual check on real recordings is recorded as pass or fail notes, with no filenames, titles or audio.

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

- Chord timing is simplified to the harmonic rhythm (about one or two chords per bar), not every strum.
- Instrument names come from `drums, bass, rhythm guitar, lead guitar, keys, other` (plus `guitar` as a fallback).

## Decisions already made

- Classified as an **enhancement** to import.
- Chords apply to chordal parts only.
- Sections are not classified by role, only lettered (operator decision, 2026-11-22).
- Fixed instrument names with neutral fallbacks.
- No vocal transcription (operator decision, 2026-11-22).
- New conversions only.

## For engineering to decide

- How to identify instruments, for example a six-stem separation model or role detection within `other`. This includes the licence check and the effect on image size and runtime.
- Section and chord detection methods, and whether they run in the worker or in pattern-gen.
- Whether the worker stops transcribing the vocals stem or pattern-gen drops it, and how vocal bleed into other parts is kept out.
- The `ConversionResult` contract change and how it is versioned.
- The Strudel constructs for sections, the arrangement and chords.
- Any stack.md update.

## Open questions

1. Is a simplified progression acceptable, or should chords keep the original strum rhythm?

## Risks

- Default Demucs has no guitar or keys stem, and nothing separates rhythm from lead. The split relies on role detection.
- Section boundaries and repeat matching on real recordings are untested.
- Chord accuracy on real recordings is untested. All tuning so far is on synthesized audio.
- Conversion time (about 151 s for 4 minutes on CPU) and the 3.2 GB image may grow.
- A cross-cutting contract change touches the worker, shared contracts, pattern-gen and fixtures.

## Source request (summarized)

The operator asked for three changes to imports: write chords instead of notes, split the song into sections (intro, chorus, bridge, etc.), and split it into instrument parts (bass line, drums, rhythm guitar, lead guitar, etc.). Follow-ups asked to remove all vocal transcription and not to classify sections by role.
