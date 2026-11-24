---
title: "Create: Keys drawer, a virtual keyboard to play and record notes and chords as patterns"
type: new-feature
issue: 100
status: complete
---

# Task brief: Keys (virtual keyboard)

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable product doc:** [docs/product-docs/features/virtual-keyboard/README.md](../../docs/product-docs/features/virtual-keyboard/README.md). Acceptance criteria **AC1–AC20** below refer to it.
- **Issue:** [#100](https://github.com/wygarner/streusel/issues/100) (`new-feature`, open)
- **System docs:** [architecture.md](../../docs/system-docs/engineering/architecture.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md), [stack.md](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md). [job-queue.md](../../docs/system-docs/engineering/job-queue.md) is not affected.

## Summary of the approach

Keys is entirely client-side. There is no API, database, queue, worker or AI change.

1. **The music logic is pure TypeScript in `packages/pattern-gen`.** That covers scales, diatonic chords, snapping a recording to the grid, writing a take as Strudel code, and reading the file's tempo. The app, the player and Node tests all import it. Tests check it against real Strudel through the existing headless evaluator, which is test-only and never in the app bundle.
2. **Keys sounds through Create's existing preview-only "Panel sound player"** (the frame `SoundCatalogProvider` owns for the Sounds tab and the agent's `search_sounds`). Using that frame, not Create's user-code player, has three benefits:
   - Keys can sound **over the playing track** (AC9) without touching Create's `repl`, sliders or highlights.
   - Its catalog stays trusted, because the frame still **never receives user pattern code**.
   - Keys adds no iframe, so Create's startup budget is unaffected: the frame mounts on first use, the same lazy mount the Sounds tab uses (AC20).
3. **No code crosses the boundary from the app.** New protocol messages carry only a catalog-validated sound name, MIDI numbers, voice ids, tempo and timing numbers. That includes take playback: the player builds the take's code itself from structured data with the same `pattern-gen` function the app uses for Insert, as previews already do with `previewCode`.
4. **Timing comes from key events, never from audio.** The parent stamps every press and release with `performance.timeOrigin + event.timeStamp`. The recording grid is anchored to an epoch-ms start time the parent chooses. The player schedules the metronome on the same epoch clock via `AudioContext.getOutputTimestamp()`. Audio latency therefore can't move a note in the take (AC12).

## Gate: the latency and note-hold spike (first step of PR 2)

superdough 1.3.0 (`superdough(value, t, hapDuration)`) fixes a note's duration when the note starts and exposes **no note-off**. "A key sounds until release" (AC6) therefore needs one of these:

- **(a)** Call `getSound(s).onTrigger(...)` directly. Keep the returned handle, which already has `stop(time)` for synths, samples and soundfonts, and stop it on release.
- **(b)** Trigger through `superdough` with a per-voice gain node that is ramped down on release.

The spike must show, in Chromium (headless e2e) and by hand in Safari and Firefox:

- a held key sounds until release for synths, `piano`, one GM font and one VCSL instrument;
- **press-to-trigger latency** stays within budget. That is from the parent's event `timeStamp` to the note's scheduled start, plus the context's reported `baseLatency + outputLatency`. **Proposed budget: median ≤ 40 ms, p95 ≤ 70 ms** on the reference machine. The measured numbers are recorded in `player-sandbox.md`.

**If neither (a) nor (b) works,** or the budget can't be met, implementation stops. The finding goes back to `/product`, because fixed-length notes would change AC6. Engineering must not quietly ship fixed-length notes.

## Subtasks (narrow → wide), one PR each into `develop`

### PR 1: `pattern-gen` keys core (pure logic)

New module `packages/pattern-gen/src/keys/`, exported from the package's main entry (never from `./headless`):

| File | Contents |
|---|---|
| `scales.ts` | `SCALES`: the 13 scales in the product doc, with interval sets and the Strudel `scale()` name for each (e.g. `harmonic:minor`, `major:pentatonic`). Also `ROOTS` with sharp and flat spellings, `scaleNotes(root, scale)`, and `inScale(midi, root, scale)` |
| `chords.ts` | `diatonicChord(root, scale, degreeMidi, 'triad' \| 'seventh')` returns the MIDI notes voiced up from the key, the chord symbol and the Roman numeral, or `null` outside the scale or for chromatic. Symbols reuse the `SUPPORTED_CHORD` spelling in `structure/chords.ts` where they overlap |
| `quantize.ts` | `quantizeTake(events, { bpm, bars, grid, startAt })`, where `events` are `{ midi, on, off }` in epoch ms. It returns steps per bar holding notes or chord stacks with lengths in steps, and rests. Rules: an onset snaps to the nearest step; onsets on the same step stack; a length is rounded to whole steps, at least 1, and cut at the next onset; a note within half a step **before** the downbeat counts as step 0, and anything earlier is dropped; Stop pads with rests. Triplet grids are 12 and 24 steps per bar |
| `take-code.ts` | `takeCode(take, { sound, scaleLabel, bpm, grid })` produces the code-standard snippet: a comment line and `note("<bar1 bar2 …>").s("<sound>")`, one bar per cycle, with `~` rests, `@n` lengths and `[a,b,c]` stacks. The sound name is checked against `SoundName`'s regex and JSON-quoted. The comment holds only bars, BPM, grid, sound and scale. A take with no notes returns `null` |
| `tempo.ts` | `statedBpm(code)`: the BPM from a top-level `setcpm(<n>/4)` read **as text** (a regex on the literal form only, never evaluated), or `null` |

Tests (`packages/pattern-gen/src/keys/*.test.ts`):

- Scale notes for every scale and root. A **headless cross-check** evaluates `n("0 1 2 3 4 5 6 …").scale("<Root>:<name>")` for every scale and checks the same pitch classes (AC5).
- Diatonic triads and sevenths for every degree of major, natural minor, harmonic minor and dorian, with symbols and numerals (AC7).
- Quantize: each grid including triplets, same-step stacking, held notes, cut at next onset, pre-downbeat tolerance, an empty take, and Stop padding (AC11). It also checks that adding a constant delay smaller than half a step to the *audio* path changes nothing, because only event times are input (AC12, unit side).
- Take code: a headless evaluation of `takeCode(...)` output yields events whose notes, stacks, onsets and lengths per cycle equal the take, for single notes, chords and 1-, 2-, 4- and 8-bar takes (AC15). Snapshot of the comment form (AC16).
- `statedBpm`: the standard form, absent, non-literal and commented-out forms.

### PR 2: player protocol and Keys audio (spike first)

Files: `apps/web/src/protocol/player.ts`, `apps/web/src/player/main.ts`, new `apps/web/src/player/keys.ts`, `apps/web/src/features/player/usePlayer.ts`, and tests in `protocol/player.test.ts`, `player/keys.test.ts` and `e2e/keys.spec.ts`.

**Protocol additions (`v: 1`).** All are Zod-validated, and unknown fields are stripped by `sendToPlayer`.

| Direction | Message | Bounds |
|---|---|---|
| parent → player | `{ type: 'key-on', voice, group, name, midi }` | `voice` int 0–63; `group` is a pitched `GroupId`; `name` is `SoundName`; `midi` int 21–108 |
| parent → player | `{ type: 'key-off', voice }` | releases that voice |
| parent → player | `{ type: 'keys-load', id, group, name }` | preloads a sound (reuses `preload`); answers `playing`/`error` with `sound_unavailable` or `unknown_sound` under `id` (prefix `k`) |
| parent → player | `{ type: 'metronome', id, startAt, bpm, beats }` | `startAt` is finite epoch ms within 0–5 s of now; `bpm` 40–240; `beats` int 1–36 (count-in plus 8 bars) |
| parent → player | `{ type: 'take', id, group, name, bpm, grid, bars, steps }` | structured take: at most 8 bars × 24 steps, each step at most 8 notes of `{ midi, len }`. The player calls `takeCode()` and evaluates **its own** output once, then stops, like a preview |
| parent → player | `stop` (existing) | also releases every held voice and cancels the metronome |

The player accepts `key-on`, `keys-load` and `take` only for a name present in its own catalog under a pitched group, using `findCatalogEntry` and `previewTemplate === 'pitched'`. Any other name is rejected with `unknown_sound`, as previews are. At most 64 voices: a 65th `key-on` steals the oldest. Create's own player never receives these messages, because only the sound-catalog player's hook sends them, and nothing changes in how it handles `evaluate`.

**Parent hook.** Add `keyOn`, `keyOff`, `loadKeysSound`, `startMetronome` and `playTake` to `usePlayer`. Each goes only through `sendToPlayer`. Do not change the existing reply handling for `p…`/`e…` ids. Add a `k…` id family for `keys-load`/`take` replies, with the same stale-reply rule as previews.

**Unchanged:** the iframe `sandbox`/`allow` attributes, the player CSP, the no-same-origin-request rule, and the lint ban on `@strudel/*`/`superdough` outside `src/player/`.

Tests:

- Protocol schema rejects out-of-range values, unknown groups and drum groups.
- In `player/keys.test.ts`: voice stealing, release on `stop`, rejection of non-catalog names.
- In `e2e/keys.spec.ts`: held-note duration, the latency measurement against the budget, a metronome click count for a given `beats`, and a take that plays and then reports `stopped`.
- `e2e/sandbox.spec.ts` still passes.

### PR 3: Keys drawer, playing (no recording yet)

Files: new `apps/web/src/features/keys/`:

| File | Contents |
|---|---|
| `KeysDrawer.tsx` | the drawer layout: sound, key and scale, chord mode, octave, keyboard |
| `Keyboard.tsx` | keys with note and chord labels, in-scale and root marks that don't rely on colour alone (pattern or outline plus text), pointer and touch with multi-touch and glissando, focus state, `aria` labels |
| `SoundPicker.tsx` | pitched catalog entries from `waitForCatalog()` through `filterCatalog`, searchable |
| `ScalePicker.tsx` | root and scale selects, plus the scale's notes as text |
| `keymap.ts` | the DAW-style map, focus-scoped: one `keydown`/`keyup` handler on the keyboard element only, never `window`, with key auto-repeat ignored |
| `useKeys.ts` | voice allocation, chord expansion, `keyOn`/`keyOff` |
| `useKeysPrefs.ts` | stored preferences |

Changed files:

- `pages/CreatePage.tsx`: the toolbar toggle (`aria-expanded`, `aria-controls`).
- `features/editor/PatternPanel.tsx`: the drawer sits between the editor and the `PlayerFrame` visual area, in a vertical `ResizableGroup` with a keyboard-resizable handle (`components/ui/resizable`).
- `features/workspace/PanelSheet.tsx`, or a sibling sheet, for the phone-width bottom sheet.
- `lib/storage.ts`: new keys.

**Storage keys,** added to `STORAGE_KEYS` and validated or clamped on read like `readPanelSize`:

- `streusel.keysOpen`: `'1'`/`'0'`.
- `streusel.keysHeight`: px, clamped.
- `streusel.keysSettings`: JSON parsed with a Zod schema. It holds sound `{group, name}`, root, scale, chord mode, triads/7ths, octave, BPM, bars, grid and metronome. Invalid JSON falls back to the defaults.

**One sound at a time:**

- Opening the drawer calls `markNeeded()`.
- A Sounds-tab preview stops Keys, because they share the frame and use `stop`.
- Keys does **not** stop Create's track (AC9).
- Closing the drawer, hiding Create or `active=false` sends `stop` to the sound-catalog player (AC3).

Tests (Vitest + Testing Library):

- the toggle, and stored preferences round-trip and clamp (AC1);
- the sound list is pitched-only, and a load failure keeps the previous sound (AC4);
- scale marks and the scale written as text (AC5);
- keyboard focus scoping: typing in the editor or chat sends no `key-on` (AC6);
- chord-mode labels, and out-of-scale keys disabled with a reason (AC7);
- `axe`-style accessible names (AC19);
- the phone-width sheet.

e2e: the drawer doesn't scroll the page, and pressing a key with the track playing leaves Create's player playing (AC2, AC9).

### PR 4: recording, take review and Insert (closes #100)

Files: `features/keys/RecordControls.tsx`, `TakeReview.tsx` and `useRecorder.ts`. Changes to `KeysDrawer.tsx`, `CreatePage.tsx` and `features/editor/CodeEditor.tsx`: Insert uses the existing `EditorHandle.insert()`, already one undo step that never splices mid-line and never plays.

- Record picks `startAt = now + 150 ms`, sends `metronome` (count-in plus bars, or count-in only when the metronome is off, with the visual countdown driven from `startAt`), and calls Create's `stopCreate()` (product: recording stops the track).
- Presses and releases are stamped as `performance.timeOrigin + event.timeStamp` into an in-memory list. When the time is up, or on Stop, they go through `quantizeTake`. Cancel/Escape discards.
- Settings controls are disabled while recording. Octave keys still work.
- The take is held in React state only. Play take sends the structured `take` message after `stopCreate()`. Insert calls `editor.insert(takeCode(...))` and then focuses the editor. The take summary shows a tempo mismatch against `statedBpm(code)`.
- Confirm before replacing or discarding a take that hasn't been inserted, reusing `useConfirm`.

Tests:

- the recorder with fake timers and scripted events: count-in, auto-stop, Stop and Cancel (AC10);
- latency independence (AC12);
- the empty-take state (AC13);
- Insert at the cursor or over the selection as one undo step that never plays (AC14);
- the mismatch text (AC16);
- closing with an un-inserted take prompts (AC3).

e2e: record a scripted sequence, insert it, press Play, and the code evaluates without an `eval` error and highlights (AC15, AC17). The sandbox spec still passes.

**Docs in PR 4,** or in the PR that makes each one true:

- `player-sandbox.md`: the new protocol rows, the sound-catalog frame's extra role, the latency and hold mechanism, and the measured budgets (AC8, AC20).
- `architecture.md` § Running untrusted code: one sentence that Keys sends only names and numbers and that take code is built inside the player.
- `configuration-and-secrets.md` § Browser storage: the three keys.
- The product doc's status line, and the branch table below.

## Must be preserved

- **The sandbox.** Opaque-origin players (`sandbox="allow-scripts"`, no `allow-same-origin`), the unchanged player CSP, no evaluator in the app bundle (the lint rule plus the `sandbox.spec.ts` bundle check), and only names and numbers from the app to the player.
- **Catalog trust.** The sound-catalog frame never receives `evaluate`. Its `take` code is built by the player from validated numbers.
- **Create's player.** No new behavior, and its `evaluate`/`slider`/`highlight` flow and budgets are unchanged.
- **Privacy promises.** Uploaded audio stays temporary (untouched). The AI key stays on the local API (untouched). Keys makes **no API or AI request**, and takes, notes and settings never reach logs, the server or the agent. The agent sees an inserted take only as file text in a user-started turn.
- **Create's insert rules.** One undo step, never plays, and no splicing mid-line.
- **Contracts.** No change to `packages/shared`, REST endpoints, the job/queue schema or the prompts. The new protocol is web-local (`apps/web/src/protocol/player.ts`).

## Migrations

**None.** There is no database, file-format or API change. New browser-storage keys are read defensively, so older and newer app versions coexist.

## Logging and alerting

Streusel has no alerting or error tracker (stack.md), so failures are handled in the browser and shown to the user.

| Failure | Where it is handled | Log (console only) |
|---|---|---|
| Keys sound preload fails or times out | player `keys-load` → `sound_unavailable`, then `SoundPicker` shows text and keeps the previous sound | player: `console.warn('Keys sound preload failed', { group, name })`. Catalog names only, as for previews |
| Name not in catalog | player → `unknown_sound` | `console.warn('Keys sound rejected', { group })` |
| Take evaluation fails (should be impossible) | player → `internal`, then TakeReview shows "Couldn't play this take" | `console.warn('Keys take evaluation failed')`. **No code and no notes** |
| Audio blocked | the existing `audio_blocked` path ("Click to start audio") | none new |
| Invalid stored settings | `useKeysPrefs` falls back to defaults | none |
| Protocol messages that fail Zod | ignored | none |

Never log MIDI notes, takes, generated code, BPM or other settings, editor text, or key events.

## Success criteria

- AC1–AC20 met, each with the test named above.
- The latency budget is measured and recorded.
- `sandbox.spec.ts`, `visuals.spec.ts`, `workspace.spec.ts` and `sounds.spec.ts` pass unchanged, apart from locator updates where the toolbar gains the Keys toggle.

## Test commands (local evidence required in each PR; CI is blocked by billing)

```sh
pnpm --filter @streusel/pattern-gen typecheck && pnpm --filter @streusel/pattern-gen test   # PR 1+
pnpm --filter @streusel/web typecheck && pnpm --filter @streusel/web test                   # PR 2+
pnpm --filter @streusel/web test:e2e -- keys.spec.ts sandbox.spec.ts visuals.spec.ts sounds.spec.ts workspace.spec.ts  # PR 2+
pnpm lint
```

No Python areas are touched, so no `uv` commands are needed.

## Branch / PR table

No nested branches: every branch is cut from `develop` and targets `develop`.

| PR | Branch | Contents | Issue link |
|---|---|---|---|
| [#101](https://github.com/wygarner/streusel/pull/101) | `new-feature/100-virtual-keyboard-product-brief` | product spec and brief | Refs #100 (**merged**) |
| [#102](https://github.com/wygarner/streusel/pull/102) | `new-feature/100-virtual-keyboard-task-brief` | this task brief | Refs #100 (**merged**) |
| [#103](https://github.com/wygarner/streusel/pull/103) | `new-feature/100-keys-core` | `pattern-gen` keys module and tests | Refs #100 (**merged**) |
| [#104](https://github.com/wygarner/streusel/pull/104) | `new-feature/100-keys-player` | spike, protocol, player Keys audio, latency e2e | Refs #100 (**merged**) |
| [#105](https://github.com/wygarner/streusel/pull/105) | `new-feature/100-keys-drawer` | drawer, playing, prefs | Refs #100 (**merged**) |
| [#106](https://github.com/wygarner/streusel/pull/106) | `new-feature/100-keys-recording` | recording, take, Insert, docs | **closes #100** (**merged**; Issue closed 2026-11-24) |

## Open engineering points (not product decisions)

- Spike outcome, (a) or (b), and the final latency numbers.
- Whether the visual count-in and recording progress can be driven by `requestAnimationFrame` from `startAt` without drifting from the player's clicks. Drift over 8 bars should stay under one 1/16 step at 240 BPM. Verify in PR 4.

## Product points to confirm (no implementation depends on them until PR 4)

- **Create's Play during a recording.** Plan default: Play is disabled while recording, consistent with "recording stops the track". If product prefers that Play ends the recording, route it to `/product`.
