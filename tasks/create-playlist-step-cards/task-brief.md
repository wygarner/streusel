---
title: "Create editor: hover a step letter in a playlist row to browse the lane's clips and their instruments"
type: enhancement
issue: 213
status: done
---

# Task brief: playlist step cards

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable spec:** [Create editor navigation §9](../../docs/product-docs/features/create-editor-navigation/README.md#9-hover-a-step-letter-to-browse-the-lanes-clips-213) (acceptance criteria 25–30)
- **Issue:** [#213](https://github.com/wygarner/streusel/issues/213)
- **Builds on:** [create-editor-code-navigation](../create-editor-code-navigation/task-brief.md) (#206): `code-scopes.ts`, `lane-targets.ts`, `definition-card.ts`, `go-to-definition.ts`
- **Plan approved (Wyatt, 2026-12-02).**
- **Product assumption confirmed (Wyatt, 2026-12-02):** an "instrument" is any file-defined name a clip references, followed recursively.

## Scope at a glance

This is web client only, in `apps/web/src/features/editor/`. There is **no API, worker, queue, schema, database, CSP, storage or server-logging change**, no new dependency, no shared-type change and no migration. The player sandbox is untouched: nothing here is sent to the iframe.

## Engineering decisions

- **E1. Step letters (`lane-targets.ts`, pure).** `stepAt(state, pos, side)` returns `{ from, to, key, lane }` when `pos` is inside a `String` or `TemplateString` that is the value of a lane name (the existing `laneNameAt` rules) whose lanes entry exists (`laneEntry`).
  - The string's text (quotes excluded; for template strings, `${…}` interpolations skipped) is tokenised into words matching `[A-Za-z0-9_$]+`. A word directly after `*`, `/`, `@`, `!`, `:`, `?` or `%` is an operator argument, not a step.
  - The word is a step only if it equals a key of the lane's clips (E2). Otherwise `stepAt` returns null.
- **E2. Lane clips (`lane-targets.ts`, pure).** `laneClips(state, entry)` returns `{ key, keyRange, name: string | null, target: Range, valueFrom }[]` in source order, or `null`.
  - `clips` is an `ObjectExpression`: its `Property`s.
  - `clips` is a `VariableName`: resolve with `variableAt`; if its `VariableDeclaration` initialiser is an `ObjectExpression`, use its `Property`s, else return `null` (the card falls back to the §6 definition card for the clips variable).
  - Per entry: if the value is a `VariableName` that resolves, `name` is its text and `target` is its definition. Otherwise `name` is `null` and `target` is the `Property`'s key (the card shows the value's first line).
- **E3. Referenced names (`lane-targets.ts` or new `references.ts`, pure).** `referencedDefinitions(state, target)` finds the statement node for `target` (extract the `STATEMENTS` walk from `definition-card.ts` into a shared `statementAt`), walks its `VariableName` nodes in order, resolves each with `variableAt`, and keeps definitions that lie **outside** that statement (parameters and locals drop out), de-duplicated by `def.from`. `PropertyName`s and unresolved (Strudel) names never appear.
- **E4. `symbolAt` learns steps.** `symbolAt` checks `stepAt` after lane names and before variables, returning the step's range with `target` = that clip's `target`. This gives Cmd/Ctrl+click, F12, the Mod underline and Go Back for free via `go-to-definition.ts`. It also returns a `kind: 'lane' | 'step' | 'variable'` so `definitionCard` can return `null` for steps (the lane card owns their hover).
- **E5. Shared definition renderer.** Extract the code block of `cardDom` (line numbers, `renderHighlightedLine`, 8-line cut, "…") into `renderDefinition(view, target): HTMLElement` in `definition-card.ts`. Both cards use it, so §6 rules apply identically.
- **E6. Lane card (`lane-card.ts`, new).** One DOM element, re-rendered in place on navigation, holding a level stack: `[{ kind: 'lane', lane, clips, current }, { kind: 'def', name, target }…]`.
  - **Lane level:** a `role="listbox"` of clip rows (key, name or first line, line number); the hovered key's row has `aria-selected="true"` and a current style.
  - **Definition level:** `renderDefinition` + the Go to definition button (calls `jump(view, target, step.from)`) + a list of E3 names. Names already in the stack are rendered `aria-disabled` and are inert.
  - **Header:** breadcrumb buttons (`fills › snareBuild › drums`) and a Back button, hidden at the lane level.
  - **Size:** `max-height: min(60vh, 420px)` with the body scrolling; width as the definition card.
  - Text only: every name and code fragment is set via `textContent` / `renderHighlightedLine`. No `innerHTML`.
- **E7. Hover vs pinned card.** CodeMirror's `hoverTooltip` keeps a card open while the pointer is over it, but it can't hold focus and closes on mousedown. So:
  - **Hover:** a `hoverTooltip` (same delay, `hideOnChange: true`, in the hover compartment so the Hover docs toggle covers it) shows the lane card at the lane level for `stepAt`.
  - **Pin on first interaction:** the first `mousedown` (with `preventDefault` + `stopPropagation`, as the definition card's button does) or keydown inside the card dispatches a `pinLaneCard` effect. A `StateField` feeding `showTooltip` then shows the **pinned** card at the step's range, carrying the current level stack, and the hover tooltip is closed (`closeHoverTooltips`). The pinned card takes focus (`tabindex="-1"` container, roving focus on rows).
  - **Pinned card closes** on: Escape; `mousedown` outside it; any document change; editor scroll (`EditorView.domEventHandlers({ scroll })`); `pointerleave` from both the card and the step range for 300 ms **while focus is not inside the card**; focus leaving the card for somewhere other than the editor. Closing returns focus to the editor without moving the selection.
  - **Keys inside the card** (handled on the card, `stopPropagation` so the editor's Go Back keymap doesn't fire): ↑/↓ move between rows, Enter/Space opens, Backspace and Alt+← go up a level, Escape closes.
  - A new hover always starts at the lane level (the pinned field is cleared on close).
- **E8. Precedence.** Hover docs only fire on name nodes, so strings never collide. `definitionCard` returns null for `kind: 'step'`. Lane-name hover (§8) is unchanged.
- **E9. No evaluation, no logging, no storage.** Everything reads `EditorState` and the syntax tree. The level stack lives in the tooltip and is discarded on close.

## Subtasks (narrow → wide)

All in one implementation PR; each is a reviewable commit.

| # | Subtask | Likely files |
|---|---|---|
| 1 | `stepAt`, `laneClips`, `symbolAt` kind + steps | `lane-targets.ts`, `lane-targets.test.ts` |
| 2 | `statementAt`, `referencedDefinitions` | `definition-card.ts` (or `references.ts`) + tests |
| 3 | `renderDefinition` extraction; definition card skips steps | `definition-card.ts`, `definition-card.test.ts` |
| 4 | Lane card: hover, pin, levels, breadcrumb, keys, close rules | `lane-card.ts` (new), `lane-card.test.ts` (new), `CodeEditor.tsx` (`hoverPointer`) |
| 5 | E2E and docs | `e2e/editor-navigation.spec.ts`; spec §9 status line; `architecture.md` "Running untrusted code" sentence adds playlist step cards (#213); this brief's branch table |

## Must be preserved

- Everything in [#206's list](../create-editor-code-navigation/task-brief.md#must-be-preserved) and all of §6–§8 behaviour, including Mod+click on non-symbols adding a cursor.
- Lane-name hover and jump (§8) produce the same targets; `lane-targets.test.ts` cases still pass.
- Playback highlighting of playlist-row cells (#97) still marks the right cells while a step card is open.
- Typing, undo history and unsaved state are unaffected by opening, drilling or closing the card.
- Hover docs toggle off removes lane cards; `hover-docs.spec.ts` and `sandbox.spec.ts` pass unchanged.

## Success criteria

Acceptance criteria 25–30 in the spec, verified by the tests below.

## Logging and alerting

Nothing is added. The only "failure" is no step / no clips at a position, which shows nothing and is not an error. No names, code or positions are logged.

## Test plan

- **Unit (Vitest):**
  - `stepAt`: `s` and `t` in `fills: "- - s t"`; `i` in the `bass` row (clips variable); `-`, `~`, `[`, `<`; `2` in `x*2`; a key-like word that isn't a clip key; a template string with `${…}`; a multi-character key; a lanes-table row and a non-playlist object (null).
  - `laneClips`: inline object, clips variable, clips variable that isn't an object literal (null), inline expression value (`name: null`, first line).
  - `referencedDefinitions`: order of first use, de-dup, parameters and locals excluded, Strudel names and properties excluded, self-reference excluded.
  - `symbolAt`: step kind and target; lane and variable cases unchanged.
  - Lane card (jsdom with an `EditorView`): lane list renders with the current row; drilling pushes levels; breadcrumb and Back pop; names on the path are inert; Escape closes; document unchanged.
- **E2E** (`editor-navigation.spec.ts`, reference playlist track): hover `s` → card lists `s → snareBuild`, `t → tomFill` with `s` current; hover `-` → no card; move into card, click `snareBuild` → its code and instrument list; click an instrument → its code; breadcrumb back to lane; keyboard ↑/↓/Enter/Backspace/Escape; Go to definition from a level then Go Back returns to the letter; Cmd/Ctrl+click and F12 on `s` → `const snareBuild`; typing or scrolling closes the card; Hover docs off → no card; document text unchanged throughout.
- **Commands:**
  - `pnpm --filter @streusel/web typecheck`
  - `pnpm lint`
  - `pnpm --filter @streusel/web test`
  - `pnpm --filter @streusel/web build && pnpm --filter @streusel/web exec playwright test editor-navigation hover-docs sandbox`
  - No Python is touched; no `uv` checks are needed.

## Migration

None needed. Nothing is persisted.

## Risks for review

- Pinning via a second tooltip must not flash or double-render when the hover tooltip closes.
- Tokenising mini-notation by hand: keep it conservative (only exact clip keys become steps).
- `statementAt` extraction must not change §6 card output.

## Branches and PRs

| Branch | PR | Contents | Status |
|---|---|---|---|
| `docs/213-playlist-step-hover-product-brief` | #214 | Spec §9, product brief, this task brief | merged |
| `enhancement/213-playlist-step-cards` | #215 | Subtasks 1–5; closes #213. E7 built as one `showTooltip` (see PR) | merged |
| `bug-fix/lane-card-dark-theme` | #216 | Dark-mode card colours (selector hit the editor root; superseded) | merged |
| `bug-fix/lane-card-dark-theme-2` | #217 | Dark-mode card colours: `.cm-tooltip.cm-laneCard`, dark e2e test | merged |
