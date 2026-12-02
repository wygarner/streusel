# Create editor: readable colours, a pinned definition line and a minimap

**Issues:** [#197](https://github.com/wygarner/streusel/issues/197), [#202](https://github.com/wygarner/streusel/issues/202) (keyword and number colours), [#204](https://github.com/wygarner/streusel/issues/204) (string and `true`/`null` colours)  
**Status:** Implemented (#197). Product brief: [tasks/create-editor-navigation/product-brief.md](../../../../tasks/create-editor-navigation/product-brief.md), task brief: [tasks/create-editor-navigation/task-brief.md](../../../../tasks/create-editor-navigation/task-brief.md)  
**Builds on:** [Create workspace](../create-workspace/README.md) (#46), [Playback highlighting](../playback-highlighting/README.md) (#97), [Code standard](../code-standard/README.md) (#68), the active-line highlight (#181)

## User problem and outcome

Tracks in Create are getting long. An arranged track is about 500 lines, made of a few large blocks: instrument clips, the arrangement, the mix. Three things make such a file hard to work with:

- **Comments and variable names are hard to read.** The editor uses CodeMirror's default colours. On Streusel's dark editor background, comments (dark brown) and variable names (dark blue and teal) have little contrast, yet they are the words that explain the track.
- **Scrolling loses context.** In the middle of a 40-line definition, nothing on screen says which definition it is.
- **There is no overview.** The only way to find the arrangement or the mix is to scroll and read.

**Outcome:** comments and names are easy to read; `// MARK:` section headings stand out in the code; the definition being read stays named at the top of the editor; and a minimap on the right shows the whole file, with its section headings readable at a glance, and scrolls to any part of it.

## Target user

The person arranging or studying a long track in Create, whether they wrote it, the Create agent wrote it, or it was imported.

## Product behavior

### 1. Readable comments and variable names

- **Comments** and **variable names** are drawn in clearly lighter colours than today in the dark theme. They must reach at least **4.5:1 contrast** with the editor background.
- "Variable names" means where a name is defined (`const bassClips = …`) and where it is used (`bassClips`). Property names (`drums.kick`) keep their current colour. *(Assumption.)*
- **Keywords and numbers** (`const`, `=>`, `0.5`; added 2026-12-02, #202) follow the same rule: lighter in the dark theme, at least 4.5:1 against the editor background, and distinct from the heading, playback-highlight and change-mark colours. The light theme keeps its current colours.
- **Strings, template strings and `true`/`false`/`null`** (#204) follow the same rule in the dark theme. The light theme keeps its current colours. CodeMirror's light default for template strings is about 4.4:1 and stays as it is.
- **Light theme:** comments and names stay readable too, at least 4.5:1. They don't become paler than they are now. *(Assumption: the request came from the dark theme.)*
- Comments stay visually quieter than code: lighter in colour, but still distinct from it (for example, still italic or a muted tone). They must never look like code.
- These colours don't change playback highlights (#97), change marks (#180), the active line (#181) or the selection, and those stay visible over the new colours.

### 2. MARK section headings

*Decided 2026-12-02 (Wyatt): headings use an explicit `MARK:` marker, not a capitals rule.*

- A **section heading** is a line comment of the form `// MARK: <name>`, for example `// MARK: CLIPS`, `// MARK: PLAYLIST` or `// MARK: LANES`.
  - `MARK:` is written in capitals with a colon, and spaces around it are allowed. Only `//` line comments count. Block comments, `MARK` inside strings and comments placed after code on the same line do not. *(Assumption.)*
  - The **name** is the text after `MARK:`, trimmed and cut to 24 characters. A `// MARK:` with no name is not a heading.
  - Headings are found from the editor's text only. Nothing is evaluated.
- **In the editor**, the whole heading line is drawn **bold** in a **distinct heading colour**, different from comments, code tokens, playback highlights and change marks. It must reach at least 4.5:1 contrast in both themes.
- The heading is still an ordinary comment. Typing, copying, undo and playback treat it like any other comment, and it means nothing to Strudel.
- If a heading is edited so it no longer matches (for example `MARK` without the colon), its styling and minimap label go away at once.

### 3. Pinned definition line ("sticky scroll")

- When the top of the editor's visible area falls **inside a top-level statement that spans several lines**, the statement's **first line is pinned** to the top of the editor. Example: halfway through `const bassClips = {`, that line stays visible.
- **One level only:** the outermost statement. Nested blocks (an object inside a call, for example) are not pinned as well. *(Assumption: keeps the pinned area to one line.)*
- The pinned line looks like the code, with the same syntax colours and line number, on a slightly different background and with a thin bottom edge so it reads as an overlay.
- It disappears when the statement's real first line is visible, or when the top of the view is between statements.
- **Clicking the pinned line** scrolls so that line is at the top. It doesn't move the cursor or change the selection. *(Assumption.)*
- It is display-only: it can't be edited or selected, it isn't announced twice by screen readers, and it never changes the document, undo history or unsaved state.
- With line wrapping (which Create uses), the pinned line shows only the statement's first line, cut off with an ellipsis if it is wider than the editor.

### 4. Minimap with section headings

- A narrow **minimap** runs down the right edge of the editor. It shows the whole file in miniature, in the same syntax colours.
- The part currently on screen is shown as a **shaded viewport box**.
- **Clicking** the minimap scrolls there. **Dragging** the viewport box scrolls continuously. The minimap never moves the cursor or edits anything.
- **Section headings:** each `// MARK:` heading (§2) appears on the minimap as a **readable label** at its place in the file, at normal text size, legible without zooming, in the heading colour.
  - The label is the heading's name, shown as text.
  - Labels that would overlap are moved apart or merged so each stays readable.
  - Clicking a label scrolls its heading to the top of the editor.
- **When it shows:** whenever the editor is wider than a phone. It is hidden at phone width, where the editor needs every column. There's no setting in this version. *(Assumption.)*
- The minimap takes width from the editor, not from the side panel. Line wrapping adjusts to the narrower text area.
- **Accessibility:** the minimap is a pointer convenience. Keyboard and screen-reader users already have the editor's own navigation. Section headings are reachable through CodeMirror's search. The minimap is hidden from screen readers and is not a tab stop. *(Assumption; engineering may propose a keyboard-reachable heading list as later work.)*

### Playlist rows during playback (no app change)

Tracks in the FL-style playlist layout (discussed 2026-12-02, not yet part of the code standard) write each playlist row as a Strudel string, one step per bar. The layout plays a silent marker from each row, so the existing playback highlighting (#97) lights the current bar's cell in every lane that is playing. This was checked headlessly: in each bar, exactly the playing lanes' cells are marked. The editor needs no change for it, and this feature must not break it.

## Non-goals

- Nested sticky lines (more than one pinned level).
- Showing playback highlights, change marks, search results or errors on the minimap.
- Settings to turn the minimap or sticky line off, or to change colours.
- A full theme redesign or new colours for other token types.
- Folding, outline panels or a heading list in the side panel.
- Making the FL-style playlist layout part of the code standard. That is a separate decision.

## Privacy and security

Nothing new crosses any boundary. All three features read the editor's own text in the parent app and never run code. Section headings are read as plain text and shown as text. Nothing is logged, stored or sent to the local API or the player. The player sandbox, AI key handling and audio deletion are unaffected.

## Acceptance criteria

1. In the dark theme, comment text and variable names (definitions and uses) are visibly lighter than before and reach at least 4.5:1 contrast with the editor background. In the light theme they reach at least 4.5:1 and are not paler than before.
2. Property names keep their previous colour. Keywords, numbers (#202), strings, template strings, `true`, `false` and `null` (#204) are lighter in the dark theme and reach at least 4.5:1, with their light-theme colours unchanged. Comments stay distinguishable from code.
3. Playback highlights, change marks, the active line and the selection stay visible on comments and names.
4. Scrolling so the top of the view is inside a multi-line top-level statement pins that statement's first line at the top. It is unpinned when the real line is visible or the view top is between statements.
5. Only the outermost statement is pinned. A long first line is cut with an ellipsis, not wrapped.
6. Clicking the pinned line scrolls its statement into view without changing the cursor, selection, document, undo history or unsaved state.
7. The pinned line is not editable, not selectable, and not announced twice by screen readers.
8. At desktop and tablet widths, a minimap on the right shows the whole file and a viewport box. Clicking scrolls there, and dragging the box scrolls continuously.
9. Each `// MARK: <name>` line shows its name as a readable label on the minimap. Clicking it scrolls the heading to the top. In a file with `// MARK: CLIPS`, `// MARK: PLAYLIST` and `// MARK: LANES`, all three labels are readable at once.
10. Heading text is never evaluated and is rendered as text, at most 24 characters. `// MARK:` with no name, `MARK` without a colon, block comments, strings and trailing comments after code are not headings.
11. At phone width there is no minimap and the editor uses the full width.
12. Typing, sliders (#68), hover docs (#178), change marks (#180) and playback highlighting (#97) behave as before. That includes highlighted cells in the playlist rows of the reference playlist-layout track while it plays.
13. A 500-line track scrolls and types without visible lag with the minimap and sticky line on.
14. `// MARK:` heading lines are bold, in a heading colour distinct from comments, code, playback highlights and change marks, at ≥ 4.5:1 contrast in both themes. Editing a heading so it no longer matches removes the styling immediately.

## Open product decisions

- **"Lighter" in the light theme.** The assumption is that the request is about the dark theme, and light-theme colours only need to stay readable.
- **Should the code standard and the Create agent write `// MARK:` headings** so every new track gets minimap labels? That would follow on from this feature.
