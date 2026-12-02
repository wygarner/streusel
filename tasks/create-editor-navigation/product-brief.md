---
title: "Create editor: lighter comments and names, MARK headings, pinned definition line, minimap"
type: enhancement
issue: 197
status: ready-for-engineering
---

# Product brief: Create editor navigation

**Source request (operator, 2026-12-02), summarized:** after converting a long track to an FL-style playlist layout, the operator asked for lighter comment and variable-name colours, the current definition's first line pinned while scrolling, a minimap on the right where section headings stand out, and playback highlighting in the playlist rows.

**Durable product doc:** [Create editor: readable colours, a pinned definition line and a minimap](../../docs/product-docs/features/create-editor-navigation/README.md). It holds the full behavior and acceptance criteria 1–14.

**Issue:** [#197](https://github.com/wygarner/streusel/issues/197)

**Relevant system docs:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code), [stack.md](../../docs/system-docs/engineering/stack.md) (plain CodeMirror, no `@strudel/codemirror`), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (playback highlighting, #97), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md).

## Problem and outcome

Long tracks (about 500 lines) are hard to read and navigate in Create's editor. Default syntax colours make comments and names low-contrast on the dark background, nothing names the definition being read, and there is no overview. Afterwards, comments and names are readable, the outer definition stays pinned at the top, and a minimap with readable section labels scrolls to any part of the file.

## Scope

- Lighter comment and variable-name colours (definitions and uses), at least 4.5:1 contrast in both themes.
- `// MARK: <name>` section headings, drawn bold in a distinct heading colour (≥ 4.5:1 in both themes).
- One pinned line: the first line of the outermost multi-line statement at the top of the view.
- A minimap on the right with a viewport box, click and drag to scroll, and readable labels for `// MARK:` headings. Hidden at phone width.

## Non-goals

Nested sticky lines; highlights, marks or errors on the minimap; settings or toggles; other theme changes; folding or outline panels; making the playlist layout part of the code standard.

## Requirements and acceptance criteria

See the [durable doc § Acceptance criteria](../../docs/product-docs/features/create-editor-navigation/README.md#acceptance-criteria). In short:

1. Comments and variable names lighter in dark (≥ 4.5:1), readable in light, other tokens unchanged.
2. The sticky line pins and unpins correctly, is one level only, and clicking it scrolls without side effects. It is display-only and not announced twice.
3. The minimap shows the whole file, click and drag scroll, `// MARK:` headings are readable labels that scroll on click, and it is hidden at phone width.
4. `// MARK:` lines are bold in a distinct heading colour, and the styling goes away when a line stops matching.
5. There are no regressions in sliders, hover docs, change marks or playback highlighting (including playlist-row cells), and a 500-line file shows no lag.

## Decisions already made

- **Playlist-row highlighting needs no app change.** The playlist layout writes rows as Strudel strings and plays a silent marker per row, so #97's existing highlighting marks the current bar's cell in each playing lane. Verified headlessly on the reference track. This brief only requires that it keeps working (criterion 12).
- All three features read editor text only. Headings are never evaluated.
- No settings in this version.
- **Section headings use `// MARK: <name>`** (Wyatt, 2026-12-02), not a capitals rule. They are bold and in their own colour in the editor, and labelled on the minimap.

## Decisions for engineering

- How to build the sticky line and minimap: a CodeMirror extension or package, or Streusel's own. This includes how "top-level statement" is found (the syntax tree is the obvious source).
- The exact colours, taken from the design tokens so both themes work.
- Label overlap handling and the minimap's width.

## Assumptions

- "Lighter" refers to the dark theme. The light theme only needs to stay readable.
- Variable names include definitions and uses. Property names are excluded.
- Only whole-line `//` comments with `MARK:` in capitals count as headings. The name is cut to 24 characters.
- Clicking the pinned line or a minimap label scrolls without moving the cursor.
- The minimap is hidden from screen readers and is not a tab stop.

## Open questions

1. Should the code standard and the Create agent write `// MARK:` headings so new tracks get them? That would be a follow-up.

## Risks

- The minimap and sticky line could slow typing in long files. Criterion 13 guards this.
- The heading colour must stay distinct from playback highlights and change marks in both themes.
- With line wrapping, minimap proportions and the sticky line's position can be fiddly.
- New overlays could cover slider widgets, hover cards or the find widget near the top or right edge.
