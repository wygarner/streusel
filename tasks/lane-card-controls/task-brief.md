---
title: "Create editor: lane card on lane names; edit, slide, audition and loop a clip from it"
type: enhancement
issue: 219
status: planned
---

# Task brief: lane card controls

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable spec:** [Create editor navigation §10](../../docs/product-docs/features/create-editor-navigation/README.md#10-edit-slide-audition-and-loop-from-the-lane-card-219), acceptance criteria 31–38. §8 and §9 are amended by §10.
- **Issue:** [#219](https://github.com/wygarner/streusel/issues/219)
- **Builds on:** [create-playlist-step-cards](../create-playlist-step-cards/task-brief.md) (#213: `lane-card.ts`, `lane-targets.ts`), the slider widgets (#68), playback highlighting (#97) and the seek bar (#173, #176).
- **Plan approved (Wyatt, 2026-12-03),** by merging #223.
- **Product defaults taken as decided:** the brief was merged with these assumptions, so this plan builds on them. Changing either one changes subtask B3 only.
  - An audition **stops** the track.
  - **Closing the card stops** the audition.

## Scope at a glance

**Web client only:** the editor, the Create player hook, the player iframe and the parent↔player protocol in `apps/web`.

- There is **no API, worker, queue, database, CSP, storage or server-logging change**.
- No new dependency. No migration.
- `packages/shared` is untouched.
- The **player protocol changes** (E7). The protocol is part of the sandbox contract, so [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) is updated in the same PR as the change.

## Engineering decisions

### Lane names (§10, criterion 38)

- **E1. Lane-name hover opens the lane card.**
  - `LaneHover.stepUnder` (`lane-card.ts`) also accepts a lane name. It uses `laneNameAt` + `laneEntry` + `laneClips`, exported from `lane-targets.ts` as `laneAt(state, pos)`, which returns a `Step` with `clip: null` and `word: lane`.
  - A lane name gets the lane card **only when `laneClips` is non-null**. Otherwise nothing changes, and the definition card (§8) keeps the hover.
  - `definitionCard` returns `null` for `kind: 'lane'` exactly when `laneClips` is non-null, so the two cards never both show.
  - `symbolAt`, Cmd/Ctrl+click and F12 are untouched.
  - The card marks no current row when `step.clip` is null. It already behaves that way, so add a test only.

### Editing in the card (criteria 31, 36)

- **E2. A nested CodeMirror view bound to a range of the main document** (`lane-card-editor.ts`, new).
  - At a `def` level, `renderDefinition` is replaced by a child `EditorView`. Its doc is `state.sliceDoc(stmt.from, stmt.to)`, where `stmt` is `statementAt(target)`, the whole definition.
  - The child view's extensions:
    - the main editor's JavaScript language and `highlight-style`;
    - `EditorView.lineWrapping`;
    - line numbers offset to the main doc's line (`lineNumbers({ formatNumber })`);
    - **no `history()`**;
    - a keymap where Mod-z, Mod-Shift-z and Mod-y run `undo`/`redo` **on the main view**;
    - default keymap without `indentWithTab`, so Tab moves focus out;
    - Escape closes the card;
    - `EditorState.readOnly` mirrors the main state's `readOnly` facet, which `setReadOnly` already sets while AI streams.
  - The card's 8-line cap is dropped. The body scrolls inside the card's existing `max-height`.
- **E3. Two-way sync, with the main view as the source of truth.**
  - **Child → main:** each child transaction's `ChangeSet` is shifted by `range.from` (`changes.map` over a `ChangeSet.of` offset, or rebuilt from `iterChanges`). It is dispatched on the main view with `userEvent` carried over (`input.type`, `delete`, …) and a `laneCardEdit` annotation. That gives one undo history, unsaved state, `onChange`, change marks and autosave behaviour for free.
  - **Main → child:** a `ViewPlugin` on the main view maps the bound range through every main transaction: `from` with assoc −1, `to` with +1.
    - If the transaction is not the card's own echo (undo/redo from either view, slider drag, outside value swap), it replaces the child doc with the new slice. The replacement carries a `remote` annotation so it isn't echoed back.
    - If the range collapses, or `statementAt(range.from)` no longer starts there, the level shows "This definition is gone" plus Back, and the child view is destroyed.
- **E4. The card survives its own edits.**
  - `laneCardField` currently closes on any `docChanged`. It now stays open when the transaction has the `laneCardEdit` annotation, or is an undo/redo dispatched from the card (tag those with the same annotation).
  - When it stays open, it maps `step.from`/`step.to` through the changes. It re-resolves `stepAt(mapped.from)`, or `laneAt` for lane-name cards, to refresh `clips`, `entry` and `clip`.
  - If the step no longer resolves, the card stays at its level, and Back to the lane level shows "This clip is gone" (§10).
  - Any other doc change still closes the card, as in §9. Typing in the main editor is unchanged.
  - Every level's `Level.target` is mapped through the changes the same way.
  - `LaneCard` re-renders the "Uses" list after a card edit. It is debounced to the next animation frame, and it doesn't touch the child view.
- **E5. Keys.** `LaneCard.onKey` ignores Backspace, Alt+← and ↑/↓ when `event.target` is inside the child view's `.cm-content`. Escape always closes the card. The main editor's Escape keymap is unchanged.

### Sliders in the card (criterion 32)

- **E6. Sliders are placed through a code→document map**, which E8 also needs.
  - `placeSliders(state, code, sliders)` gains a `toDoc: ChangeDesc` argument. Each spec's `from`/`to` is mapped with `toDoc.mapPos`, as `placeHighlights` already does. A spec is dropped when `toDoc.touchesRange` covers it.
  - For a full-track Play, `toDoc` is `ChangeSet.empty(code.length).desc`, so behaviour is identical. The `sliders` payload from `usePlayer` (`{ evalId, code, sliders }`) gains `toDoc`.
  - The child view gets `sliderWidgets(handlers)` with the **same handlers** as the main editor.
    - Its `sliderField` is seeded from the main view's `sliderField`: placed ranges inside the bound range, shifted by `-range.from`. It is refreshed whenever the main field changes.
    - A drag in the child rewrites the literal in the child. E3 forwards it to the main view with the `sliderEdit` annotation and the same `isolateHistory` grouping, so it stays one undo step per gesture. `handlers.drag` sends the value to the player as today.
  - The main editor's slider rules are unchanged. That includes disabled controls while AI streams, which E2's `readOnly` mirror covers.

### Auditions (criteria 33–35)

- **E7. Protocol.** In `apps/web/src/protocol/player.ts` + tests:
  - `evaluate` gains `until?: cycle`. With it, the player stops the evaluation once its clock reaches `until`. It then posts `{ type: 'stopped', id }`, the existing message with an id, so the parent can tell an audition ended by itself.
  - `loop` gains `until?: cycle | null`. That message already changes the loop without evaluating, and now it also sets or clears `until`. `null` means play on.
  - `until` is bounded like `cycle` (0–1e7). Nothing else changes.
  - The audition always sends `loop: { start: 0, end: 1 }`, so every pass replays cycle 0, which is one playlist step.
    - Loop off = `until: <end of current pass>`.
    - Loop on = `until` absent or null.
    - Toggling Loop during an audition sends `loop` with the same range and the new `until`. Off sets `until = floor(clock) + 1`, which is the end of the current pass, as §10 requires.
- **E8. Building the audition's code** (`apps/web/src/features/editor/audition.ts`, new, pure): `auditionCode(state, clip): { code, toDoc: ChangeDesc, name } | null`.
  - **Kept, in source order, each as its exact editor text:**
    - **setup statements:** top-level `ExpressionStatement`s that call one of `setcpm`, `setcps`, `setCps`, `samples`, `soundAlias`, `aliasBank`, `loadCsound`. The allow-list is a `const`, tested against the code-standard fixtures and the reference playlist track.
    - **the closure of definitions:** the clip's own definition for a named clip, then `referencedDefinitions` applied repeatedly, de-duplicated by `from`.
  - **Final expression:** a newline plus the clip's name (an identifier read from the document), or, for an inline clip (`x: s("bd*4")`), the value's exact text.
  - **`toDoc`:** the change set that re-inserts the deleted ranges and drops the appended tail. Build the code as `ChangeSet` deletions over the doc plus one insertion at the end, then take its `invert`. Slider ids and highlight ranges then map back to the document exactly, through E6 and `placeHighlights`.
  - Everything else is left out: the arrangement, other lanes, playlist pages and visuals. So is any top-level statement that isn't a setup call or in the closure.
  - Returns `null` (Play disabled, titled "Can't play this clip on its own") when:
    - the clip's target isn't a top-level declaration or a lanes-table value;
    - or the closure reaches a definition that uses `this`.
  - Rationale: the code sent is still **only editor text** plus one name read from the editor. It goes only on Play. The app evaluates nothing. Only the player's existing evaluator runs it, in the opaque-origin frame.
- **E9. Player** (`apps/web/src/player/main.ts`, `loop.ts`):
  - `evaluate` with `until` stores `until` beside the loop.
  - A check on each scheduler tick (the existing `postClock` timer is too coarse, so hook the scheduler's `onTrigger`/tick as `clock.ts` does) calls `stopAll`-equivalent logic for that evaluation when the clock reaches `until`, posting `stopped` with its id.
  - As with Keys takes, wrap the evaluated pattern with `.filterWhen(c => c < until)` so the next pass can't start while the last notes ring.
  - `changeLoop` accepts `until`.
  - `pause`, `seek` and highlights are unchanged.
  - Pause/resume works as for the track: `paused` reports `songCycle`, and the parent resumes with `from` = held cycle, `loop {0,1}` and `until` = the end of that pass when Loop is off.
- **E10. Parent state** (`apps/web/src/features/player/usePlayer.ts`):
  - An `audition` state: `{ id, name, mode: 'playing' | 'paused', held: number }` or null. It is kept apart from the track's `mode`, so the seek bar shows the track stopped (§10).
  - `audition.play(name, code, toDoc, loop)`:
    1. If the track is playing or paused, call `stop()` first. That puts the position at bar 1, or the looped section's start, as a preview does.
    2. Send `evaluate` with `from: held`, `loop: {0,1}` and `until` when Loop is off.
  - `audition.pause()` sends `pause`. `audition.setLoop(on)` sends `loop`. `audition.stop()` sends `stop`.
  - `paused`, `playing`, `stopped` and `error` replies whose id is the audition's update `audition`, not the track. The `sliders` and `highlight` replies carry the audition's `toDoc`.
  - The track's `play` clears `audition` first, and so does a preview, a Keys take or leaving Create. All of these already send `stop` or replace the evaluation.
  - `PlayerStatus` gains `{ kind: 'audition', name }`, so Create's status reads "Playing clip snareBuild". `PatternPanel` renders it.
  - The **Loop setting** is a `useState` in `PatternPanel`. It is kept while Create is mounted, never stored, and starts `false`.
- **E11. Card controls** (`lane-card.ts`):
  - `laneCard(handlers)` takes `{ audition: AuditionHandlers }`, passed in from `CodeEditor` the same way `sliderWidgets(handlers)` is. Handlers include a subscription to `{ playingKey, mode, loop, error, disabled }`.
  - The lane level has a Play/Pause button per clip row. The def level of a clip (depth 1) has one in the header. Instruments get none.
  - The header has a Loop toggle (`aria-pressed`).
  - Buttons are named "Play snareBuild" / "Pause snareBuild". Disabled when E8 returns null, or when Create's Play is disabled (`disabled` from the handlers, which reuses the reason `PatternPanel` already computes).
  - Errors for the audition's id show in the card as text (`textContent`).
  - **Closing the card** (`closeLaneCard`, field reset, view destroy) calls `audition.stop()` when an audition from this card is playing or paused.
  - Announcements go through the existing Create live region: start, pause and end, each once.
- **E12. Highlights.** Audition highlights flow through the existing `setHighlights` with `toDoc`. Today `highlightField` only aligns when the doc equals the code, so let `setHighlights` carry `changes: toDoc` and use it in place of the alignment check. The child view mirrors the main field's decorations inside the bound range, in the same way as the sliders. This is nice to have, so put it in its own commit. If it slips, the PR says so.

## Subtasks (narrow → wide)

Two implementation PRs, each reviewable on its own. Each numbered row is one commit.

| # | Subtask | Likely files |
|---|---|---|
| **PR A** | **Lane-name card, editing and sliders in the card.** No protocol change. | |
| A1 | `laneAt`. Definition card yields to the lane card for listable lane names | `lane-targets.ts`, `definition-card.ts`, `lane-card.ts` + tests |
| A2 | `placeSliders` / `setSliders` take `toDoc` (identity for Play) | `slider-widgets.ts`, `CodeEditor.tsx`, `usePlayer.ts` + tests |
| A3 | Nested editor bound to a range: sync, undo routing, read-only mirror, keys | `lane-card-editor.ts` (new), `lane-card.ts` + tests |
| A4 | Card survives its own edits: mapping, re-resolve, "gone" states | `lane-card.ts` + tests |
| A5 | Sliders in the nested editor | `lane-card-editor.ts`, `slider-widgets.ts` + tests |
| A6 | E2E + spec status line | `e2e/editor-navigation.spec.ts`, spec §10 status |
| **PR B** | **Audition and loop.** Protocol, player, parent, card controls. | |
| B1 | Protocol `until` (evaluate, loop) + schema tests | `protocol/player.ts`, `protocol/player.test.ts` |
| B2 | Player: `until`, stop with id, `filterWhen` | `player/main.ts`, `player/loop.ts`, `player/transport.ts` + tests |
| B3 | `auditionCode` (closure, setup allow-list, `toDoc`) | `features/editor/audition.ts` (new) + `audition.test.ts` |
| B4 | `usePlayer` audition state, status, stop rules | `features/player/usePlayer.ts`, `PatternPanel.tsx` + tests |
| B5 | Card Play/Pause/Loop, close-stops, announcements | `lane-card.ts`, `CodeEditor.tsx` + tests |
| B6 | Highlights through `toDoc` (nice to have) | `playback-highlights.ts`, `lane-card-editor.ts` + tests |
| B7 | E2E + docs | `e2e/editor-navigation.spec.ts`, `e2e/visuals.spec.ts` (slider during audition), `docs/system-docs/engineering/player-sandbox.md` (protocol rows, "Create sends clip code on audition"), `architecture.md` "Running untrusted code" sentence, spec status, this table |

PR A says "Part of #219". PR B uses `Closes #219`.

## Must be preserved

- **Sandbox contract.** The app never evaluates pattern code. Code reaches the player only as editor text, after the user presses Play. `sendToPlayer` validates and strips, as before. `sandbox.spec.ts` passes unchanged.
- **Full-track behaviour.** Play, Pause, Resume, Stop, Update, seek, Loop section, sliders and highlights are unchanged. This includes the identity `toDoc` path being byte-for-byte the old behaviour.
- **One sound at a time.** The existing rules for previews, Keys and leaving Create stay as they are. Auditions join them.
- **§5–§9 behaviour,** except where §10 changes it: lane-name hover, typing in the card. This includes Mod+click and F12 on lane names and steps, the Hover docs toggle covering lane cards, and lane-name cards for unlistable clips.
- **Undo history and unsaved state.** One history, in the main view. An edit from the card is undoable from either place.
- **Playback highlighting of playlist-row cells (#97)** during full-track play.

## Success criteria

Acceptance criteria 31–38, verified by the tests below. CI's `ci-ok` is green on both PRs.

## Logging and alerting

No server-side change and no new alert.

| Failure | Where it is handled | What is logged |
|---|---|---|
| Audition code has an error | The player posts `error` `eval`, as today. The parent shows it in the card and the status. | Nothing new. The message is shown as text and not logged. |
| `auditionCode` returns null | The card disables Play and explains why in its title. | Nothing |
| The player can't seek or stop at `until` | Falls back to `stopAll` | Existing `console.warn('Seek unavailable')`, a fixed string with no code |
| The child view's range is lost | The card shows "This definition is gone" | Nothing |

**Never log:** code, clip or definition names, slider values or positions.

## Test plan

- **Unit (Vitest):**
  - `laneAt`: lanes with inline, variable and unlistable clips, and a key inside the lanes table (null). `definitionCard` yields only for listable lane names.
  - `placeSliders` with an identity `toDoc` (existing cases unchanged) and with a deletion map (positions shifted; a slider inside a deleted range dropped).
  - Nested editor (jsdom `EditorView` pair):
    - typing in the child changes the main doc at the right offset, with `userEvent`;
    - Mod-z in the child undoes in the main view and the child refreshes;
    - a main-side undo refreshes the child;
    - `readOnly` mirrors the main view;
    - Tab leaves;
    - Backspace edits rather than going Back;
    - Escape closes.
  - Card survives its own edits: the step and level targets are mapped. A rename that breaks the clip shows "gone". A main-editor edit closes the card.
  - Child slider drag: one undo step in the main view, and `handlers.drag` called with the same `sliderId`.
  - `auditionCode` on the reference playlist track:
    - `snareBuild` gives the setup lines + `const snareBuild …` + `\nsnareBuild`;
    - `bassClips.x` (inline) gives the value text;
    - transitive closure and order;
    - parameters and locals excluded;
    - no playlist or arrangement text;
    - `toDoc` maps every kept offset back to its document offset;
    - null for unsupported targets.
  - Protocol: `until` accepted and bounded; unknown fields stripped.
  - Player (`transport.test.ts` style, with a fake scheduler): stops at `until` with `stopped {id}`; `loop` with `until: null` keeps playing; with `until` set mid-pass, stops at that pass's end.
  - `usePlayer`: an audition stops a playing track (mode stopped, held reset); the track's Play clears the audition; replies routed by id; status `audition`.
- **E2E** (Playwright, playlist track from `editor-navigation.spec.ts`):
  - hover `fills:` gives the lane card with no current row; hover `bass:` gives the lane card;
  - type in the `snareBuild` card, which edits line 3, and the card stays open;
  - Cmd/Ctrl+Z from the card;
  - drag a slider in the card;
  - Play `s` gives "Playing clip snareBuild" with the seek bar stopped; Pause, then Play resumes;
  - Loop off ends after one bar (status back to ready); Loop on keeps playing past two bars;
  - Escape stops the audition;
  - the track's Play stops the audition;
  - a broken clip shows its error in the card;
  - Hover docs off gives no card;
  - in `visuals.spec.ts`, a card slider drag during an audition changes the playing value with no new `evaluate`.
- **Commands:**
  - `pnpm --filter @streusel/web typecheck`
  - `pnpm lint`
  - `pnpm --filter @streusel/web test`
  - `pnpm --filter @streusel/web build && pnpm --filter @streusel/web exec playwright test editor-navigation visuals hover-docs sandbox seek-bar`
  - No Python is touched, so no `uv` checks are needed.

## Migration

None needed. Nothing is persisted. The Loop setting lives in component state only.

## Risks for review

- **Sync correctness (E3).** An echo loop or an offset error corrupts the document. Review the annotation guard and the range mapping first, and fuzz it in a unit test with random edits on both sides.
- **The setup allow-list (E8)** may miss a setup call some tracks use, so the audition is silent or errors. That is visible to the user and fixable by adding to the list. It must never fall back to sending the whole file.
- **`until` timing (E9).** Stopping on a timer can cut the last note or let one extra pass through. `filterWhen` plus a stop slightly after `until` (as Keys takes do) is the guard.
- **Card focus during audition.** The card must not close on pointer leave while focused. That already holds (§9) and now matters more.
- **Bundle:** a second `EditorView` per open card is fine, but it must be destroyed on close (test `destroy` is called).

## Branches and PRs

| Branch | PR | Contents | Status |
|---|---|---|---|
| `enhancement/219-lane-card-controls` | #220 | Spec §10, product brief | merged |
| `docs/219-lane-card-controls-task-brief` | #223 | This task brief | merged |
| `enhancement/219-lane-card-editing` | (PR A) | PR A (A1–A6); Part of #219. Adds `@codemirror/commands` as a direct dependency (already bundled through `codemirror`) for `undo`/`redo` | in review |
| `enhancement/219-lane-card-audition` | — | PR B (B1–B7); closes #219. Branches from `develop` after PR A merges | planned |
