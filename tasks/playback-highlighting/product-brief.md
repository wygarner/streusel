---
title: Highlight notes and chords in the code while a pattern plays
type: enhancement
issue: 97
status: approved
---

# Product brief: playback highlighting

**Source request (operator, 2026-11-23):** "strudel is able to highlight notes and chords when they play in the code. Are we able to do that right now?", then "add note highlighting while patterns play".

**Durable doc:** [docs/product-docs/features/playback-highlighting/README.md](../../docs/product-docs/features/playback-highlighting/README.md). It holds the full behavior, non-goals and privacy section. This brief is the handoff summary.

## Problem and outcome

**Problem:** on strudel.cc, the code lights up as it plays. In Streusel Create it doesn't, because Streusel doesn't use `@strudel/codemirror`, which bundles the evaluator ([player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md)). Users can't see which token is sounding.

**Outcome:** while a track plays in Create, every event highlights the code it came from (notes, chord symbols, scale degrees and sound names in mini-notation, at least whatever strudel.cc 1.2.x highlights), in time with the audio. Pattern code still runs only in the opaque-origin player.

## Scope

- Create's editor, whenever it plays.
- Highlight on event start, clear on event end, several at once.
- Stop and failed evaluations clear all highlights.
- Edits while playing never leave a highlight on the wrong text.

**Non-goals:** a setting or theming for highlights; highlighting outside Create's editor; highlighting code Strudel doesn't trace; auto-scrolling to the playing code; adopting `@strudel/codemirror` or evaluating code in the app.

## Acceptance criteria

1. `note("c e g b")`: each note is highlighted in turn, in step with the audio, one at a time.
2. `chord("<Am C>").voicing()`: the chord symbol that is sounding is highlighted for its whole cycle.
3. New-track starter (#93): `bd` lights up on every beat and `hh` on every offbeat. Sliders and the piano roll still work.
4. Parts of a `stack` that play together are highlighted together.
5. Stop clears all highlights immediately. Playing again restores them.
6. Editing during playback never leaves a highlight on text that didn't produce the sound. Evaluating again makes highlights follow the new code.
7. No change to the file, cursor, selection, undo history, unsaved state or scroll.
8. A dense pattern (`s("hh*32")` at 180 BPM) has no audible glitches compared with today.
9. Highlights are readable in light and dark themes.
10. The player stays opaque-origin, only numeric code positions cross to the app, and the e2e "no evaluator in the app bundle" check still passes.

## Privacy and security

There is no new stored or server data and nothing is logged. The player sends the app positions only, never code text. The app treats them as untrusted, validates them and ignores any outside the current code. This is the same approach as sliders (#68).

## Decisions and assumptions

- **Decision (operator, 2026-11-23):** build Strudel-style highlighting, keeping the sandbox as it is.
- **Assumption:** always on, with no toggle in v1, matching strudel.cc.
- **Assumption:** a subtle outline like strudel.cc. Exact styling is a design detail.
- **Assumption:** what lights up matches Strudel 1.2.x for the same code.
- **For engineering:** the protocol message, timing and batching across the iframe, stale-position handling after edits (follow the text, or pause until the next evaluation), rate limits, the CodeMirror decoration, and how the player reads event locations.

## Open questions

1. Is a toggle needed, and should `prefers-reduced-motion` affect highlighting?
2. Should the code standard or new-track comment mention highlighting? (Assumption: no.)

## Risks

- Message volume on dense patterns could cost CPU or affect audio timing.
- Stale positions once the user edits during playback.
- A Strudel upgrade could change what is highlighted.
- A busy editor when many parts play.

## Related

[Create workspace](../../docs/product-docs/features/create-workspace/README.md) · [Code standard](../../docs/product-docs/features/code-standard/README.md) §8–9 · [Player sandbox](../../docs/system-docs/engineering/player-sandbox.md) · [Architecture](../../docs/system-docs/engineering/architecture.md)
