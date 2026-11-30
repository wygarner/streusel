---
title: "Create: show the visual below the side panel"
type: enhancement
issue: 128
status: approved
---

# Task brief: Visual below the side panel

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable product docs:** [Create workspace § Visual area](../../docs/product-docs/features/create-workspace/README.md#visual-area) (criteria 27–32), [Code standard](../../docs/product-docs/features/code-standard/README.md) §8 and criterion 4, [Keys](../../docs/product-docs/features/virtual-keyboard/README.md)
- **Issue:** [#128](https://github.com/wygarner/streusel/issues/128) (`enhancement`, open)
- **System contracts:** [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (Visuals and sliders), [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code), [stack.md](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) (browser storage, unaffected), [job-queue.md](../../docs/system-docs/engineering/job-queue.md) (unaffected)

## Approval gate

**Human approval:** approved by the operator on 2026-11-30 (ran `/implement` on this task), before planning PR #129 merged.

## Outcome and scope

One web-only implementation PR. The player iframe keeps its place in the DOM and is positioned over a slot at the bottom of the side panel. There is no protocol, CSP, API, database, worker or storage change.

## Spike evidence (2026-11-30)

A throwaway clone of `develop` at `89460a1`, in headless Chromium against the production build:

- With E1 and E2, one track played through panel resize by keyboard, opening Keys, hiding and showing the panel, and desktop → 390 px → desktop. The status stayed "Playing" and the player loaded once. (A second `player.html` load was the Keys player.) With the panel shown and Keys closed, the editor ran to the bottom of the viewport.
- The main canvas matched the frame's size 500 ms after each change.
- Inline rows were wrong: with two rows, each canvas had a 202 px backing height displayed at 101 px. This is the bug E3 fixes.
- Making the side `ResizablePanel` conditional crashed the page on phone → desktop ("Panel constraints not found for Panel panel"). Keeping it mounted (E2) didn't, including when the page first loaded at phone width.
- All 311 web unit tests passed. The workspace, sandbox, keys and visuals e2e specs had 40 passes and 2 failures: the "below the editor" assertion (expected), and the slider-drag test, which **also fails on unmodified `develop`** (see subtask 4).
- **Not covered:** pointer dragging, device pixel ratios other than 1, other browsers.

## Engineering decisions

### E1. Position the iframe; never reparent it

Moving an iframe to another parent reloads it and stops the sound. `PlayerFrame` therefore stays where `PatternPanel` renders it. When docked, it gets `position: fixed` and the measured rectangle of an empty slot element.

- `CreateWorkspace` renders the slot at the end of the `<aside>`, after the tab content, only when a visual is showing, the panel is open, the width is desktop, and audio isn't blocked. It passes the slot element to `PatternPanel`, which reports whether the frame is showing a visual (`visual && status.kind !== 'audio_blocked'`).
- `PatternPanel` measures the slot in a layout effect, so the frame doesn't flash below the editor, and again on `ResizeObserver` and window `resize`. Put this in a small hook, `useDockRect`.
- A missing or zero-width slot (including a panel dragged shut) means not docked: the frame is in normal flow below the editor and Keys, as today.
- The slot and the frame share one exported height class, `h-[clamp(120px,28vh,240px)]`.
- The frame keeps `pointer-events-none`, so it can't swallow a resize drag. It gets no `z-index`, so dialogs portaled to `body` still paint above it.
- The slot is `aria-hidden` and not focusable. DOM and focus order don't change.
- No ancestor of the frame may gain `transform`, `filter`, `contain` or `will-change`, which would re-anchor `position: fixed`. A comment at the frame says so.

### E2. One layout tree at every width

Today `CreatePage` renders a different tree on desktop and phone, so crossing the breakpoint remounts the editor pane, reloads the player and stops playback. Render one `ResizableGroup` at all widths:

- The editor panel and the side `ResizablePanel` stay mounted. At phone width the side panel is collapsed, empty and borderless, and its handle isn't rendered (the `false` placeholder keeps sibling positions).
- The visibility effect expands the panel when `desktop && prefs.open` and collapses it otherwise. It uses `resize(prefs.size%)` to expand, so a page first loaded at phone width gets the stored width.
- `onLayoutChanged` ignores every change at phone width, so stored preferences don't change there.
- `PanelSheet` still renders the side panel at phone width. As today, the panel's tab state doesn't survive crossing the breakpoint.

Keeping the editor mounted also matters for correctness: slider positions are offsets mapped through the live editor's edits, so a playing track must not get a fresh editor. Undo history now survives the crossing too.

### E3. Streusel owns inline-row canvases

`getDrawContext` adds a 200 ms debounced listener to each canvas it creates that resets the canvas to the full frame height. That undoes `layoutRows` on every resize, so rows draw squashed, and the listeners outlive removed rows. In `visuals.ts`:

- `rowCanvas` creates the row's canvas itself, with the id and the same inline style, before calling `getDrawContext`. Strudel then finds it and adds no listener.
- `layoutRows` also sets the canvas width. One `resize` listener, registered in `setupVisuals`, calls it.

The main canvas keeps Strudel's own debounced handling. It may look stretched while a drag is in progress, then corrects itself.

## Ordered implementation subtasks

1. **Shared contracts:** none. `protocol/player.ts` and `packages/shared` are unchanged.
2. **API/backend:** none.
3. **Worker and other services:** none.
4. **Web client**, in this order:

| Module | Planned change |
|---|---|
| `apps/web/src/player/visuals.ts` | E3 |
| `apps/web/src/pages/CreatePage.tsx` | E2, then the slot and its state (E1) |
| `apps/web/src/features/player/PlayerFrame.tsx` | Optional dock rectangle; shared height class |
| `apps/web/src/features/player/useDockRect.ts` (new) | Measures the slot |
| `apps/web/src/features/editor/PatternPanel.tsx` | Slot prop and visual callback; passes the rectangle to its frame |
| `apps/web/src/test/setup.ts` | `ResizeObserver` stub, only if jsdom needs one |
| `apps/web/src/features/workspace/workspace.test.tsx`, `features/editor/pattern-panel.test.tsx` | Slot present only when all four conditions hold; the same iframe element survives panel toggle and breakpoint change; audio-blocked frame isn't docked |
| `apps/web/e2e/visuals.spec.ts` | Criteria below. Also exclude `clock` messages (#119) from the recorded types, which fixes the slider-drag test that fails on `develop` |

5. **Docs**, in the implementation PR:
   - `player-sandbox.md`: position, the never-reparent rule, and row resizing. `architecture.md`: "below the editor" in Running untrusted code.
   - The three product docs: remove "not yet implemented" and the "until then" wording.

## Behavior and contracts to preserve

- `sandbox="allow-scripts"`, opaque origin, CSP and all player messages. `sandbox.spec.ts` passes unchanged.
- Preview-only frames are never docked or shown as a visual.
- Stop clears the visual; a pattern error leaves the last frame frozen; leaving Create stops playback; at most four inline rows.
- "Click to start audio" stays under the editor at full size and accepts clicks.
- Panel limits (280 px minimum, 50% maximum), stored width and visibility, the Keys drawer's sizes, and no page scroll.
- Create's Play-enabled startup time stays within its existing budget.

## Logging and alerting

No new logs or alerts. The only new failure is a slot that can't be measured. It is handled in `useDockRect` by showing the frame below the editor. Nothing about code, visuals or layout is logged. The existing `Too many inline visuals` and `Visual failed` console warnings are unchanged.

## Database and rollout plan

No migration is needed. Nothing is stored, and the parent and player ship in the same web build. Rollback is the previous image.

## Success criteria and test plan

Product criteria 27–32, checked by `visuals.spec.ts` unless noted:

1. Panel shown: the frame lies within the panel's column, below the tab content, and the editor's height equals its height before Play, with Keys closed and open.
2. The chat tab's content ends above the frame, and the page doesn't scroll (1280×720).
3. Panel hidden, and 390 px wide: the frame is below the editor and an open Keys drawer.
4. During playback: panel hide and show, keyboard resize, **pointer** drag, dragging the panel shut, tab switch, Keys open and close, and both breakpoint crossings. Assert no further Pattern player `framenavigated`, no new `evaluate` round trip, status "Playing", and a canvas whose size matches the frame and is drawing.
5. Two inline rows: each canvas's backing size equals its displayed size times the pixel ratio after a resize. Run once at a device pixel ratio of 2.
6. After crossing the breakpoint with edited code, dragging a slider rewrites the right literal.
7. Stop removes the slot. A track without a visual has none. An open dialog paints above the docked frame.
8. Audio-blocked state, unit-tested at each layout: the frame is under the editor and clickable.

TypeScript only; no Python area is touched.

```sh
pnpm --filter "@streusel/web^..." build
pnpm --filter @streusel/web typecheck
pnpm --filter @streusel/web test
pnpm --filter @streusel/web test:e2e -- e2e/visuals.spec.ts e2e/workspace.spec.ts e2e/sandbox.spec.ts e2e/keys.spec.ts
pnpm lint
pnpm test          # full workspace before opening the PR
```

Manual check, by ear and eye: play a labelled piano roll, drag the panel quickly, and toggle it. Expect no audio gap and readable labels at 280 px. Also check Safari or Firefox once, and record the results in the PR.

GitHub Actions is blocked by account billing, so the PR body must include the local output of these commands.

## Branch / PR table

No nested branches. Every branch starts from current `develop` and targets `develop`.

| Purpose | Branch | Target | Issue link | Status |
|---|---|---|---|---|
| Product specification and engineering plan | `enhancement/128-visual-below-side-panel` | `develop` | Refs #128 | Open: [#129](https://github.com/wygarner/streusel/pull/129) |
| Implementation | `enhancement/128-visual-below-side-panel-implementation` | `develop` | Completes the Issue (closing keyword goes only in that PR) | Awaiting engineering review in [#130](https://github.com/wygarner/streusel/pull/130) |

No PR is merged without explicit human approval.

## Residual risks and review focus

1. **Remounts.** Any conditional wrapper around the editor pane reloads the player. Criterion 4 is the guard.
2. **Frame and slot misalignment.** The slot is anchored to the viewport's bottom right, so size changes cover its moves today. A later layout change could break that.
3. **Breakpoint refactor.** E2 changes the workspace's structure. Review phone-first load, and stored preferences after crossing both ways.
4. **No CI.** Local evidence replaces the green-CI gate.
