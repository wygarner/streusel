# Structured imports: chords, song sections and instrument parts

**Issue:** [#66](https://github.com/wygarner/streusel/issues/66)  
**Status:** Implemented (#66): contract [#75](https://github.com/wygarner/streusel/pull/75), worker structure [#83](https://github.com/wygarner/streusel/pull/83), rendering [#80](https://github.com/wygarner/streusel/pull/80). Real-recording check passed 2026-11-23. Guitar and keys separation is deferred to [#81](https://github.com/wygarner/streusel/issues/81).

**Follows:** the [Streusel code standard](../code-standard/README.md) (#68). Where the two differ, the standard wins.  
**Builds on:** [Pattern generation](../pattern-gen/README.md) (#6), [Saved tracks](../saved-tracks/README.md) (#40), the conversion worker (#5)

## User problem and outcome

A finished import today is one `stack(...)` with a block per Demucs stem (`drums`, `bass`, `vocals`, `other`). Each pitched block is a long `note(...)` string covering the whole song, bar by bar. It plays, but it is hard to work with as music:

- Harmony appears as individual pitches like `[c4,e4,g4]`, not as chords like `C`, so the user has to work out the progression themselves.
- The sung melody appears as a `vocals` note part, which most users don't want in an instrumental remix.
- The song has no shape. Intro, verse, chorus and bridge all sit in one long list of bars, so the user can't find a part of the song that repeats, or loop or rework it.
- The instruments are named after the separation model, not after what a musician plays. Guitar, keys and pads all land in `other`, and there is no split between a rhythm part and a lead line.

**Outcome:** an import reads like a song chart. The code is organized into **song sections** played in order, each section has labelled `drums`, `bass`, and neutral `other` parts when present, and chordal material is written as **chord names**. A user can quickly find repeated sections, inspect the harmony, and mute or rewrite each available part.

## Target user

A person converting audio they have the rights to on Imports, then opening the import in Create to learn, remix or rewrite it. They know basic music terms (chord names, verse and chorus), but they shouldn't need to know how Streusel's conversion works.

## User-facing behavior

### Overall layout of an imported track

- The code opens with the tempo, as today, followed by one clearly labelled block per **song section**, then an **arrangement** that plays the sections in song order with their lengths in bars.
- A section that repeats in the song (for example, a part heard three times) is written **once** and played several times by the arrangement. Repeats that differ noticeably are separate sections, such as `section B` and `section B2`.
- **Sections are not classified.** Streusel does not name sections by their role (intro, verse, chorus, bridge and so on). Each distinct section gets a neutral letter in order of first appearance: `section A`, `section B`, `section C`… The arrangement's order and repeats (for example `A B C B C D C`) show the song's form. The user can rename sections in the code if they want. Names are valid, readable identifiers in the code.
- A short comment at the top of the file says that section boundaries, instrument names and chords are **estimates** from the audio.
- The user can play a single section on its own by changing one obvious line (for example, by playing that section instead of the arrangement). Engineering chooses the exact Strudel form; the requirement is that it is simple and easy to discover from the code's comments.

### Instrument parts within a section

- Each section holds one labelled part per available stem. Current conversions list them in the fixed order `drums`, `bass`, `other`.
- An instrument that is silent in a section is left out of that section. An instrument that is silent in the whole song is left out entirely.
- Each instrument part can be muted by commenting out its line or block, as stem blocks can today, and the code stays valid.
- Drums keep one line per hit type (kick, snare, hi-hat…), using today's sample mapping.
- Guitar, keys, pads and other mixed accompaniment remain `other`: the current four-stem worker cannot separate them reliably and does not guess. The additive result contract and renderer accept future `guitar` and `piano` stems, but current conversions do not emit them; investigation is tracked in [#81](https://github.com/wygarner/streusel/issues/81).
- **No vocals.** Imports contain no vocal part. The vocals are not transcribed at all, and the sung melody must not reappear in another part (for example, as a `lead guitar` or `other` line). This replaces today's `vocals` block. A song that is only vocals produces silent, valid code.
- Each part keeps a sensible default sound (as today: for example `sawtooth` for bass), and the user can change sounds freely.

### Chords instead of notes

- Chordal material in `other` (and in any future guitar/keys result) is written as a **chord progression using chord names** (for example `C`, `Am7`, `F`, `G/B`), and plays as voiced chords. A chord progression is far shorter and easier to edit than the individual notes.
- **Chords keep the original strum rhythm where possible.** The chord names say *what* is played, and a separate rhythm on the 16th-note grid says *when* each strum or stab lands. For example, a progression like `<C Am F G>` is played on a rhythm like `x ~ x x ~ x x ~`. The user can change the chords and the rhythm independently.
- Repeated strum rhythms are written once and reused, like repeated bars today.
- Where the strum rhythm can't be detected with reasonable confidence, that stretch falls back to the harmonic rhythm: each chord is held for its full length, about one or two chords per bar. The chord names are still correct.
- The rhythm covers strum onsets only. Strum direction, accents and the spread between strings are flattened, in the same way that velocity and swing are flattened today.
- Single-line parts such as bass stay as **notes**, since they are melodies, not chords.
- Chord names use the most common symbols: major, minor, 7, maj7, m7, sus2, sus4, dim, aug and slash bass. Anything more complex is simplified to the nearest of these.
- If a stretch of a chordal part can't be named as a chord with reasonable confidence, that stretch stays as notes, so the sound is never lost.

### Imports and other flows

- The new layout applies to **new** conversions. Existing imports are read-only (#40) and are never rewritten.
- The import flow is otherwise unchanged: the same file picker, limits, stage-aware progress, errors, auto-save to Imports, generated names, and deletion of the audio when the job finishes. If structuring adds noticeable time, progress shows it as a stage, as separation and transcription already do.
- Very short clips, or audio with no clear repeated structure, produce a single section (for example `section A`) with its instrument parts. That is still a valid, playable import.
- An empty or silent result produces valid, silent, editable code, as today.

## Non-goals

- Any vocal transcription: no sung melody, lyrics or vocal harmonies in imports.
- Strum direction, accents, string spread, picking or fingering patterns, guitar tabs, or fret positions. Strum *timing* is in scope.
- Exact voicings, inversions beyond slash chords, or extended jazz harmony (9, 11, 13, alterations).
- Separate guitar/piano stems or rhythm/lead guitar output from current conversions. `htdemucs_6s`, alternatives and optional GPU execution are deferred to #81 after the six-stem CPU benchmark exceeded the stop rule.
- Choosing sounds that match the original timbre (for example, a distorted-guitar sample). Default sounds only.
- Classifying sections by role (intro, verse, chorus, bridge, outro…).
- Letting the user pick the structure, labels or instruments before or during conversion, or re-running structuring on an existing import.
- Rewriting or upgrading existing imports.
- Sending any audio or conversion result to an AI provider to label sections or instruments. Structuring is done locally by Streusel's own conversion.
- Changes to Create AI, the Create agent's tools or Sounds.

## Acceptance criteria

1. **Sections.** For synthetic fixtures with a known structure (for example A B C B C D C E), the import contains one block per distinct section and an arrangement in song order. Section boundaries fall within one bar of the truth. Repeated sections are written once and reused.
2. **Section names.** Sections are lettered in order of first appearance, with the same letter for every repeat of a section. No role names (`intro`, `verse`, `chorus`, `bridge`, `outro`…) appear in generated code or comments.
3. **Instruments.** Each section lists only the available `drums`, `bass`, and `other` parts in fixed order. Commenting out any single part, in any section, leaves code that still evaluates.
4. **Neutral fallback.** Mixed accompaniment stays `other`; current conversions do not guess guitar, keys, rhythm guitar or lead guitar. Additive guitar/piano result fields remain valid and render safely for forward compatibility.
5. **Chords.** In fixtures with known progressions, chordal parts are written as chord names. At least 90% of bars have the correct root and quality (major or minor) at the generated tempo, and every chord name comes from the supported symbol list.
6. **Strum rhythm.** In a fixture where a chordal part plays a known strum rhythm, the import plays each chord at the original strum onsets within one 16th cell (at least 90% of onsets), with no extra strums. In a fixture with sustained chords, or with unreadable rhythm, chords are held for their harmonic length.
7. **Notes stay notes.** Bass and note-based `other` fallbacks round-trip with the same onset and pitch tolerance as today (pattern-gen § Acceptance criteria 2).
8. **Equivalence.** Playing the arrangement produces the song's sections in order with the stated bar lengths. Headless evaluation of the full import matches the expected sequence of sections.
9. **No vocals.** For a fixture with a distinct sung melody over instruments, the import has no vocal part and no part reproduces the vocal melody's notes. The current `vocals` block is gone from new imports.
10. **Fallbacks.** A clip with no repeated structure yields one valid section. A stretch of a chordal part that can't be named keeps its notes. An empty result is valid and silent.
11. **Readability.** A typical 3–4 minute import is noticeably shorter than today's output for the same input, and reviewable snapshots guard the layout.
12. **Unchanged flows.** Existing imports are untouched. Upload limits, progress, auto-save, naming and audio deletion behave exactly as today, and the existing upload-deletion tests still pass.
13. **Real recordings.** Before release, a manual check on a few real recordings (the operator's own audio, never committed) confirms that sections, instruments and chords are useful. The results are recorded as pass or fail notes in the task folder, without filenames, titles or audio.

## Privacy and security

- **Uploaded audio stays temporary.** Structuring must happen within the existing job, before the upload is deleted, or work on data derived from it (stems or note events). It must not keep, cache or copy the audio, stems or features beyond the job, and the deletion and the two 1-hour sweeps stay as they are. Saved imports still contain only Strudel code.
- **No provider key on the server path for this feature, and no AI.** Conversion doesn't call Anthropic or any other external service. Any new model is baked into the worker image and runs offline (`HF_HUB_OFFLINE=1`), like the current ones.
- **Untrusted code stays sandboxed.** Imports are still untrusted code. They run only in the opaque-origin player and never in the parent app. The lists keep their rule of never running or previewing code.
- **Logging.** Logs keep today's fields only: job ID, byte size, duration, format, stage and status. Chord progressions, section names, instrument lists and track names are not logged. They describe the user's audio.
- No filenames, titles or artist names appear in generated code or comments. Section names are letters only, and instrument names come only from the fixed list above.

## Decisions and assumptions

- **Decision:** this is an **enhancement** to the existing import (conversion + pattern-gen + auto-save), not a new feature.
- **Decision:** chords apply to chordal parts only. Bass and lead stay as notes.
- **Decision (operator, 2026-11-22):** sections are not classified by role. They are lettered `section A`, `section B`… in order of first appearance.
- **Decision:** instrument names come from a fixed list, with neutral fallbacks instead of low-confidence guesses.
- **Decision:** new conversions only. Existing imports are not migrated.
- **Decision (operator, 2026-11-22):** chords keep the original strum rhythm where possible, and fall back to the harmonic rhythm otherwise.
- **Decision (operator, 2026-11-22):** remove all vocal transcription. Imports have no vocal part. The vocals are separated out only so they don't bleed into instrument parts.
- **Decision (operator, 2026-11-23):** keep four-stem `htdemucs`. The six-stem run was stopped after more than 780 seconds while still separating, versus a 151-second end-to-end baseline and a 226.5-second stop threshold. Instrument-specific separation is deferred to #81.
- **For engineering:** section and chord detection, the additive `ConversionResult` shape, and the exact Strudel constructs remain implementation decisions recorded in the task brief.

## Open product questions

None. The operator settled vocals, section naming and strum rhythm on 2026-11-22 (see Decisions).

## Risks

- **Strum detection.** Strum onsets in a dense mix may blur with drums or other parts. The harmonic-rhythm fallback keeps chords correct, but may be common on real recordings.

- **Instrument identification is intentionally limited.** Four-stem Demucs has no guitar or keys stem, so current conversions keep mixed accompaniment as `other`. #81 owns any future expansion.
- **Section detection quality.** Boundaries and repeat matching on real recordings are untested. A slightly varied repeat may get a new letter, or two different parts may share one.
- **Chord recognition quality on real recordings is unknown.** The current thresholds were tuned on synthesized audio only (stack.md § Conversion models).
- **Conversion time** may grow from structure analysis and is remeasured in PR 2. The rejected six-stem model is not shipped.
- **A larger contract change** touches the worker, shared contracts, pattern-gen, fixtures and snapshots together.

## Related constraints

- [Architecture: conversion pipeline, no audio retention, untrusted code](../../../system-docs/engineering/architecture.md)
- [Stack: conversion models, licences, offline runtime](../../../system-docs/engineering/stack.md)
- [Job queue: `ConversionResult` contract](../../../system-docs/engineering/job-queue.md)
- [Player sandbox](../../../system-docs/engineering/player-sandbox.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
- [Pattern generation](../pattern-gen/README.md) · [Saved tracks](../saved-tracks/README.md)
