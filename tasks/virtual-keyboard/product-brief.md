---
title: "Create: Keys drawer, a virtual keyboard to play and record notes and chords as patterns"
type: new-feature
issue: 100
status: ready-for-engineering
---

# Product brief: Keys (virtual keyboard)

**Source request (operator, 2026-11-23), summarized:** an interface where users create patterns by playing a virtual keyboard. They should be able to select sounds, view the scale, and play notes or chords.

**Durable doc:** [docs/product-docs/features/virtual-keyboard/README.md](../../docs/product-docs/features/virtual-keyboard/README.md). It holds the full behavior, accessibility, non-goals and privacy section. This brief is the handoff summary.

**Relevant system docs:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code, Observability), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (protocol, frames, budgets), [stack.md](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) (browser-storage table). Related product docs: [Create workspace](../../docs/product-docs/features/create-workspace/README.md), [Sounds catalog](../../docs/product-docs/features/strudel-sound-parity/README.md), [Code standard](../../docs/product-docs/features/code-standard/README.md), [Playback highlighting](../../docs/product-docs/features/playback-highlighting/README.md).

## Problem and outcome

**Problem:** in Create, every note has to be typed as Strudel code, or come from the AI or an audio import. Users must know note names, octaves and mini-notation before they hear an idea. They have no way to see a scale or try its chords by ear.

**Outcome:** a **Keys** drawer under Create's editor shows an on-screen piano. The user picks a pitched sound and a key/scale, sees the scale on the keys, and plays notes or, in chord mode, the scale's diatonic chords. They **record a take live** against a metronome, snapped to a grid, hear it back, and **insert** it at the cursor as plain, standard-form Strudel code.

## Scope

- Toolbar toggle and resizable bottom drawer in Create, at the editor's width, with a bottom sheet at phone width.
- Sound picker: pitched sounds from the trusted catalog, searchable, default `piano`.
- Root and scale picker, with scale marking on the keys (not colour-only) and the scale written out as text.
- Playing by pointer, touch and a focus-scoped computer-key map. Several keys at once; octave shift.
- Chord mode: diatonic triads or 7ths per degree, with chord-symbol labels. Out-of-scale keys are disabled.
- Live recording: tempo (default from the file's `setcpm`, else 120), 1/2/4/8 bars, grid (1/4 to 1/16, plus triplets), metronome, one-bar count-in, automatic stop, Stop and Cancel.
- Snapping: onsets snap to the grid, same-step onsets become chords, lengths snap to grid steps and are cut at the next onset, gaps become rests. One part per take.
- Take review: summary, code as text, Play take (once), Insert, Re-record, Discard. Takes are kept in memory only.
- Insert uses Create's shared insert rules (at the cursor, one undo step, never plays). Note names with chord stacks, one bar per cycle, and a short comment. `setcpm` is never added or changed, and a tempo mismatch is shown.

**Non-goals:** MIDI hardware, step entry or note editing, recording over the playing track, loop or overdub, multiple parts, velocity, sustain or effects, drums on the keys, non-4/4 or swing, inversions or voicings, `chord()`/scale-degree output, custom scales, saving takes separately, any agent integration, and changes to the catalog, conversion, saved tracks or AI. The full list is in the durable doc.

## Acceptance criteria

The durable doc's [Acceptance criteria](../../docs/product-docs/features/virtual-keyboard/README.md#acceptance-criteria) (1–20) are authoritative. In summary:

1. The drawer opens and closes from the toolbar and is resizable by pointer and keyboard. Its state persists. It works at phone width as a sheet. Closing or leaving stops sound and recording, and prompts if there is an un-inserted take.
2. The sound list is pitched-only and searchable, with a failure shown as text. The scale marking is accessible, the scale names are accepted by Strudel's `scale()` (tested), and the notes are written as text.
3. Pointer, touch and computer keys sound held notes until release. Computer keys work only when the keyboard area has focus (tested). Note-start latency is measured against a recorded budget.
4. Chord mode plays the correct diatonic triads and 7ths. Unit tests cover every degree of major, natural minor, harmonic minor and dorian.
5. Recording has a count-in, runs for the chosen bars and tempo, and stops itself. Stop keeps the take and Cancel discards it. Snapping is unit-tested for every grid, including triplets. Timing comes from key presses, not audio output (tested with simulated latency).
6. Play take plays once through the sandbox and stops Create playback first. An empty take can't be inserted.
7. Insert is one undo step at the cursor and never plays. The inserted code evaluates in the player and reproduces the snapped take exactly (headless test). It is in the code standard's form and never touches `setcpm`.
8. The sandbox isolation e2e passes, and there is no evaluator in the app bundle. Keys makes no API or AI calls. Nothing is logged, and only the UI preferences are stored. Everything is keyboard-accessible in both themes. Create's startup budget holds, because the Keys sound path loads on first open.

## Decisions already made

- **Operator, 2026-11-23:** Keys lives in a **bottom drawer in Create** (not a panel tab, not a separate page).
- **Operator, 2026-11-23:** capture is **live recording** against a metronome, snapped to a grid (not step entry).
- **Operator, 2026-11-23:** chords come from **chord mode based on the scale**, plus several keys held by hand.
- **Product:** takes are inserted as exact note names with chord stacks, one bar per cycle under `setcpm(<bpm>/4)`, and Insert never changes tempo.

## Assumptions

All are marked inline in the durable doc. The main ones:

- The drawer is closed by default and its open state is remembered.
- Defaults: C major, `piano`, 2 bars, 1/16 grid, metronome on, 120 BPM or the file's tempo.
- 4/4 only, with a one-bar count-in.
- One part per take, with overlapping notes cut at the next onset.
- Keys can sound over the playing track, but recording stops it.
- Play take plays once.
- Settings are remembered as UI preferences.
- The computer keys use the DAW-style `A`–`L` / `W`–`P` map with `Z`/`X` for octave.

## For engineering to decide

These are not product decisions:

- how live notes reach the opaque-origin player with low latency: a new typed message, a dedicated Keys player frame, or something else, keeping Zod-validated messages, a catalog-validated sound name and numbers only;
- where the metronome sounds and what timing source capture uses;
- the latency budget and how it is measured;
- how pitched sounds are identified in the catalog;
- the exact mini-notation for takes;
- drawer sizes and the final key map;
- how the work is split into PRs.

Recommendation: start with a **latency spike** through the sandbox before building the UI.

## Open questions

1. Later: record in time with the playing track, with loop and overdub?
2. Should chord-mode takes be written as `chord("…").voicing()` (the code standard's harmony form) or as scale degrees, instead of exact note stacks?
3. Later: MIDI keyboard input (Web MIDI permission)?
4. Should the agent be able to read Keys' current key and scale?
5. Should Insert offer to place the take as a named value (`const melody = …`) in the file's instrument groups?

## Risks

1. **Latency through the sandbox** may be too high for live playing. Spike it first.
2. **Timing skew** from main-thread jank (editor, chat streaming) could misplace notes in a take.
3. **Music-theory correctness:** chords or scale spellings that differ from Strudel's `scale()`.
4. **Keyboard capture:** mis-scoped handlers could play notes while the user types, or swallow editor shortcuts.
5. **Vertical space:** editor, drawer, visual area and panel compete for height on laptops.
