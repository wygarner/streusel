---
title: "Create editor: lighter comments and names, MARK headings, pinned definition line, minimap"
type: enhancement
issue: 197
status: approved
---

# Task brief: Create editor navigation

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable spec:** [Create editor navigation](../../docs/product-docs/features/create-editor-navigation/README.md) (acceptance criteria 1–14)
- **Issue:** [#197](https://github.com/wygarner/streusel/issues/197)
- **System docs:** [architecture § Running untrusted code](../../docs/system-docs/engineering/architecture.md), [stack](../../docs/system-docs/engineering/stack.md) (plain CodeMirror), [player sandbox § Playback highlighting](../../docs/system-docs/engineering/player-sandbox.md), [configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md)

## Scope at a glance

This is web client only: four CodeMirror extensions in `apps/web/src/features/editor/` and two sets of design tokens in `index.css`. There is **no API, worker, queue, shared-schema, database, CSP, browser-storage or server-logging change**, and no migration is needed. The one dependency change makes `@lezer/highlight` (already in the lockfile at 1.2.5 through `@codemirror/language`) a direct, exactly pinned dependency of `apps/web`.

## Engineering decisions

- **E1. Colours come from design tokens.** New CSS variables are added to `index.css` for light and dark:

  | Token | Light | Dark | Used for |
  |---|---|---|---|
  | `--code-comment` | `#994400` | `#a8a29e` | `tags.comment` |
  | `--code-definition` | `#0000ff` | `#93c5fd` | `definition(variableName)` |
  | `--code-local` | `#3300aa` | `#a5b4fc` | `local(variableName)` |
  | `--code-heading` | `#a21caf` | `#f0abfc` | `// MARK:` lines (E3) |

  The light values are CodeMirror's current defaults, so the light theme doesn't get paler (product assumption). Dark values must be ≥ 4.5:1 against `--card` (`#1c1917`), and the heading colour must differ from `--primary` (playback highlights), `--ai-change` (change marks) and the comment colour. The implementer may tune any dark value within these constraints and records the final values here. *Final (implementation): the heading colour is fuchsia (`#a21caf` / `#f0abfc`), not violet. The violet planned at first was too close to white and to the indigo `--code-local` in dark.*
  Plain variable uses (`tags.variableName`) have no colour in CodeMirror's default style and are already drawn in `--foreground`, the lightest text colour. They need no change.
- **E2. One HighlightStyle replaces the default.** `basicSetup` installs `defaultHighlightStyle` as a *fallback*. A new `streuselHighlightStyle` = `HighlightStyle.define(defaultHighlightStyle.specs` with the comment, definition and local entries replaced by `var(--code-*)` colours`)`, installed with `syntaxHighlighting(streuselHighlightStyle)`. This disables the fallback by design. Every other token keeps its exact default spec (product: other tokens unchanged). Comments stay distinct from code by colour and gain `fontStyle: 'italic'`.
- **E3. MARK headings are line decorations from the syntax tree.** `findMarkHeadings(state): { line, from, to, name }[]` is a pure function. It is a heading when:
  - the line matches `^\s*\/\/\s*MARK:\s*(\S.*)$`;
  - the syntax tree has a `LineComment` node starting at the `//`, which excludes strings, template literals and block comments;
  - nothing but whitespace precedes it on the line, which excludes trailing comments.

  `name` is trimmed and cut to 24 characters. A `ViewPlugin` decorates matching lines with `Decoration.line({ class: 'cm-markHeading' })`, recomputed on `docChanged` or a syntax-tree change, so a heading edited out of the pattern loses its styling in the same update (AC 14). Theme: `.cm-markHeading, .cm-markHeading *` gets `color: var(--code-heading); font-weight: bold`. The scoped selector outranks the highlighter's single-class rule. Playback highlights and change marks are backgrounds, so they still show.
- **E4. The sticky line is an overlay, not a widget.** A `ViewPlugin` (`stickyDefinition()`):
  - **What it reads.** On scroll, viewport change or doc change, it takes the doc position at the scroller's visible top (`view.lineBlockAtHeight(scrollTop − documentPadding.top)`). It finds the outermost statement containing that position: the direct child of the tree's top node (`Script`) that covers it. If that statement spans more than one line *and* its first line's top is above the visible top, it shows the overlay. Otherwise the overlay is hidden.
  - **Rendering.** The overlay is a `div.cm-stickyDefinition` with `aria-hidden="true"`, absolutely positioned at the top of `view.dom`. It has the gutter's width with the line number, then the first line's text rendered with `highlightTree` from `@lezer/highlight` and `streuselHighlightStyle`, so it uses the same colours even when that line isn't in CodeMirror's rendered viewport.
  - **Layout and styles.** One line, `white-space: pre; overflow: hidden; text-overflow: ellipsis`. Background `color-mix(var(--foreground) 4%, var(--card))`, and a bottom border of `var(--border)`. A `// MARK:` line gets heading styling here too.
  - **Clicking it.** `mousedown` → `preventDefault` (no focus or selection change), then `view.dispatch({ effects: EditorView.scrollIntoView(lineStart, { y: 'start' }) })`. Scroll effects don't change the doc, history or selection. The overlay is not selectable (`user-select: none`).
  - **Measuring.** Reads go in `requestMeasure` and writes are batched, so scrolling doesn't force layout per frame.
- **E5. A Streusel minimap instead of a package.** `@replit/codemirror-minimap` scrolls its own canvas for long files, so section labels would have to track a moving canvas, and it adds a dependency. Ours is a **proportional overview** in which the whole file always fits the editor's height. A `ViewPlugin` (`minimap()`) appends `div.cm-minimap` (width 88 px, `aria-hidden="true"`, not focusable) to `view.dom`, and the scroller gets matching `margin-right` through a class on `view.dom`. Each layer:
  - **Canvas.** One canvas sized to device pixels. Each doc line becomes a row of height `H / lines` (capped at 3 px per line, so short files don't stretch). Token runs are drawn as blocks in their highlight colours. Colours are resolved once per theme from the CSS variables through `getComputedStyle`, so they follow the theme. Blocks are drawn by character columns, scaled so 120 columns fill the width. Redraws are coalesced with `requestAnimationFrame` after doc, theme or size changes.
  - **Viewport box.** A `div` spanning the visible doc lines (from `view.viewportLineBlocks`, clipped to the scroller's visible rect), with a translucent `var(--foreground)` fill.
  - **Labels.** These are HTML, rendered as text (`textContent`), in the heading colour at 11 px bold, one per `findMarkHeadings` result at its line's y. `layoutLabels(ys, labelHeight, height)` is pure: it pushes overlapping labels down, then up from the bottom edge. Clicking a label scrolls its heading line to the top.
  - **Pointer.** `pointerdown` on the minimap scrolls so the clicked line is centred. Dragging (with pointer capture) keeps scrolling. `preventDefault` stops focus and selection changes.
  - **Phone width.** A `Compartment` in `CodeEditor` holds the minimap. A new `minimap` prop (default `true`) is set by `PatternPanel` from `useIsDesktop()`, so at < 768 px the extension is removed and the editor takes the full width.
- **E6. Line wrapping stays on.** Minimap rows are *document* lines, which is proportional enough for an overview. The sticky line shows only the statement's first doc line, never its wrapped continuation.
- **E7. No evaluation anywhere.** All four features read `EditorState` text and the Lezer tree only. The parent bundle gains no Strudel import, no `eval` and no `Function`.

## Subtasks (narrow → wide)

| # | Subtask | Likely files |
|---|---|---|
| 1 | **Tokens and highlight style** (E1, E2) | `apps/web/src/index.css`, `features/editor/highlight-style.ts` (new), `CodeEditor.tsx`, `apps/web/package.json` (`@lezer/highlight` 1.2.5) |
| 2 | **MARK headings** (E3) | `features/editor/mark-headings.ts` (new) |
| 3 | **Sticky definition line** (E4) | `features/editor/sticky-definition.ts` (new) |
| 4 | **Minimap** (E5) and the `minimap` prop | `features/editor/minimap.ts` (new), `CodeEditor.tsx`, `PatternPanel.tsx` |
| 5 | **Tests** | see Test plan |
| 6 | **Docs**: architecture mention (editor overlays read the syntax tree only), durable spec status → Implemented, create-workspace pointer | `docs/system-docs/engineering/architecture.md`, `docs/product-docs/features/create-editor-navigation/README.md`, `docs/product-docs/features/create-workspace/README.md` |

All of this fits in one implementation PR: the extensions are small and independent, and each has its own test file.

## Must be preserved

- **No evaluator in the parent** (architecture § Running untrusted code). `sandbox.spec.ts` passes unchanged.
- **The editor's contracts.** None of the new features dispatches doc or selection changes or adds history: the `EditorHandle` API, insert, AI streaming and read-only compartment, slider gestures (#68/#109), playback highlights (#97, including playlist-row cells), change marks (#180), hover docs (#178), the find widget and the active line (#181). The overlays must not cover the find widget (top) or hover cards (z-order: cards above overlays).
- **Dirty state and URL behaviour** are unchanged. No browser storage is added.
- **The AI key, uploads and sandbox** are untouched.

## Logging and alerting

There's no new server-side failure. In the browser, the minimap guards a missing 2D canvas context (jsdom or blocked canvas) by drawing no blocks while keeping labels and the viewport box. It logs one `console.warn('minimap: no canvas context')` per editor, with no code or names. Nothing else is logged, and no alerting is needed.

## Success criteria

The durable spec's AC 1–14, plus:

- `pnpm --filter @streusel/web typecheck`, `lint`, `test` and `build` pass, and `ci-ok` is green.
- No new runtime dependency other than the direct pin of `@lezer/highlight` (already in the lockfile).

## Test plan

- **Unit (Vitest):**
  - `highlight-style.test.ts`: every non-overridden default spec is kept. A **contrast test** parses `index.css` and asserts ≥ 4.5:1 for each `--code-*` token against `--card` in both themes. Dark comment and definition colours are lighter (higher luminance) than CodeMirror's defaults. The light values equal the defaults. The heading colour differs from `--primary`, `--ai-change` and `--code-comment`.
  - `mark-headings.test.ts`: positives, plus the negatives from AC 10 (no name, no colon, block comment, string, template string, trailing comment). The 24-character cut. A line decoration is added and removed as the line is edited.
  - `sticky-definition.test.ts`: the pure `stickyStatementAt(state, pos)` returns the outermost multi-line statement, `null` between statements, and `null` for single-line statements and nested-only blocks.
  - `minimap.test.ts`: `layoutLabels` (no overlap, stays inside the bounds) and the line↔y mapping. The plugin mounts in jsdom without a canvas and renders labels as text.
  - `code-editor.test.tsx`: the `minimap={false}` prop removes `.cm-minimap`.
- **E2E (Playwright, production build):** `apps/web/e2e/editor-navigation.spec.ts` (new), using a ~500-line generated track with three `// MARK:` headings:
  - computed colours and contrast for a comment and a definition in dark (`colorScheme: 'dark'`) and light;
  - a MARK line is bold in the heading colour, and loses it after the colon is deleted;
  - scrolling into a long `const` pins its first line, which is unpinned when its real line is visible;
  - clicking the pin scrolls without changing the selection or dirty state;
  - the minimap shows three readable labels, and clicking one scrolls its heading to the top;
  - dragging the viewport box scrolls;
  - at 390 px width there is no minimap;
  - typing stays responsive: 200 characters typed into the 500-line file in under ~2 s.

  Existing specs (`visuals`, `hover-docs`, `transport`, `workspace`, `sandbox`) must pass unchanged.
- **Commands:**
  ```sh
  pnpm --filter @streusel/web typecheck && pnpm --filter @streusel/web lint
  pnpm --filter @streusel/web test
  pnpm --filter @streusel/web build && pnpm --filter @streusel/web exec playwright test
  ```
  No Python is touched.

## Migration

None needed. No schema, API or stored data changes.

## Branches and PRs

| Branch | PR | Contents | Status |
|---|---|---|---|
| `docs/197-create-editor-navigation-product-brief` | #198 | Product doc and brief | merged |
| `docs/197-create-editor-navigation-task-brief` | this PR | This task brief | open |
| `enhancement/197-create-editor-navigation` | implementation PR | Subtasks 1–6; closes the Issue | expected |
