---
title: "Create editor: minimap instead of scrollbar, VS Code-style variables, definition labels, playlist lane jump"
type: enhancement
issue: 206
status: approved
---

# Task brief: Create editor code navigation

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable spec:** [Create editor navigation § 5–8](../../docs/product-docs/features/create-editor-navigation/README.md) (acceptance criteria 15–24)
- **Issue:** [#206](https://github.com/wygarner/streusel/issues/206)
- **Builds on:** [tasks/create-editor-navigation](../create-editor-navigation/task-brief.md) (#197), [editor hover docs](../editor-hover-docs/task-brief.md) (#178)

## Scope at a glance

This is web client only, in `apps/web/src/features/editor/`. There is **no API, worker, schema, database, CSP, storage or server-logging change**, no new dependency and no migration.

## Engineering decisions

- **E1. Scrollbar.** Under `.cm-hasMinimap`, `.cm-scroller` gets `scrollbar-width: none` and `::-webkit-scrollbar { display: none }`. Scrolling itself is untouched. At phone width the minimap compartment is empty, so the class and the rule are gone.
- **E2. Scopes from the Lezer tree (`code-scopes.ts`, pure).**
  - **Scopes:** `Script`, `Block`, and the function nodes `ArrowFunction`, `FunctionDeclaration` and `FunctionExpression`. `ForStatement` counts as a block for its own `let`/`const`.
  - **Definitions:** every `VariableDefinition` node (declarations, destructuring, parameters) and function declaration names. A parameter belongs to its function. `let`/`const`/function names belong to the nearest enclosing scope, and `var` to the nearest function or `Script`.
  - **Resolution:** `resolveAt(state, pos)` walks a `VariableName` up through its ancestor scopes and returns the first definition with the same name. `definitionAt` also accepts a `VariableDefinition` and returns itself.
  - **Occurrences:** `occurrences(state, def)` is every `VariableName` or `VariableDefinition` that resolves to `def`.
  - **Top level:** `topLevelDefinitions(state)` lists the `VariableDefinition`s of direct `Script` children, plus function declaration names, as `{ name, from, line }`.

  Everything is computed on demand from `syntaxTree(state)` and cached per tree in a `WeakMap`.
- **E3. Lane targets (`lane-targets.ts`, pure).** A position is on a **lane name** when its node is a `PropertyDefinition` in an `ObjectExpression` whose properties all have `String` or `TemplateString` values. **Lanes tables** are top-level `VariableDeclaration`s initialised with an `ObjectExpression`. Their `Property` values are `ObjectExpression`s with a `clips` property. `laneTarget(state, pos)` returns the definition position per spec §8: the clips variable's definition, the single clip variable's definition, or else the lanes entry's key.
- **E4. One "symbol at" function feeds every UI.** `symbolAt(state, pos)` returns `{ from, to, target }`. It checks E3 first, then E2. It returns null for `PropertyName`, Strudel names the file doesn't define, strings and comments.
- **E5. Definition card (`definition-card.ts`).** A `hoverTooltip`, using the same delay as hover docs, is installed in the **same hover compartment** as `hoverDocsPointer`, so the Hover docs toggle controls both (spec assumption).
  - The card is plain DOM: up to 8 lines from the target statement's first line, each rendered with the shared `renderHighlightedLine` (extracted from `sticky-definition.ts`). It shows line numbers, an "…" row when the statement is longer, and a hint row with `⌘` on Mac or `Ctrl` elsewhere.
  - `hoverDocsPointer` returns null when `symbolAt` finds a file-defined variable, so file names shadow docs. The keyboard docs card (`Mod-k Mod-i`) is unchanged.
- **E6. Go to definition (`go-to-definition.ts`).**
  - **F12:** a keymap entry that runs `goToDefinition(view)`. It sets the selection to the target name, scrolls it into view at the `center`, and pushes the previous main selection head onto an in-memory back stack (a ViewPlugin field, capped at 20).
  - **Go Back:** `Ctrl--` on Mac and `Alt-ArrowLeft` elsewhere, with `preventDefault`.
  - **Mod+click:** a `mousedown` handler in `EditorView.domEventHandlers`, given a higher precedence than `basicSetup`'s, runs go-to and returns `true` when `symbolAt` finds a target. That stops CodeMirror's Mod+click multi-cursor, but only on symbols.
  - **Mod held:** `keydown`/`keyup`/`blur` plus `mousemove` keep a `cm-gotoLink` mark decoration (underline, `cursor: pointer`) on the symbol under the pointer while Mod is down.
  - The selection change is an ordinary transaction with no document change. It goes through the existing update listener, so `onSelectionChange` still fires, and history and dirty state are unaffected.
- **E7. Occurrence highlight.** A `StateField` recomputes when the selection or the document changes. If the main selection is empty and on a variable (E2), it marks every occurrence with `cm-occurrence`, a background `color-mix(var(--code-definition) 18%, transparent)`, and otherwise none.
- **E8. Minimap labels and tooltip.**
  - **Layout:** `placeLabels` lays out MARK labels as today, then adds definition labels with `cm-minimap-label cm-minimap-def` (10 px, normal weight, `--code-definition`), in line order, at their exact y. One is skipped if its box would intersect any placed label. A pure `placeDefinitionLabels(fixed, ys, height, labelHeight)` returns the indices that are kept.
  - **Hover tooltip:** `pointermove` over the minimap (without a drag) shows `.cm-minimap-tooltip` beside the pointer. It holds the name of the top-level statement covering that line (its first `VariableDefinition`, via `stickyStatementAt` and E2), or else the nearest MARK above. `pointerleave` hides it.
  - **Click:** clicking a definition label scrolls its line to the top, as MARK labels do.
- **E9. No evaluation, no logging, no storage.** All of this reads `EditorState` and the syntax tree. The back stack lives only in memory.

## Subtasks (narrow → wide)

| # | Subtask | Likely files |
|---|---|---|
| 1 | Scopes, top-level definitions | `code-scopes.ts` (+ test) |
| 2 | Lane targets and `symbolAt` | `lane-targets.ts` (+ test) |
| 3 | Shared highlighted-line renderer | `highlight-line.ts` (new), `sticky-definition.ts` |
| 4 | Definition card and hover-docs shadowing | `definition-card.ts` (+ test), `hover-docs.ts`, `CodeEditor.tsx` |
| 5 | Go to definition, Go Back, Mod underline, occurrences | `go-to-definition.ts` (+ test), `CodeEditor.tsx` |
| 6 | Minimap: no scrollbar, definition labels, tooltip | `minimap.ts` (+ test) |
| 7 | E2E and docs | `e2e/editor-navigation.spec.ts`, durable spec status, architecture line |

All of this goes in one implementation PR.

## Must be preserved

- Everything in [#197's list](../create-editor-navigation/task-brief.md#must-be-preserved).
- Hover docs (#178) behave the same for names the file doesn't define, and its keyboard card is unchanged.
- Mod+click on non-symbols still adds a cursor.
- `sandbox.spec.ts` and `hover-docs.spec.ts` pass unchanged.

## Logging and alerting

Nothing is added. There are no new failure modes beyond "no target", which does nothing.

## Test plan

- **Unit:**
  - **Scopes:** top-level, parameter shadowing, block `let`, destructuring, `var` hoisting, unresolved names, and that strings and comments are ignored.
  - **Lane targets:** the reference track's `kick`, `bass` and `fills`, the lanes-table key itself (not a lane name), and an object with non-string values.
  - **Card:** the 8-line cut, the "…" row, and shadowing a docs name.
  - **Go-to:** the selection moves and the doc and history are unchanged, the back stack caps at 20, and Go Back.
  - **Occurrences:** what is marked.
  - **Minimap:** `placeDefinitionLabels`, MARK priority, and that kept labels are never moved.
- **E2E** (`editor-navigation.spec.ts`), with the reference playlist track:
  - no scrollbar (`scrollbarWidth` / `offsetWidth − clientWidth` is 0);
  - the hover card on `bassClips`;
  - Cmd/Ctrl+click on `kick:` → `const kick`, on `bass:` → `const bassClips`, on `fills:` → the lanes entry;
  - F12 and Go Back;
  - occurrences marked;
  - definition labels visible and non-overlapping;
  - the minimap hover tooltip;
  - Mod+click on whitespace still adds a cursor.
- **Commands:** `pnpm --filter @streusel/web typecheck`, `pnpm lint`, `pnpm --filter @streusel/web test`, `pnpm --filter @streusel/web build && pnpm --filter @streusel/web exec playwright test`.

## Migration

None needed.

## Branches and PRs

| Branch | PR | Contents | Status |
|---|---|---|---|
| `docs/206-editor-code-navigation-briefs` | this PR | Spec §5–8, product and task briefs | open |
| `enhancement/206-editor-code-navigation` | implementation PR | Subtasks 1–7; closes the Issue | expected |
