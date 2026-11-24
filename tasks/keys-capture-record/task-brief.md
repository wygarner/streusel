---
title: "Keys: always-on 30-second capture and trimmable clips"
type: enhancement
issue: 119
status: approved
---

# Task brief: always-on capture and trimmable clips in Keys

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable product doc:** [Keys virtual keyboard](../../docs/product-docs/features/virtual-keyboard/README.md). The sections that matter most are: Recording (always-on capture, pressing Record, the clip editor), Playing alongside the track, Inserting a take, acceptance criteria 3 and 10–23, and Privacy and security.
- **Issue:** [#119](https://github.com/wygarner/streusel/issues/119) (`enhancement`, open)
- **System contracts:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code, privacy), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (typed protocol, Keys section, take playback, metronome), [stack.md](../../docs/system-docs/engineering/stack.md), [job-queue.md](../../docs/system-docs/engineering/job-queue.md) (not touched), and [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) (`streusel.keysSettings`)
- **Related product contracts:** [Create workspace](../../docs/product-docs/features/create-workspace/README.md) (insert rules, Save as pattern), [Playback highlighting](../../docs/product-docs/features/playback-highlighting/README.md), [Code standard](../../docs/product-docs/features/code-standard/README.md)

## Approval gate

**Human approval:** approved by the operator on 2026-11-24 after merging planning PR #121, with the explicit instruction to implement.

## Outcome and scope

The fixed-length recorder (count-in, Bars, `useRecorder`) is replaced with:

- a memory-only rolling 30-second capture buffer that supports Pause and Clear;
- a Record action that snapshots the buffer into a single clip, with its start defaulting to the track's bar line when the file was playing; and
- a clip editor with:
  - handles on the clip's code and on a note timeline, both moving the same two boundaries;
  - Play / Pause / Stop / Loop with a scrub position;
  - live re-snapping when Tempo or Grid changes;
  - Insert, Save as pattern and Discard.

This is web-only, plus the shared music logic in `packages/pattern-gen`. No API, server, worker, queue, database, AI, catalog, CSP or host change.

## Engineering decisions

### E1. The clip model is pure and lives in `pattern-gen`

`packages/pattern-gen/src/keys/` gains a pure clip module (suggested name: `clip.ts`). It builds on `quantizeTake`, and everything in it is a function of key events and boundaries, which keeps it unit-testable without a browser:

- **Boundaries are times.** A clip stores `startAt` and `endAt` as epoch ms. `startAt` is the grid origin (the downbeat). `endAt` is snapped to a whole number of steps from `startAt`. Moving a handle shifts it by ±1 step. On a tempo or grid change, both handles keep their time and the end re-snaps to the nearest step of the new grid (product rule).
- **`quantizeClip(events, { bpm, grid, startAt, endAt })` returns a `Take`:**
  - `bars = ceil(lengthSteps / stepsPerBar)`, in the range 1 to `MAX_CLIP_BARS`;
  - existing snapping rules apply, including the half-step tolerance before `startAt`;
  - **onsets at or after the end-boundary step are dropped**, and notes are cut at `endAt` (new);
  - the padding after `endAt` up to the bar line is rests.

  `quantizeTake` keeps its current signature and behaviour, so a follow-up refactor isn't forced.
- **`clipView(events, { bpm, grid, startAt, endAt, from, to })`** returns `{ code, spans }`:
  - `code` is the snapshot written in the inserted form (`takeCode`). The grid is anchored at `startAt` and extended backwards and forwards by whole bars to cover the snapshot window `[from, to]`, so the view's bar lines match the inserted clip's bar lines.
  - `spans` lists each note, chord or rest token as `{ start, end, step, len, inside }`, giving character offsets into `code`. The UI uses spans for dimming, handle placement and click-to-seek, and to highlight the token at the playhead.
  - Tokens inside the boundaries must match the inserted clip's tokens for the same steps (property-tested). The inserted code may differ from the view only in its header comment, trailing padding rests, and the `.slow(n)` fallback when a note crosses a bar line.
- **`MAX_CLIP_BARS = 32`.** A 30-second window at 240 BPM is 30 bars, plus one for alignment and one for rounding. `MAX_TAKE_STEPS` becomes `32 × 24 = 768`.
- **The `takeCode` output form doesn't change** (note names, chord stacks, `@n`, `~`, `<…>` per bar, `.slow(n)` fallback, sound-name check, comment format).

### E2. The capture buffer is a parent-side, in-memory ring

The buffer is a plain module (suggested: `apps/web/src/features/keys/captureBuffer.ts`) owned by a hook (suggested: `useCapture.ts`) that replaces `useRecorder`.

- **What it stores:** `KeyEvent { midi, on, off }`, epoch-ms times from the same clock `useKeys` already stamps on its `NoteEvent`s. Each event also stores a reference to the latest **track clock** (E5) when the file was playing at `on`. That reference is just the numbers from the most recent `clock` message, or null.
- **Pruning:** on each append and on Record, events whose `off` (or `on`, if still held) is older than `now − 30 000` are dropped. A note pressed more than 30 s ago and still held is dropped too: the window is measured from press time, and the product rule leaves out notes that start before the start boundary. There is also a hard cap of **2 048 events** (oldest dropped first) to bound memory.
- **Pause:** new presses are not appended. Releases of notes that are already open are still recorded, so a captured note gets a real end. Pruning continues, so paused contents still age out.
- **Clear:** empties the buffer and any open notes. It doesn't touch an open clip.
- **Lifetime:** the buffer is created on drawer open and cleared on close, on leaving Create, on phone-sheet dismissal and on unmount. Pause state is not persisted. The buffer is never passed to `writeStored`, `fetch`, `console` or any logger. A unit test spies on all of these.
- **Snapshot:** Record copies the pruned events and still-held notes, giving held notes `off = snapshot time`. The clip never sees later events.

### E3. Player protocol changes are additive within `v: 1`

The parent and both player frames ship in the same web build, so this is an atomic in-artifact contract change. Old field shapes stay accepted where a current caller uses them.

| Message | Change |
|---|---|
| `take` (parent → player) | `bars`: `z.literal(TAKE_BARS)` becomes an int from 1 to `MAX_CLIP_BARS`. New optional `from` (int step, `0 ≤ from < steps.length`, default 0) and optional `loop` (boolean, default false). The shape refines are unchanged. The step array max becomes `MAX_TAKE_STEPS = 768`. |
| `metronome` (parent → player) | `beats` becomes optional. When it is absent, the player runs a **continuous** metronome from `startAt` at `bpm`, scheduled with a short look-ahead timer (suggested: 100 ms tick, 200 ms horizon), until `stop`, a new `metronome`, or the new `metronome-off`. |
| `metronome-off` (new, parent → player) | `{ v, type: 'metronome-off' }`: stops clicks only. Held notes and take playback continue, unlike `stop`. |
| `playing` (player → parent) | New optional `at`: the epoch ms when the first scheduled step is heard (context time converted with the existing `epochToContextTime` inverse, plus `outputLatency` where the browser reports it). It is set only for takes. The parent uses it for the playhead (E4). |
| `clock` (new, player → parent) | `{ v, type: 'clock', id, at, cycle, cps }`. It is sent **only by Create's user-code player**, while an evaluation is playing (E5). All are finite numbers within bounds: `at` is a positive epoch ms; `cycle` is from 0 to 1e7; `cps` is greater than 0 and at most 10. |

`readFromParent` and `readFromPlayer` validation, the opaque-origin check, `targetOrigin '*'`, and "numbers and catalog names only" all stay the same. No code, text, track content or app state crosses in any new field.

### E4. Clip playback is the existing take path, looped and offset

- The player's `take()` writes `setcpm(bpm/4)` and the `takeCode(...)` output as today, then appends `.early(from / stepsPerBar)` when `from > 0`. That works because one bar is one cycle and the pattern repeats every `bars` cycles, so looping from the scrub position needs no new evaluator path.
- `loop: false` stops after `(steps.length − from)` steps plus 500 ms, as today. `loop: true` sets no stop timer and plays until `stop`, a newer `take`, or the drawer closes (which already sends `stop`).
- **Playhead:** the parent works out the step at time `t` as `from + (t − at) / stepMs`, taken modulo `steps.length` when looping, using the `at` from `playing`. It uses this to highlight the token (`spans`) and to move the timeline playhead. Clip highlighting doesn't reuse the evaluation `highlight` message: the panel player never sends highlights for takes, and that stays true.
- **Boundary edits while playing:** the parent sends a new `take` with `from` set to the current playhead step, mapped into the new boundaries. This applies the edit immediately. That's allowed by the product rule ("by the next pass at the latest"), and the sound is already loaded, so the gap is only one evaluation. If review finds the restart audibly worse than waiting, deferring the resend to the next wrap is an acceptable alternative.
- One sound at a time: clip playback still calls `stopCreate()` first in the parent, and the player's `playFixed` still ends held Keys notes.

### E5. Track bar alignment uses a numbers-only clock from Create's player

- **Sending:** Create's user-code player posts `clock` (E3) when an evaluation starts playing, after every `evaluate` that keeps playing (since `setcpm` may change), and every 2 s while playing (to correct drift). `at` is the **audible** epoch of `cycle`: scheduler time is converted to epoch and `outputLatency` is added where the browser reports it. That's because users play to what they hear. The preview-only panel player never sends `clock`.
- **Storing:** `usePlayer` (Create's instance) keeps the latest clock, and clears it on `stopped`/`error`. `CreatePage` passes a stable `trackClock()` getter to `KeysDrawer`. The buffer stamps each press with that getter's value (E2).
- **Using it on Record:**
  - If the first captured note has a clock reference, `bpm = cps × 240`. If that's between 40 and 240, the clip's tempo defaults to it, and `startAt` is set to the bar line at or before the first note: `at + (floor(cycleAt(on)) − cycle) / cps × 1000`.
  - Otherwise the tempo is the file's stated `setcpm` tempo or 120 (existing `defaultBpm`), and `startAt` is the first note's press.
  - Changing the tempo in the editor drops the alignment and re-snaps from the current `startAt` (product assumption).
- **Trust:** `clock` is untrusted input from the user-code frame, like `highlight`. It can only move a default boundary within the user's own snapshot. Bad values fail the schema, or the range check falls back to the no-alignment path.

### E6. UI composition

- `KeysDrawer.tsx`:
  - swaps `useRecorder` for `useCapture`;
  - keeps the close-confirm path, now keyed on an open clip that has been neither inserted nor saved;
  - gains a `savePattern(code)` prop, which `CreatePage` wires to the existing `tracks.savePattern`. There is no new API client.
- `RecordPanel.tsx` becomes the capture strip plus the clip editor. It may be split into `CaptureStrip.tsx`, `ClipEditor.tsx`, `ClipCode.tsx` and `ClipTimeline.tsx`, following local conventions.
  - **Capture strip:** the indicator ("● Last 30 s", plus a buffer-fill readout), a Pause capture toggle (with `aria-pressed` and a text change, not colour alone), Clear, Tempo, Grid, Metronome, and Record. The Bars select and the count-in UI are removed.
  - **Clip code:** read-only and rendered from `spans` as plain text spans (never `innerHTML`). Tokens outside the boundaries are dimmed. Two focusable handle elements carry `role="slider"`, `aria-valuetext` such as "Start: bar 2, beat 1, step 1", and arrow keys for ±1 step. Pointer dragging snaps to the nearest token boundary. Clicking a token seeks.
  - **Clip timeline:** SVG drawn from raw press and release times (pitch rows across the snapshot's MIDI range, time across), with bar and beat lines from `startAt` at the editor's tempo. The outside region is dimmed and there's a playhead. Its two handles share state with the code handles. Clicking inside the boundaries seeks. It is view-only. Each block has an accessible name (note name, bar and beat) and is reachable without relying on colour.
  - **Transport:** Play/Pause, Stop, Loop (on by default), and a scrub slider spanning the start to end boundary. Scrubbing while paused makes no sound.
  - **Actions:**
    - Insert keeps the existing rules and tempo-mismatch note.
    - Save as pattern calls `savePattern(code)` and doesn't close the clip.
    - Discard or Escape closes the clip and leaves the buffer intact.
    - Pressing Record while a clip is open confirms before replacing it, unless the clip was inserted or saved.
- `useKeysPrefs.ts` removes `bars` from the `streusel.keysSettings` schema; an old stored `bars` is ignored by field-by-field parsing. The `metronome` default becomes `false`. A stored `true` is respected.

## Ordered implementation subtasks

### 1. Shared contracts: music logic and player protocol (PR A)

| Module | Planned change |
|---|---|
| `packages/pattern-gen/src/keys/quantize.ts` | Add `MAX_CLIP_BARS` and widen `MAX_TAKE_STEPS` (or export the constants the protocol derives it from). `quantizeTake` behaviour stays the same. |
| new `packages/pattern-gen/src/keys/clip.ts` | `quantizeClip`, `clipView` (token `spans`), boundary helpers (step snapping, ±1 step, re-snap on tempo or grid change, bar-line-at-or-before from a clock). |
| `packages/pattern-gen/src/keys/take-code.ts` | Expose token spans, either through an internal variant that records offsets or inside `clipView`, without changing the emitted text. |
| `packages/pattern-gen/src/keys/index.ts`, `src/index.ts` | Exports. |
| `packages/pattern-gen/src/keys/keys.test.ts` (or new `clip.test.ts`) | Covers every grid including triplets: tolerance before start, cut at end, onsets after end dropped, rounding up to whole bars, re-snap, span ↔ inserted-token equality, a 30-bar clip at 240 BPM, and an empty clip returning null code. |
| `apps/web/src/protocol/player.ts`, `player.test.ts` | E3: positive and negative cases for every new or changed field, including `bars` 0, 33 and non-int; `from` out of range; `clock` with NaN, negative or out-of-range values; and `metronome` with and without `beats`. |

### 2. API/backend

No change. `tracks.savePattern` already uses the existing Patterns API with its name and validation rules. No REST contract, shared server schema or saved-pattern shape changes.

### 3. Worker and other services

No change. No Python, conversion, queue, lease, retry, upload or deletion path is touched. The no-audio-retention promise is unaffected: Keys captures note events, not audio, and never uses the microphone.

### 4. Player and web client

**PR A (continued), player side:**

| Module | Planned change |
|---|---|
| `apps/web/src/player/main.ts` | `take()` adds `from` (`.early`), `loop` (no stop timer) and `playing.at`. Handles `metronome` without `beats` and `metronome-off`. Create's evaluation playback posts `clock` (E5). |
| `apps/web/src/player/keys.ts`, `keys.test.ts` | `Metronome` gains a continuous look-ahead mode and `off()`. The existing bounded mode stays for tests and older callers until PR B removes them. |
| `apps/web/src/features/player/usePlayer.ts` | `playTake({ …, from, loop })`, `startMetronome(startAt, bpm, beats?)`, `stopMetronome()`, and `lastClock()` / a clock subscription for Create's instance. Records `playing.at`. |
| `apps/web/e2e/keys.spec.ts` | Real-sandbox tests: a looping take keeps playing past one pass and stops on `stop`; `from` starts mid-clip; a continuous metronome clicks across more than 36 beats and stops on `metronome-off`; a 32-bar take is accepted. |
| `apps/web/e2e/sandbox.spec.ts` | The panel player never emits `clock`. Create's player emits `clock` with numbers only while playing. |

PR A leaves the current recorder UI working. The widened `bars` still accepts 1/2/4/8.

**PR B: capture and clip editor (code view, transport, loop, save):**

| Module | Planned change |
|---|---|
| new `apps/web/src/features/keys/captureBuffer.ts`, `useCapture.ts` | E2. Replace `useRecorder.ts`; delete it once nothing uses it. |
| `apps/web/src/features/keys/RecordPanel.tsx` and new `CaptureStrip.tsx`, `ClipEditor.tsx`, `ClipCode.tsx` | E6, except the timeline. |
| `apps/web/src/features/keys/KeysDrawer.tsx` | Wiring, close-confirm, `savePattern`, clip playback through `playTake` with `loop` and `from`, and the playhead clock. |
| `apps/web/src/features/keys/useKeysPrefs.ts` | Remove `bars`; metronome defaults to off. |
| `apps/web/src/pages/CreatePage.tsx` | Pass `savePattern`. `onRecordingChange` / `onPendingTake` are renamed or repurposed for the clip, and their consumers updated. |
| `apps/web/src/features/keys/recorder.test.tsx` → `capture.test.tsx`, `keys.test.tsx` | Fake-clock tests: the 30-s window, the 2 048 cap, Pause (releases still close notes; contents age out), Clear (open clip untouched), the snapshot not changing after Record, the empty message, the replace and close confirmations, handles by keyboard and pointer (can't cross; minimum one step), dimming, summary updates, tempo/grid re-snap keeping handle times, Save as pattern passing exactly the insert code and keeping the clip open, Discard/Escape keeping the buffer, and no writes from the buffer to storage, network or console (spied). |
| `apps/web/e2e/keys.spec.ts` | The record → trim → loop → insert flow replaces "record a take, insert it at the cursor…". The inserted code evaluates without error, and its events match the trimmed clip. |

**PR C: note timeline and track bar alignment** (the closing PR for the Issue):

| Module | Planned change |
|---|---|
| new `apps/web/src/features/keys/ClipTimeline.tsx` | E6 timeline, sharing handle state with `ClipCode`. |
| `useCapture.ts`, `KeysDrawer.tsx`, `CreatePage.tsx` | Clock stamping and the default start on the track's bar line (E5). Changing the tempo drops the alignment. |
| `keys.test.tsx` / `capture.test.tsx` | Alignment from a fixed clock (including a pickup before the bar line, and out-of-range cps falling back), timeline handle ↔ code handle sync, click-to-seek, accessible names. |
| `apps/web/e2e/keys.spec.ts` | Play the track, play keys, Record: the start lands on the track's bar line within one grid step of the expected time. |

### 5. Documentation

These updates ship in the PR that changes the behaviour:

- `docs/system-docs/engineering/player-sandbox.md`:
  - the `take` (`bars`, `from`, `loop`), `metronome` (continuous), `metronome-off`, `playing.at` and `clock` rows;
  - the Keys section rewritten from count-in to capture and clips;
  - `clock` added to the list of untrusted numbers from the user-code frame.
- `docs/system-docs/security/configuration-and-secrets.md`: the `streusel.keysSettings` row (no `bars`; metronome default off), and a line saying the capture buffer and clips are memory-only and never stored.
- Durable product doc: change the status line from "specified, not yet implemented" to "implemented" in PR C.

## Behaviour and contracts to preserve

- **Sandbox boundary:** the parent never evaluates pattern code. Clip playback, live notes and metronome clicks sound only in the opaque-origin, preview-only panel player. The player writes the clip code itself from validated numbers. Only catalog names and bounded numbers cross. The panel player still never accepts `evaluate`.
- **Untrusted catalog:** the catalog is trusted only from the preview-only player, and each Keys sound pair (including the exact `dirt-samples/jvbass` exception) is still checked by `isKeysSound` and `findCatalogEntry`.
- **Timing:** recorded timing comes from key-press timestamps, never audio output, so audio latency can't move a note (AC 15).
- **Snapping rules and inserted-code form:**
  - same-step onsets stack, lengths are whole steps of at least 1, and a note is cut at the next onset;
  - one part per clip, one bar per cycle, note names spelled for the key;
  - the comment carries no identifying content;
  - Insert never touches `setcpm`, and the tempo-mismatch note stays.
- **Insert rules:** at the cursor or replacing the selection, one undo step, marks the file unsaved, never plays, and focus returns to the editor.
- **Keys live playing:** the latency budget (median ≤ 40 ms, p95 ≤ 70 ms), the 64-voice limit, chord mode, the computer key map limited to the focused keyboard, and the `jvbass` sustain-tail behaviour.
- **Privacy:**
  - Keys calls no Streusel API except `tracks.savePattern` on an explicit Save as pattern, and sends nothing to the AI.
  - The capture buffer and clips are never written to storage, the network or logs.
  - No microphone, no audio capture, no new hosts, no CSP change.
- **Startup:** Create's Play-enabled startup budget holds. The clip editor and timeline load with the Keys drawer, not on first Create paint.

## Logging and alerting

There is no server-side surface, and Streusel has no alert routing for this local client feature. Handling is accessible status text plus the existing safe console warnings.

| Failure | Where handled; user result | Safe fields |
|---|---|---|
| Clip `take` rejected (unknown or ineligible sound) | Player `playFixed` → `error unknown_sound`; the clip editor shows "Couldn’t play this clip" and transport resets | existing `{ group, name }` (bounded public catalog ids) |
| Clip preload or evaluation fails | Player → `error sound_unavailable` / `internal`; same UI | existing `{ group, name }`; never code, notes or exception text |
| Continuous metronome rejected (audio not running, `startAt` out of range) | Player `console.warn('Keys metronome rejected')` (existing); the Metronome toggle shows "Metronome unavailable" | no fields |
| `clock` schema-invalid or out of range | Dropped silently by `readFromPlayer`, or the parent's range check; clip falls back to the first-note start | none (never log the payload) |
| `savePattern` fails (name taken, network, server) | Existing `tracks.savePattern` handling and toasts; the clip stays open | existing Patterns logging only; Keys adds none |
| Buffer cap reached | Oldest events dropped silently, which is expected behaviour | none |

New logs must never include notes, MIDI numbers, timings, clip code, pattern names, track code or anything from the buffer.

## Database and rollout plan

**No migration is needed.** No database, server or API is involved. Parent and players are built from the same web commit, so the `v: 1` protocol change is atomic.

Stored `streusel.keysSettings` from older builds still parse: the unknown `bars` is ignored, and a stored `metronome: true` is kept. An older build reading a newer value, which lacks `bars`, falls back for that one field to its default of 2. That's safe both ways.

Saved patterns created from clips are ordinary pattern code, readable by any build.

## Success criteria

1. Acceptance criteria 3 and 10–23 of the durable doc pass, with the tests listed above.
2. Pure clip logic in `pattern-gen` is fully unit-tested: every grid, the boundary edges, rounding, re-snapping, 30-bar clips, and in-range span tokens matching the inserted tokens.
3. Protocol schemas accept exactly the new bounded fields and reject everything else (unit tests). The panel player never emits `clock` (e2e).
4. A looping clip plays seamlessly past one pass, starts from a scrub position, and stops on Pause/Stop. A continuous metronome runs past 36 beats and stops on its own message (real-sandbox e2e).
5. The capture buffer is memory-only (a spy test covers storage, network and console), honours the 30-s window, the 2 048 cap, Pause and Clear, and clears when the drawer closes.
6. With the track playing, the default clip start lands within one grid step of the track's audible bar line (e2e with fixture sounds).
7. Inserted clip code evaluates without error in the real player, and its events match the trimmed clip (e2e plus the existing headless check).
8. The latency budget, sandbox isolation e2e, Sounds behaviour and startup budget do not regress.

## Targeted test plan

During each PR:

```sh
pnpm --filter @streusel/pattern-gen test
pnpm --filter @streusel/web exec vitest run \
  src/protocol/player.test.ts \
  src/player/keys.test.ts \
  src/features/keys/keys.test.tsx \
  src/features/keys/capture.test.tsx \
  src/features/workspace/workspace.test.tsx

pnpm --filter @streusel/web build
pnpm --filter @streusel/web exec playwright test \
  e2e/keys.spec.ts \
  e2e/sandbox.spec.ts \
  e2e/sounds.spec.ts
```

Before each handoff:

```sh
pnpm --filter @streusel/pattern-gen typecheck
pnpm --filter @streusel/web test
pnpm --filter @streusel/web typecheck
pnpm --filter @streusel/web build
pnpm lint
pnpm typecheck
```

`pnpm schema` is not required, because `@streusel/shared` JSON schemas are untouched; if an implementation PR does touch shared schemas, run it. No `uv` command is needed (no Python). No Compose or migration checks are needed.

**CI:** GitHub Actions is still blocked by billing. Each implementation PR must record the passing local output of the commands above. Missing local evidence blocks review. This plan doesn't relax the merge gate: merging still needs explicit human approval.

## Branch / PR table

There are no nested branches. Each branch starts from the current `develop` and targets `develop`. PR B starts after PR A merges, and PR C after PR B.

| Purpose | Branch | Target | Issue link | Status |
|---|---|---|---|---|
| Product specification | `enhancement/119-keys-capture-record` | `develop` | Refs #119 | Merged in [#120](https://github.com/wygarner/streusel/pull/120) |
| Engineering plan | `docs/119-keys-capture-record-task-brief` | `develop` | Refs #119 | Merged in [#121](https://github.com/wygarner/streusel/pull/121); approved by the operator 2026-11-24 |
| PR A: clip model, protocol and player | `enhancement/119-keys-clip-contracts` | `develop` | Refs #119 | Merged in [#122](https://github.com/wygarner/streusel/pull/122) |
| PR B: capture buffer and clip editor (code, transport, loop, save) | `enhancement/119-keys-capture-editor` | `develop` | Refs #119 | Merged in [#123](https://github.com/wygarner/streusel/pull/123) |
| PR C: note timeline and track bar alignment | `enhancement/119-keys-clip-timeline` | `develop` | the final implementation PR closes the Issue | Awaiting engineering review in [#124](https://github.com/wygarner/streusel/pull/124) |

Only PR C closes the Issue. Engineering reviews each PR against this brief and the product brief.

## Residual risks and review focus

1. **Span/insert drift:** if the view's tokens and the inserted code disagree, users trim one thing and insert another. Review the property test that checks in-range spans against inserted tokens first.
2. **`.early()` offset and looping:** an off-by-one between `from`, `.early` and the `.slow(n)` fallback would desynchronise the playhead. Verify with e2e on both code forms (per-bar `<…>` and `.slow(n)`).
3. **Clock accuracy:** `outputLatency` support varies by browser, so alignment may be off by tens of ms. The product tolerance is one grid step; the e2e checks that bound. Safari and Firefox need a manual check, recorded in player-sandbox.md.
4. **Restart-on-edit gap:** resending `take` on every handle move while looping may stutter. Throttle resends (for example on pointer-up, or at most every 100 ms) and listen in a real browser.
5. **Long clips in the code view:** a 30-bar, 1/16t clip is a long token line. The UI must wrap it and keep handles reachable without horizontal page scroll (phone sheet included).
