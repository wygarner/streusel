# Create editor: readable colours, a pinned definition line and a minimap

**Issues:** [#197](https://github.com/wygarner/streusel/issues/197), [#202](https://github.com/wygarner/streusel/issues/202) (keyword and number colours), [#204](https://github.com/wygarner/streusel/issues/204) (string and `true`/`null` colours), [#206](https://github.com/wygarner/streusel/issues/206) (code navigation, §5–§8), [#213](https://github.com/wygarner/streusel/issues/213) (playlist step cards, §9), [#219](https://github.com/wygarner/streusel/issues/219) (lane card controls, §10)  
**Status:** Implemented (#197, #202, #204, #206, #213, #219). §10 product brief [tasks/lane-card-controls/product-brief.md](../../../../tasks/lane-card-controls/product-brief.md). §9 product brief [tasks/create-playlist-step-cards/product-brief.md](../../../../tasks/create-playlist-step-cards/product-brief.md). §5–§8 product brief [tasks/create-editor-code-navigation/product-brief.md](../../../../tasks/create-editor-code-navigation/product-brief.md). Product brief: [tasks/create-editor-navigation/product-brief.md](../../../../tasks/create-editor-navigation/product-brief.md), task brief: [tasks/create-editor-navigation/task-brief.md](../../../../tasks/create-editor-navigation/task-brief.md)  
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
- "Variable names" means where a name is defined (`const bassClips = …`) and where it is used (`bassClips`). Property names used after a dot (`drums.kick`, `.lpf`) keep their current colour. *(Assumption.)*
- **Object keys** (`kick:`, `color:`, `clips:`; added 2026-12-02) follow the same rule: lighter in the dark theme (a quiet light grey), at least 4.5:1, with the light theme unchanged.
- **The text cursor** uses the text colour, so it is light in the dark theme and dark in the light theme (added 2026-12-02).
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
- **Collapsing a section (ad-hoc, 2026-12-03, Wyatt).** Each heading's section can be collapsed and expanded, like a block of code. The user uses the fold arrow in the gutter beside the heading, or Ctrl+Shift+[ and Ctrl+Shift+] (Cmd+Alt+[ and Cmd+Alt+] on Mac) with the caret on the heading line.
  - A section runs from the line after its heading to the last code line before the next heading, or to the end of the file. Blank and comment-only lines just before the next heading stay visible, so a ruler comment above a heading doesn't collapse with the section before it. A heading with nothing under it has no fold arrow.
  - A collapsed section shows the heading and a `…` marker; clicking the marker expands it. Collapsing the PLAYLIST section also hides the playlist section's bar header and scrollbars.
  - Moving the caret into a collapsed section, for example by find, go to definition or a lane jump, expands it.
  - Collapsing is view state only. It never changes the code, the undo history or the unsaved state, and it isn't remembered after the track is reopened.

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

### 5. The minimap replaces the scrollbar (#206)

- While the minimap is shown, the editor has **no scrollbar**. The minimap's viewport box is the scroll indicator and control. Wheel, trackpad, keyboard, Page Up/Down and touch scrolling are unchanged.
- At phone width, where there is no minimap, the native scrollbar stays. *(Assumption: otherwise nothing would show the position.)*

### 6. Variables behave like VS Code (#206)

A **variable** is a name the file defines: `const`/`let`/`var` names (including names inside destructuring), function names and function parameters. A **reference** is a use of that name that resolves to it, following JavaScript's scopes. For example, `x` in `x => x.add(…)` refers to the parameter, not to a top-level `x`.

- **Hover:** resting the pointer on a variable, at its definition or at a reference, shows a card. The card shows the definition's statement, from its first line, in the editor's syntax colours, with its line number. At most 8 lines are shown, followed by "…" when the statement is longer. The card has a **Go to definition** button, which works like Cmd/Ctrl+click (Go Back returns to the hovered name), next to a "Cmd/Ctrl+click or F12" hint with the platform's key (button added 2026-12-02). Hovering the definition itself also shows the card.
  - A name the file defines **wins over Strudel's hover docs** (#178). A user `const chords` shows its definition, not docs. Strudel function names the file doesn't define still show docs as before.
  - The hover card follows the existing **Hover docs** toggle. With it off, neither kind of card appears on hover. *(Assumption: one toggle for "cards on hover".)*
- **Go to definition:** **Cmd/Ctrl+click** a reference, or press **F12** with the cursor on it. This moves the cursor to the definition's name and selects it, and scrolls it into view. Holding Cmd/Ctrl while pointing at a variable underlines it and shows a pointer cursor, as in VS Code. Clicking a definition itself does nothing extra.
- **Occurrence highlight:** while the cursor is on a variable, the definition and every reference that resolves to it get a subtle background highlight. It disappears when the cursor moves off.
- **Go back:** VS Code's keys, **Ctrl+-** on Mac and **Alt+←** on Windows/Linux, return the cursor to where it was before the last go-to-definition. Up to 20 places are remembered, in memory only. While the editor has focus, these keys never trigger the browser's own Back or zoom. If one can't be captured reliably, engineering picks a non-conflicting key and records it here. That is not a product decision. *(Assumption: VS Code's "Go Back".)*
- **Never changes the code:** nothing here edits the document, adds undo history or marks the track unsaved. Moving the cursor is the only effect.
- Names are resolved from the syntax tree. **Nothing is evaluated.** Names Strudel provides (`s`, `note`, `stack`) and properties (`.lpf`, `drums.kick`) are not variables.

### 7. Definition labels on the minimap (#206)

- Every **top-level** definition gets a label on the minimap at its line: `const` and `let` names, including each name in a top-level destructuring, and function declarations. Examples are `kick`, `bassClips`, `bars1to28` and `solo`.
- Definition labels are **smaller and not bold**, in the definition colour, so they are visibly secondary to `// MARK:` labels.
- **Definition labels never move away from their line.** MARK labels are placed first, laid out as in §4. A definition label that would overlap a label already placed is **hidden** (decided: Wyatt, 2026-12-02). Earlier lines are placed first.
- **Hovering the minimap** shows a small tooltip with the name of the top-level definition (or MARK section) at the pointed line, so hidden labels can still be found.
- Clicking a definition label scrolls its line to the top, as MARK labels do. Labels are text, cut to 24 characters.

### 8. Jump from a playlist lane to its clip (#206)

This works with the playlist layout (see below). A **lanes table** is a top-level object whose entries look like `name: { …, clips: … }`. A **playlist page** is any object whose properties have string values. In a playlist page, a property name that matches a lanes-table entry (`kick:` in `bars1to28`) is a **lane name**.

- **Cmd/Ctrl+click or F12 on a lane name goes straight to the clip that plays it** (decided: Wyatt, 2026-12-02):
  - if the entry's `clips` is a variable (`clips: bassClips`), it goes to that variable's definition (`const bassClips`);
  - if `clips` is an object with exactly one value that is a variable (`clips: { x: kick }`), it goes to that variable's definition (`const kick`);
  - otherwise (several clips listed inline, such as `{ s: snareBuild, t: tomFill }`), it goes to the lanes-table entry itself, where each clip can be Cmd/Ctrl+clicked.
- **Hovering a lane name** shows the same card as a variable hover, for its target. *(#219 replaces this with the lane card: see §10.)*
- Holding Cmd/Ctrl underlines lane names like variables. Lane names in the lanes table itself (`kick: { color, clips }`) are not lane names. Their clips are ordinary references.
- If no lanes table matches, the property is plain text, as today.

### 9. Hover a step letter to browse the lane's clips (#213)

In a playlist page (§8), each lane's row is a string of **steps**, one per bar: `fills: "- - s t"`. A **step letter** is a word in that string that is a key of the lane's clips (`s` and `t` above, resolved through the lanes table as in §8). Rests and mini-notation symbols (`-`, `.`, `~`, `*`, `[ ]`, `< >`, numbers after `*`) are not step letters. Hovering anywhere on a multi-character key (`ab`) counts as hovering that key. *(Assumption.)*

- **Hover:** resting the pointer on a step letter shows a **lane card**. It lists the lane's clips, one row per clip, in source order: the key (`s`), the clip's name (`snareBuild`) and its line number. The hovered letter's row is marked as current.
  - When `clips` is a variable (`clips: bassClips`), the card lists the entries of that variable's object (`const bassClips = { i: …, j: … }`). If that variable isn't an object literal, the card shows its definition card (§6) instead. *(Assumption.)*
  - A clip whose value is not a plain name (`x: s("bd*4")` written inline) is listed by its key, with the first line of its code instead of a name.
  - A letter that isn't a key of the lane's clips gets no card, the same as plain text in a string today. *(Assumption.)*
- **Drill in:** choosing a clip row (click, or Enter on the focused row) replaces the list with that **clip's definition**, shown like a definition card (§6: syntax colours, line number, at most 8 lines then "…", Go to definition button).
  - Below the definition, the card lists the **instruments** the clip uses: the file-defined names (§6 variables) referenced in that definition, in order of first use, each once. In `const snareBuild = drums.snare.struct("x*4")`, that is `drums`.
  - Choosing an instrument shows **its** definition the same way, with its own list of names it uses. The user can keep drilling while there are names to follow.
  - Names Strudel provides (`s`, `note`, `stack`) and properties (`.snare`) are not listed, matching §6.
- **Breadcrumb and back:** the card's header shows the path, for example `fills › snareBuild › drums`. A **Back** button (and Backspace or Alt+← while the card has focus) goes up one level; clicking a breadcrumb jumps to that level. A name already on the path is shown but can't be chosen again, so cycles end. *(Assumption.)*
- **Staying open:** the card stays open while the pointer moves from the step letter into the card, and while the pointer or keyboard focus is in it. It closes when the pointer leaves both for a moment, on Escape, or when the user types or scrolls the editor. Each new hover starts at the lane list. *(Assumption.)*
- **Go to definition** from any level jumps to that definition, as in §6, and Go Back returns to the hovered letter.
- **Cmd/Ctrl+click or F12 on a step letter** goes to that letter's clip definition, like a lane name in §8. *(Assumption: consistent with §8.)*
- **Hover docs toggle:** the lane card follows the same toggle as other hover cards (§6).
- **Unchanged:** hovering the lane name (`fills:`) still shows the §8 card *(#219 changes this: see §10)*. Playback highlighting of the row's cells (below) keeps working.
- **Never changes the code** and **nothing is evaluated**: everything comes from the editor's text and syntax tree, as in §6–§8. *(#219 changes this: see §10.)*

### 10. Edit, slide, audition and loop from the lane card (#219)

The lane card (§9) gets controls, so the user can work on a clip without leaving the playlist row. Everything in §9 still applies, except where this section says otherwise.

**Hovering a lane name opens the lane card**

- Hovering a lane name in a playlist page (`kick:`, `clap:`, `hats:` in `bars1to28`) shows the **same lane card** as hovering one of that lane's step letters. It replaces the §8 variable-style card for lane names. *(Decision, operator 2026-12-03.)*
- It opens at the lane list. **No row is marked current**, because no step was hovered. *(Assumption.)*
- Everything else is the same as a step letter's card: drilling in, breadcrumb and Back, staying open, the §10 controls, and the Hover docs toggle.
- Where a step letter would get no lane card, the lane name keeps its §8 card. That is when the lane's `clips` is a variable that isn't an object literal, or a single value that isn't an object. *(Assumption, consistent with §9.)*
- **Unchanged:** Cmd/Ctrl+click and F12 on a lane name still go to the clip, as in §8. Lane names inside the lanes table itself (`kick: { color, clips }`) are not lane names and get no lane card.


**Editing**

*Changed 2026-12-03 (operator, ad-hoc): edits in the card are a **draft** until Save. This replaces "typing in the card changes the document at once".*

- At a clip or instrument level, the definition in the card is **editable code**, edited **inline in the card**. Typing there doesn't change the file, and the editor doesn't scroll or move to the definition's place in the file.
- **Save** under the code (or Cmd/Ctrl+S in the code) writes the card's code into the file as **one undo step** in the editor's history. The track becomes unsaved, and change marks follow as for any edit. The editor stays where it is, and the card stays open. Save is disabled until there are changes, and while an AI change streams.
- While there are unsaved changes, the card says **Unsaved changes** and:
  - Cmd/Ctrl+Z and redo in the card undo and redo the draft (the card has its own history until Save);
  - the card **stays open** when the pointer leaves, the editor scrolls, the user clicks elsewhere, or another step is hovered;
  - **Back, the breadcrumb, the Uses list and Go to definition are disabled** until the user saves or discards *(engineering's assumption: it keeps a draft from being lost by moving to another level)*;
  - **Escape** or **Discard** drops the draft and closes the card;
  - typing in the editor itself still closes the card and drops the draft.
- Play (an audition) and slider drags in the card use the **draft**: the clip plays with the card's unsaved code, and a slider dragged in the card changes the sound and the card's code, not the file, until Save. Playback highlights in the card show only while it matches the file.
- The card shows the **whole definition** while editing, scrolling inside the card when it is long. The §9 cap of 8 lines then "…" no longer applies here. *(Assumption.)*
- **Typing in the card doesn't close it.** Typing in the editor itself still closes it, as in §9. Escape still closes the card, and focus returns to the step letter. *(Assumption.)*
- After a save, the card's list of names the definition uses, and the lane list, follow the new text. If an edit removes the clip (the lanes entry or the step key no longer resolves), the card shows that the clip is gone and offers Back to the lane list. *(Assumption.)*
- Edits don't change what is already playing, in the track or in an audition. As everywhere in Create, the next Play, Update or Resume uses them.
- While an AI change streams into the editor, the card's code is read-only, as the slider controls are disabled today (#68). *(Assumption.)*

**Sliders**

- A `slider(...)` in the shown definition appears in the card as the same draggable control as in the editor (#68).
- Dragging it rewrites the number in the code (one undo step per drag, as in the editor). If that slider is part of what is playing, the track or an audition, the sound changes while it plays, without restarting.
- Sliders show in the card under the same conditions as in the editor. Whatever the editor would show for that code, the card shows too, and nothing else.

**Auditioning a clip (Play and Pause)**

- At the lane list, each clip row has a **Play** button. *(Changed 2026-12-04, operator:)* the card's header has a Play button **at every level**. It plays the clip the path started from, so at an instrument it auditions that instrument's clip. At the lane list it plays the hovered letter's clip, or the lane's first clip on a lane name's card. It plays **that clip alone**: the clip's code from the editor's current text, with the file's tempo and the instruments and other names it uses, but not the arrangement, other lanes or the rest of the track. This is an **audition**. *(Decision, operator 2026-12-03: the clip alone, not the track's transport.)*
- One sound at a time, as today. Starting an audition **stops the track** if it is playing or paused, as a sound preview does today (the position goes back to bar 1 or the looped section's start). Starting the track's Play stops an audition. Starting another clip's audition replaces the current one. *(Assumption: consistent with sound previews.)*
- While a clip plays, its Play button becomes **Pause**. Pause holds the audition, and Play then **continues from where it paused**, using the clip's current code, edits included. *(Assumption.)*
- **Length of one pass:** one step of the playlist, which is one bar (one cycle). *(Assumption: the playlist layout's one-step-per-bar rule.)*
- **Instruments** (the names a clip uses) can't be auditioned on their own. Only clips can. *(Assumption.)*
- **Closing the card stops the audition**, including on pointer leave, Escape, typing in the editor or scrolling the editor. The card doesn't close because the pointer leaves while a clip is playing and the card has focus. *(Assumption.)*
- Create's status shows that a clip is playing and names it, for example **Playing clip snareBuild**. The seek bar shows the track as stopped. *(Assumption.)*
- **Errors:** if the clip's code has an error, nothing plays and the error shows in the card as text, as Create's player errors are shown today.
- Where Create's Play is disabled (for example, before the player is ready or while Keys records), the card's Play is disabled too, for the same reason.
- Playback highlighting (#97) marks the auditioned clip's code in the editor and in the card, where that text can be mapped. *(Assumption. Nice to have, not required.)*

**Loop**

- The card has a **Loop** toggle that applies to auditions. When it is on, the audition repeats until Pause, Stop or the card closes. When it is off, the audition plays one pass and then stops by itself. *(Decision, operator 2026-12-03: loop applies to the auditioned clip.)*
- It is **off by default**. Its state is kept while Create is open, across lane cards, and is not saved. *(Assumption.)*
- Turning it on or off during an audition takes effect at the end of the current pass, without a restart. *(Assumption.)*
- It is separate from the seek bar's **Loop section** (#176), and neither changes the other.

**Accessibility**

- Play/Pause and Loop are buttons with names that include the clip ("Play snareBuild"). Loop exposes its pressed state. Starting, pausing and ending an audition are each announced once.
- The code area and its sliders can be reached from the keyboard once the card has focus. Tab leaves the code area instead of inserting a tab. *(Assumption.)*
- The rest of the card's keyboard rules (§9) still hold. Backspace and Alt+← go Back only when focus is not in the code area.

### Playlist rows during playback (no app change)

Tracks in the FL-style playlist layout (discussed 2026-12-02, not yet part of the code standard) write each playlist row as a Strudel string, one step per bar. The layout plays a silent marker from each row, so the existing playback highlighting (#97) lights the current bar's cell in every lane that is playing. This was checked headlessly: in each bar, exactly the playing lanes' cells are marked. The editor needs no change for it, and this feature must not break it.

## Non-goals

- (#213) Showing which bars use each clip, and lane cards for rows outside a recognised playlist page. (Editing and auditioning from the card were non-goals for #213 and are now §10, #219.)
- (#219) Auditioning an instrument on its own, the whole lane or several clips together, soloing or muting a lane in the playing track, a loop range other than the whole clip, playing the track from the card, a tempo or volume control in the card, and storing the loop setting.
- (#206) Find all references as a list, rename symbol, peek definition inline, go to definition across files or into Strudel's own source, and a keyboard-reachable outline of definitions.

- Nested sticky lines (more than one pinned level).
- Showing playback highlights, change marks, search results or errors on the minimap.
- Settings to turn the minimap or sticky line off, or to change colours.
- A full theme redesign or new colours for other token types.
- Outline panels or a heading list in the side panel. Folding by bracket is CodeMirror's own, and MARK sections fold as described in §2.
- Remembering which sections are collapsed after a track is closed or reloaded.
- Making the FL-style playlist layout part of the code standard. That is a separate decision. The single-playlist layout and its editor section are specified in [Create editor: playlist section](../create-playlist-section/README.md) (#221).

## Privacy and security

Nothing new crosses any boundary. All three features read the editor's own text in the parent app and never run code. Section headings are read as plain text and shown as text. The lane card (§9, #213) follows the same rule: clip and instrument names and code excerpts come from the editor's syntax tree and are rendered as text, never as HTML. Nothing is logged, stored or sent to the local API or the player. The player sandbox, AI key handling and audio deletion are unaffected.

**§10 (#219) changes this for auditions.** Auditioning sends code to Create's player, so clip code now crosses into the player for this feature. The existing rules still hold:

- Only **editor text** goes to the player, and only when the user presses Play. Pattern code runs only in the opaque-origin player, never in the app.
- Nothing new goes to the local API.
- No code, names or slider values are logged or stored.
- Error text is shown as text.

Engineering decides how the clip's code is put together from the editor's text and how it reaches the player. That decision must keep the player-sandbox contract.

## Acceptance criteria

1. In the dark theme, comment text and variable names (definitions and uses) are visibly lighter than before and reach at least 4.5:1 contrast with the editor background. In the light theme they reach at least 4.5:1 and are not paler than before.
2. Property names after a dot keep their previous colour. Object keys are lighter in the dark theme (≥ 4.5:1), and the cursor is drawn in the text colour. Keywords, numbers (#202), strings, template strings, `true`, `false` and `null` (#204) are lighter in the dark theme and reach at least 4.5:1, with their light-theme colours unchanged. Comments stay distinguishable from code.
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

15. (#206) With the minimap shown, the editor has no visible scrollbar, and wheel, keyboard and minimap scrolling still work. At phone width the native scrollbar is shown.
16. Hovering a variable reference or definition shows a card with the definition's statement (≤ 8 lines, "…" if longer, syntax coloured, line number), a Go to definition button that jumps there (Go Back returns), and the go-to hint. A file-defined name shadows Strudel's hover docs, and other Strudel names still show docs. The Hover docs toggle turns both off.
17. Cmd/Ctrl+click or F12 on a reference moves the cursor to the definition's name, selected and scrolled into view. Scopes are respected (an arrow-function parameter resolves to itself). The document, undo history and unsaved state are unchanged.
18. With Cmd/Ctrl held, pointing at a variable or lane name underlines it and shows a pointer cursor.
19. With the cursor on a variable, its definition and all resolving references are highlighted, and the highlight clears when the cursor leaves.
20. Go Back (Ctrl+- on Mac, Alt+← elsewhere, without triggering browser Back or zoom) returns to the place before the last go-to-definition, remembering up to 20 places in memory only.
21. Each top-level definition has a smaller, non-bold label in the definition colour at its line. MARK labels always show, laid out as in §4. A definition label that would overlap a label already shown is hidden, and definition labels are never moved from their line.
22. Hovering the minimap shows the name of the definition or MARK section at that line. Clicking a definition label scrolls it to the top.
23. In the reference playlist track, Cmd/Ctrl+click on `kick:` in a playlist page goes to `const kick`, on `bass:` goes to `const bassClips`, and on `fills:` goes to the lanes entry `fills: { … }`. Hovering a lane name shows its target's card *(superseded by criterion 38, #219)*.
24. Nothing in §5–§8 evaluates code, logs names or code, or stores anything.

25. (#213) In the reference playlist track, hovering `s` in `fills: "- - s t"` shows a lane card listing `s → snareBuild` and `t → tomFill` with line numbers, with `s` marked current. Hovering `i` in the `bass` row lists the entries of `const bassClips`. Hovering `-`, a mini-notation symbol, or a letter that isn't one of the lane's clip keys shows no lane card.
26. Choosing a clip shows its definition (§6 card rules) and the file-defined names it uses, in order, each once, without Strudel names or properties. Choosing one of those shows its definition and its own names, and so on.
27. The breadcrumb shows the path. Back, Backspace and Alt+← go up a level, a breadcrumb jumps to its level, names already on the path can't be chosen again, and the card can be used fully by keyboard once focused.
28. The card stays open while the pointer moves into it and while it has pointer or focus, and closes on leaving, Escape, typing or scrolling. A new hover starts at the lane list.
29. Go to definition from any level jumps there and Go Back returns to the hovered letter. Cmd/Ctrl+click or F12 on a step letter goes to that clip's definition.
30. The Hover docs toggle turns lane cards off. Lane-name hover (§8, until §10's criterion 38), playback highlighting of playlist rows, and the document, undo history and unsaved state are unchanged. Nothing in §9 evaluates code, logs names or code, or stores anything.
31. (#219) In the reference playlist track, at the `snareBuild` level of the `s` lane card, typing in the card changes `const snareBuild` in the editor at once. Cmd/Ctrl+Z in the card or the editor undoes it, the track shows unsaved, and the card stays open while the user types in it. Typing in the editor, Escape or scrolling the editor still closes it.
32. A definition with `slider(...)` shows the same control in the card as in the editor. Dragging it rewrites the number as one undo step and, while that code is playing, changes the sound without a restart.
33. Play on the `s` row, or at the `snareBuild` level, plays `snareBuild` alone (its instruments at the file's tempo, without other lanes) and stops the track if it was playing. Create's status names the clip. The track's Play stops the audition, and another clip's Play replaces it.
34. Pause holds the audition, and Play continues from the held place with the current code. Closing the card stops it. A clip with an error plays nothing and shows the error as text in the card.
35. With Loop off, an audition plays one bar and stops. With Loop on, it repeats until paused or the card closes. Toggling Loop during an audition applies at the end of the pass. Loop is off at first, kept while Create is open, and independent of Loop section.
36. Play and Loop are disabled where Create's Play is disabled. The card's code is read-only while an AI change streams. Buttons are named with the clip, Loop's pressed state is exposed, and audition start, pause and end are announced once.
37. The player-sandbox end-to-end test still passes, and the app never evaluates pattern code. Only editor text reaches the player, and only after the user presses Play. Nothing in §10 logs or stores code, names or slider values. §5–§9 criteria still hold, except where §10 deliberately changes them (editing from the card, typing in the card, the lane-name card).
38. (#219) In the reference playlist track, hovering `kick:`, `clap:` or `hats:` in a playlist page shows the lane card for that lane at the lane list, with no row marked current. It has the same drill-in, controls and closing behaviour as a step letter's card. Cmd/Ctrl+click and F12 on a lane name still go to the clip (criterion 23). A lane whose clips can't be listed keeps its §8 card, and a key inside the lanes table itself shows no lane card.

## Open product decisions

- **"Lighter" in the light theme.** The assumption is that the request is about the dark theme, and light-theme colours only need to stay readable.
- **Should the code standard and the Create agent write `// MARK:` headings** so every new track gets minimap labels? That would follow on from this feature.
- **(#213) What counts as an "instrument".** The assumption is any file-defined name a clip uses, followed as deep as the user drills. If instruments should be only a specific kind of definition (for example the objects under an `// MARK: INSTRUMENTS` heading), this changes.
- **(#219) What an audition does to the track.** The assumption is that it stops the track, as a sound preview does. Pausing the track and resuming it after the audition is the alternative.
- **(#219) Whether closing the card stops the audition.** The assumption is that it does. Letting an audition keep playing after the card closes, with a way to stop it elsewhere, is the alternative.
