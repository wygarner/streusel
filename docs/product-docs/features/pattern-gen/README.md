# Pattern generation from conversion results

**Issue:** [#6](https://github.com/wygarner/streusel/issues/6)  
**Status:** Implemented. Since #68 PR 3, output follows the [Streusel code standard](../code-standard/README.md), and vocals are no longer rendered (#66).

## User problem and outcome

After audio has been converted to note events, a user needs short, readable Strudel code they can play, inspect, and edit. The code must sound like the converted events within the declared grid tolerance, rather than exposing worker data or requiring the user to understand the conversion format.

The target user is the person converting their own audio in Streusel. Pattern generation is also a reusable foundation for the AI evaluation harness; it has no user account or server interaction.

## Product behavior

- Given a valid conversion result, Streusel produces executable Strudel source with an explicit tempo and a `stack(...)` layout.
- It quantizes onsets to a 16th-note grid. It uses the conversion tempo when present; when it is absent, it derives a tempo from the event spacing. If the input has too little timing information to derive one, it uses 120 BPM so an otherwise valid result remains playable.
- Drums render as a separate readable mini-notation line for each non-empty hit type. The supported conversion hit names map to the Strudel default-bank sample names.
- Pitched events render as note patterns. Pitched events on the same quantized onset render as a chord; separate stems remain separate commented blocks so a user can mute a stem by commenting out its block.
- Repeated complete bars may be abbreviated only when playback remains equivalent at the grid and pitch tolerance. Abbreviation must not make the generated source harder to edit than the uncompressed form.
- An empty conversion result produces valid, silent, editable code rather than an error.
- A headless evaluator can run generated or supplied Strudel code and report scheduled events over a requested number of cycles without creating audio output.

## Non-goals

- Editing, playing, uploading, saving, or sharing patterns; those belong to the web-app work.
- Improving audio transcription, changing note-event schemas, or changing worker tempo detection.
- Musical-perfect transcription beyond the stated quantization and pitch round-trip tolerance.
- Sending data to a server, analytics provider, or AI provider.

## Acceptance criteria

1. For representative drum, pitched, chord, repeated-bar, empty, and missing-tempo results, output is valid readable Strudel source with an explicit playable tempo and independently commentable stem blocks.
2. A note-event → source → headless evaluation round trip yields the expected onsets and pitches within one 16th-note cell at the generated tempo; chords retain all constituent pitches.
3. Drum output uses only the defined conversion hit types and mapped default-bank samples.
4. Repetition shorthand, when used, produces the same events as its expanded bars over the tested cycles.
5. The headless evaluator is reusable by the AI eval harness and does not initialize audio.
6. Fixtures and snapshots make generated source reviewable and guard against readability regressions.

## Privacy and security

This feature operates entirely on `ConversionResult` data in the browser or CI. It must not receive, retain, display, or log uploaded audio, filenames, prompts, API keys, credentials, or tokens. Generated code remains untrusted when later executed and must therefore be sent only to the opaque-origin player defined by the architecture.

## Decisions and assumptions

- **Decision:** Prefer separate, non-empty drum hit-type lines over a combined drum line. This makes the converted result easier to inspect and selectively edit.
- **Decision:** Preserve the worker's `drums`, `bass`, `vocals`, and `other` grouping in commented source blocks; no new user-facing stem taxonomy is introduced.
- **Assumption:** The shared `ConversionResult` contract is sufficient; this feature should not need a database migration or a server API change.
- **Engineering decision:** Exact package APIs, tempo-estimation algorithm, Strudel syntax helpers, sample-name mapping details, and compression algorithm belong in the engineering task brief, provided they meet these behaviors.

## Risks

- Sparse or irregular event timing can make a derived tempo musically unhelpful even though the source is playable.
- Strudel syntax or default-bank behavior can constrain a direct representation of every converted event.
- Compression can reduce readability or alter event timing if equivalence is not tested over enough cycles.

## Related constraints

- [Architecture: conversion pipeline and untrusted-code sandbox](../../../system-docs/engineering/architecture.md)
- [Stack: TypeScript workspace and Strudel dependencies](../../../system-docs/engineering/stack.md)
- [Job queue: validated `ConversionResult` contract](../../../system-docs/engineering/job-queue.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
