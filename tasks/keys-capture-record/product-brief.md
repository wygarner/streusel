---
title: "Keys: always capture the last 30 seconds; Record makes a trimmable clip"
type: enhancement
issue: 119
status: ready-for-engineering-planning
---

# Product brief: always-on capture and trimmable clips in Keys

**Source request (operator, 2026-11-24), summarized:** enhance how Record works on Keys. Keys should always record and keep the previous 30 seconds. Pressing **Record** prepares a recording to be saved or inserted. Before inserting, the user can cut the clip further by scrubbing, pausing, playing, and sliding the clip's boundaries on the recording's code.

**Durable product doc:** [Keys virtual keyboard](../../docs/product-docs/features/virtual-keyboard/README.md), especially [Recording](../../docs/product-docs/features/virtual-keyboard/README.md#recording) (always-on capture, pressing Record, the clip editor), Inserting a take, acceptance criteria 3 and 10–16, Non-goals, and Privacy and security.

**Issue:** [#119](https://github.com/wygarner/streusel/issues/119)

**Relevant system docs:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code, privacy), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (the Keys `key-on`, `metronome` and `take` messages, and the Panel sound player), [stack.md](../../docs/system-docs/engineering/stack.md), and [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) (`streusel.keysSettings`). Related product docs: [Create workspace](../../docs/product-docs/features/create-workspace/README.md) (insert rules, Save as pattern), [Playback highlighting](../../docs/product-docs/features/playback-highlighting/README.md) and [Code standard](../../docs/product-docs/features/code-standard/README.md).

## Classification

`enhancement`. Keys and its recording already exist (#100, #106). This changes how recording behaves for the existing user and adds no new product area.

## Problem and intended outcome

Today Record requires the user to decide in advance: choose bars, press Record, wait through a count-in, then play a fixed length against a metronome. Good ideas usually happen while noodling, before anyone presses Record. When a take misses the start or runs long, the only fix is to re-record.

After this enhancement, the user simply plays. Keys quietly keeps the last 30 seconds. When they hear something worth keeping, they press **Record**. Keys turns what they just played into a clip, and the user trims it to the right phrase by playing, pausing, scrubbing and dragging start and end handles on the clip's code. They then insert it at the cursor, or save it as a pattern.

## Scope

- **Always-on capture:** an in-memory rolling buffer of the last 30 seconds of Keys note events (pitch, press and release time), running while the drawer is open, including over the playing track, with a visible capture indicator. **Pause capture** and **Clear** controls sit beside the indicator.
- **Record:** snapshots the buffer into a single clip without stopping the file. The start boundary defaults to the **track's bar line** when the first note was played while the file was playing, and to the first note's start otherwise. The end boundary is the last note's release. It replaces the count-in, the Bars setting and the fixed-length recording.
- **Clip editor:**
  - the clip's summary and its read-only code, with draggable and keyboard-operable start and end handles placed on the code, moving one grid step at a time;
  - a **note timeline** of the whole snapshot (pitch × time, with bar and beat lines) that has its own handles. They are the same two boundaries as the code's, and the timeline also shows a playhead. It is for viewing, trimming and seeking only, with no note editing;
  - Play / Pause / Stop / **Loop** (on by default; loops the whole-bar clip length), plus a scrub position shown as token highlighting and the timeline playhead;
  - Tempo and Grid, which re-snap the clip live.
- **Insert:** unchanged rules (cursor or selection, one undo step, never plays, no `setcpm` change, tempo-mismatch note).
- **Save as pattern:** the trimmed clip's code goes through the existing Patterns flow.
- **Discard / Escape:** closes the clip. A confirmation appears before an unsaved, un-inserted clip is replaced or lost by closing the drawer.

## Non-goals

- Looping or overdubbing in time with the playing track, any alignment to the track beyond the default start bar line, layers, or several clips at once.
- A capture length other than 30 seconds, a setting for it, remembering a paused state, or keeping the buffer or clips across reloads or in browser storage.
- Editing individual notes in a clip (the timeline is not an editable piano roll), splitting a clip, several regions per clip, or audible scrubbing while dragging.
- Audio or microphone capture, MIDI hardware, or a waveform view.
- Changing how inserted code is written (note names, chord stacks, one bar is one cycle) or the Patterns feature itself.

## User-visible requirements and acceptance criteria

These are the durable doc's criteria, listed in full there:

- **Criterion 3:** closing the drawer or leaving Create clears the buffer, and asks first about an open clip that hasn't been inserted or saved.
- **Criterion 10:** the 30-second rolling buffer covers every input path and works over the playing track. The indicator is always visible. Nothing from the buffer reaches storage, the network or logs, and a test covers this.
- **Criterion 11:** Record snapshots the buffer and opens the clip trimmed to its first and last notes, without stopping the file. "Nothing played in the last 30 seconds" appears for an empty buffer. Later playing doesn't change the open clip, and pressing Record again replaces it after a confirmation.
- **Criterion 12:** handles on the code move one grid step at a time by pointer and keyboard. Excluded tokens are dimmed, handles can't cross, and the summary updates live.
- **Criterion 13:** Play, Pause and scrub work through the sandboxed player. The playing token is highlighted, and playback stops at the end boundary. Play stops Create playback first.
- **Criterion 14:** snapping is measured from the start boundary. Notes are cut at the end boundary, and the length rounds up to whole bars. Tempo and grid changes re-snap from raw timings. Unit tests cover every grid choice.
- **Criterion 15:** timing comes from key-press times, not audio output.
- **Criterion 16:** Save as pattern saves exactly the trimmed code through the existing flow and leaves the clip open. Discard and Escape leave the buffer intact.
- **Criteria 10–13 also cover:** Pause and Clear, the default start on the track's bar line, the shared timeline and code handles, and Loop.
- **Criteria 17–23:** Insert, sandbox, privacy, accessibility and startup budget still hold, as renumbered in the durable doc.

## Decisions already made

- **Operator (2026-11-24):** Keys always captures the previous 30 seconds. Record prepares the capture as a clip to save or insert. Before inserting, the user trims by scrubbing, pausing, playing and sliding boundaries **on the clip's code**. This replaces count-in recording.
- **Product (carried over):** inserted clips use exact note names and chord stacks, one part, one bar per cycle under `setcpm(<bpm>/4)`. Insert follows Create's shared insert rules.
- **Product:** "saved" means Create's existing **Save as pattern**. There is no new storage.
- **Operator (2026-11-24, answers to the open questions):** (1) add a note timeline alongside the code; (2) clip playback loops; (3) a clip played over the running track defaults its start to the track's bar line; (4) capture can be paused and cleared.

## Assumptions (marked inline in the durable doc)

1. The buffer is **memory only** and cleared when the drawer closes, the user leaves Create or the page reloads. It is never written to browser storage. "Store the previous 30 seconds" is read as keeping them in the open app.
2. Pause isn't remembered: capture is on every time the drawer opens. Clear has no confirmation and doesn't touch an open clip. Paused buffer contents still age out after 30 seconds.
3. The metronome now defaults to **off** and clicks continuously at the tempo when on. There is no count-in.
4. With the track playing, the track's cycle start is its bar line, and the tempo defaults to the file's playing tempo. Changing the clip's tempo drops the track alignment. The **start boundary is the downbeat**. A note within half a grid step before it counts as on it. Clips round **up** to whole bars, padded with rests.
5. Without the track playing, the initial clip is trimmed to the first note's start and the last note's release.
6. Loop is a toggle, on by default, and the loop length is the clip's rounded whole-bar length. Boundary edits apply by the next pass. Clip playback stops Create playback.
7. A clip keeps the sound it was captured with. The **Bars** setting is retired from Keys' UI and remembered settings.

## Open questions

None open. The operator answered all four on 2026-11-24 (see Decisions). Some smaller defaults are recorded as assumptions above.

## Risks

1. **Player protocol limits:** today's `metronome` message is bounded to 36 beats, and `take` plays a fixed number of bars from the beginning. A continuous metronome, playing from a scrub position, and stopping at a boundary may need protocol changes that keep the numbers-only, Zod-validated rules. This is engineering's decision.
2. **Token highlighting for clip playback:** Keys plays through the preview-only Panel sound player with structured messages, not code. Mapping playback position to tokens in the clip code is new work. It must not route clip code through an evaluating frame unless engineering decides that is safe.
3. **Handles on code text** can be fiddly, and re-snapping moves tokens under them. Usability needs a real-browser check.
4. **Track alignment needs the playing file's cycle position.** That comes from Create's user-code player, which Keys doesn't use today. It must cross as numbers only, and getting it is engineering's decision.
5. **Long held notes and buffer edges:** a note pressed before the 30-second window but still held, or a buffer full of continuous playing, needs well-defined clipping and test coverage.

## For engineering to decide (not product)

- the buffer's data structure and timing source (it must stay memory-only);
- player protocol changes for a continuous metronome, scrub-position playback and stopping at a boundary;
- how token highlighting and the timeline playhead are driven for clip playback, including looping;
- how the playing track's bar position is obtained for start alignment;
- the timeline's rendering;
- the handle component and how it maps to code tokens;
- updating `streusel.keysSettings` (removing `bars`) in configuration-and-secrets.md;
- removing or migrating the existing count-in code and tests;
- the PR split.
