# Create editor: one playlist object with a scrollable, bar-aware playlist section

**Issue:** [#221](https://github.com/wygarner/streusel/issues/221)  
**Status:** Editor section (§2–§6) implemented in merged PR [#225](https://github.com/wygarner/streusel/pull/225) (`b960892`). The Create agent (§7) uses prompt v9, with eval checks 25–28, on branch `enhancement/221-playlist-agent-v9` (PR 2, closes #221). Bars line up when steps are separated by single spaces, which the agent and the editor's commands always write; extra spaces typed by hand shift only their own row. Product brief: [tasks/create-playlist-section/product-brief.md](../../../../tasks/create-playlist-section/product-brief.md), task brief: [tasks/create-playlist-section/task-brief.md](../../../../tasks/create-playlist-section/task-brief.md)
**Builds on:** [Create editor navigation](../create-editor-navigation/README.md) §2 (`// MARK:` headings), §3 (pinned definition line), §8 (lanes tables and playlist pages, #206) and §9 (step cards, #213); [Playback highlighting](../playback-highlighting/README.md) (#97); [Create agent](../create-agent/README.md) (#54)

## User problem and outcome

Arranged tracks in Create use an FL-style **playlist layout**. A lanes table says which clips each lane can play. Playlist objects hold one row per lane, written as a string with one step per bar, for example `fills: "- - s t"`. Today a track splits its arrangement over several playlist objects (`bars1to28`, `bars29to56`, …), and that causes problems:

- **The song is scattered.** No single place shows the whole arrangement. Section boundaries exist only as object names.
- **Rows wrap.** Create wraps long lines, so a 64-bar row breaks over several lines and the bars of different lanes stop lining up.
- **No bar numbers.** To find bar 37, the user has to count steps.
- **Arranging is manual text surgery.** Duplicating a chorus means editing every lane's string at the same position. Adding a lane means typing the right number of rests by hand.
- **Rows blur together.** Many similar strings of `x` and `-` are hard to tell apart.

**Outcome:** a playlist track has **one** playlist object, and the file reads top to bottom as **PLAYLIST → LANES → CLIPS → ENGINE**. In the editor, the playlist reads like a DAW arrangement:

- its rows stay on one line each and scroll sideways together;
- a sticky header names every bar and section;
- rows alternate in tint so lanes are easy to follow;
- the user can add a lane, or copy bars across all lanes and paste them, with one command.

The playlist stays ordinary, editable code.

## Target user

A person arranging a song in Create with the playlist layout, whether they write it themselves or with the Create agent.

## Product behavior

### 1. The playlist layout (track format)

*Decided 2026-12-03 (operator): this layout applies to the editor features below and to the Create agent. The [code standard](../code-standard/README.md) (#68) and imports are unchanged for now.*

A **playlist track** has these four `// MARK:` sections (editor navigation §2), in this order:

1. **`// MARK: PLAYLIST`**: exactly **one** playlist object (a playlist page as defined in editor navigation §8).
2. **`// MARK: LANES`**: the lanes table, with one entry per lane: `name: { color, clips }`.
3. **`// MARK: CLIPS`**: the named clips that lanes play, written as hoisted `function` declarations rather than `const` declarations. This lets the earlier lanes table refer to them without making the track fail when it plays.
4. **`// MARK: ENGINE`**: the code that plays the playlist through the lanes. It ends with the one expression that plays the track.

- Strudel metadata comment tags and the tempo line (`setcpm(…)`) may come before `// MARK: PLAYLIST`. *(Assumption: this keeps the code standard's header and tempo at the top.)*
- **Bars and steps:** each row in the playlist object is a string with one **step** per bar. Steps are separated by whitespace. A bracketed group (`[ … ]` or `< … >`) counts as one step. A rest is `-`. These rules are unchanged from today. *(The "bar = step" rule is today's layout, made explicit.)*
- **The `section` row** *(decided 2026-12-03)*: the playlist object may have a row keyed `section`, written first. Each of its steps is either a section name, which marks the bar where that section starts, or `-`, which continues the current section. For example: `section: "intro - - - verse - - - - - - - drop"`. The `section` row is **silent**. It is not a lane and has no entry in the lanes table, and the engine ignores it.
  - Section names are single words made of letters, digits, `-` and `_`. *(Assumption. Mini-notation symbols can't be used.)*
- **Number of bars** in the playlist = the number of steps in its longest row, including `section`.

### 2. The playlist section in the editor

The **playlist section** is the playlist object in a track that has exactly one playlist object. It runs from its `const … = {` line to its closing `}`. Everything below applies only there. The rest of the editor behaves exactly as today.

- **When it applies:** only when the file has exactly one playlist object. A track with several playlist objects (an older track, for example) gets no playlist section. The editor works as it does today there, and §8/§9 lane jumps and step cards still work. Nothing is converted automatically. *(Assumption.)*
- **No wrapping:** lines inside the playlist section **don't wrap**, even though Create wraps lines elsewhere.
- **Independent horizontal scroll:** the section's rows scroll **sideways together, as one block**. The code above and below doesn't move sideways. Vertical scrolling of the editor is unchanged.
- **Two scrollbars:** the section has a horizontal scrollbar **at its top**, under the sticky header, and **at its bottom**. Both control the same position and stay in step. Trackpad and Shift+wheel scrolling over the section also scroll it sideways.
- **Lane names stay visible:** each row's lane name (`fills:`) stays pinned at the left edge while the bars scroll sideways. *(Decided 2026-12-03, operator.)*
- **Moving the cursor** into a part of a row that is scrolled out of view (arrow keys, typing, search, go to definition, step cards) scrolls the section sideways to show it.
- **Phone width:** the section still doesn't wrap and still scrolls sideways. Hiding the top scrollbar is allowed. *(Assumption.)*

### 3. Sticky header: bar numbers and section names

- At the top of the playlist section there is a **header** with two rows:
  - **Bar numbers**, `1, 2, 3 …`, one above each bar's step. The step can be in any row.
  - **Section names** from the `section` row. Each name starts above the bar where it is set and spans until the next section starts. Bars before the first name, or a playlist with no `section` row, show no section name.
- **Columns line up.** The header's bar numbers line up with the steps of every row, and each bar's steps line up with each other across rows. This holds even when steps have different widths, such as `x` next to `ab` or `[x x]`. *(Product requirement. How the editor achieves it is an engineering decision.)*
- **Sticky:** while the user scrolls the editor vertically through the playlist section, the header stays at the top of the editor's visible area. It sits under the pinned definition line (editor navigation §3) when that is shown. It leaves when the section scrolls out of view.
- The header **scrolls sideways with the rows**. The area above the pinned lane names stays fixed.
- The header is **display-only**. It is not part of the document, can't be typed into, and isn't announced twice by screen readers. Its bar numbers are the targets for bar selection (§4).
- **The `section` row still appears as code** in the section, so it can be edited like any row. It is styled so it doesn't look like a lane. Editing it updates the header at once.
- **Playback:** playback highlighting of the current bar's cells (#97) keeps working in every row. *(Optional, and engineering's call: also marking the current bar's number in the header.)*

- **Seeking and looping** *(added 2026-12-03, operator, ad-hoc)*: the section row of the header is Create's seek strip, filled up to the playing position. The top-left corner, above the lane names, holds Loop section and the position. This replaces the seek bar above the editor; see [Create seek bar](../create-seek-bar/README.md).

### 4. Selecting, copying and pasting bars

*Decided 2026-12-03 (operator): a paste **inserts** the bars and moves later bars to the right.*

- **Selecting bars:** clicking a bar number in the header selects that **bar across all rows**, the `section` row included. Shift+click extends the selection to a range, and dragging across bar numbers selects a range. The selected bars are shaded across the whole section. Escape, or clicking in the code, clears the selection.
- **Copy:** with bars selected, **Cmd/Ctrl+C** copies them. So does **Copy bars** in the right-click menu. A copy holds every row's steps for those bars, by lane name, plus the `section` steps.
- **Paste (insert):** **Cmd/Ctrl+V** with a bar selected in the header, or **Paste bars before bar N** in the right-click menu, inserts the copied bars **before** the first selected bar (or the bar that was right-clicked), in every row. Later bars move right, so the song gets longer by the number of copied bars.
  - **Paste at end** in the menu appends the copied bars after the last bar.
  - Rows that are shorter than the paste point are padded with rests first, so each lane's bars stay in their columns.
  - A lane that exists now but wasn't in the copy gets rests in the pasted bars. A lane in the copy that no longer exists is skipped. *(Assumption.)*
  - If the copied bars include a section start, the pasted bars carry that section name. Duplicating a `chorus` therefore yields a second `chorus` start.
- **Ordinary text is unaffected:** when no bars are selected, Cmd/Ctrl+C/V and the browser's menu behave as normal text copy and paste, including inside playlist rows.
- **Right-click menu:** right-clicking a bar number or a step in a playlist row opens a **custom menu** with these entries: **Copy bars**, **Paste bars before bar N**, **Paste at end**, **Add lane** (§5). Unavailable entries (pasting with nothing copied, for example) are disabled. Right-clicking anywhere else in the editor shows the browser's normal menu.
  - The menu can be used by keyboard: the context-menu key or Shift+F10 on a selected bar or a row, then the arrow keys, Enter and Escape.
- **Each paste is one undo step.** It marks the track unsaved and doesn't play anything.
- **Clipboard scope:** copied bars only need to paste back into the same open track and editor session. Pasting bars between tracks or browser tabs isn't required. *(Assumption. Engineering decides whether the system clipboard is used.)*

### 5. Adding a lane

- **Add lane** appears in the right-click menu and as a control in the sticky header (for example `+ Lane`). It asks for a **lane name**.
  - The name must be a valid lowerCamelCase name not already used as a lane. Invalid or duplicate names are rejected with a short message.
- The editor then makes **one edit, one undo step**:
  - It adds a row `name: "- - - …"` to the playlist object with **one rest per existing bar**. The row goes after the lane that was right-clicked, or at the end when added from the header.
  - It adds an entry `name: { color: …, clips: {} }` to the lanes table. This keeps the track's structure consistent and gives the user a place to add clips. *(Decided 2026-12-03, operator.)* The colour is the next unused one from the colours already in the lanes table, or a default.
- The new lane is silent until the user gives it clips and steps. Adding a lane doesn't play anything, and it must not stop a playing track or make it fail. *(The engine is expected to tolerate empty lanes. Engineering confirms.)*
- If there is no lanes table, Add lane is disabled.

### 5a. Editing lanes by bar

*Decided 2026-12-03 (operator, ad-hoc). Assumptions are engineering's and marked.*

- **The rule:** a lane row is a string of steps separated by single spaces. Each step is `-` (a rest) or one of **that lane's clip keys** (a single letter from its `clips` in the lanes table). The editor keeps rows that way. The `section` row is not a lane and is still edited as text.
- **Typing in a lane edits bars, not characters:**
  - a clip key or `-` **sets the bar right of the cursor**, and the cursor moves to the next bar;
  - with bars selected, the key typed **fills every selected bar** *(assumption)*;
  - **Backspace** puts a rest in the bar before the cursor, **Delete** in the bar at it (with a selection: in every selected bar);
  - **←/→** move a bar at a time, and Shift extends the selection;
  - spaces, brackets, operators and other characters are ignored. A letter that isn't one of the lane's clips is refused, with a short note listing what the lane plays.
- **Keys and quotes are fixed** *(decided 2026-12-04, operator)*: in the playlist object, a row's key (`kick`, `section`), the quotes around its string and the comma after it *(commas added 2026-12-04)* can't be typed over, deleted or renamed by the user, including in the `section` row. Nothing can be typed between the closing quote and the comma. Removing a whole row (its entire `key: "…",` line, comma included) is still allowed *(assumption)*. Edits by the AI, Add lane, paste bars, undo and redo are not affected.
- **Other edits** (paste, cut, drag, word deletion) that would leave a lane row breaking the rule are refused. Deleting whole rows, undo and redo, the AI and the editor's own commands (paste bars, Add lane) are not affected. A row that already breaks the rule (for example `[i i]` from an older track) stays editable, and the offending steps are underlined in red.
- **Clip lengths:** a clip whose code starts with `arrange([n, …], [m, …], …)` (through a `function` that returns it, a `const`, an arrow function, and any method chain after it) is **n + m + … bars** long. Placing its key **fills that many bars** from the cursor, overwriting what is there and extending the song when needed. A run of the key whose length isn't a multiple of the clip's length is underlined in yellow, for example "stabsTease is 17 bars; this run is 12". Other clips are 1 bar.
- **Making the song longer:**
  - typing a key after a row's last bar adds bars to **every** row (rests in the others) up to and including it;
  - a **+4 bars** button after the last bar number in the header adds four rest bars to every row.
  - Each is one undo step.
- **Selected bars:** while text in playlist rows is selected, a small label at the selection shows how many bars it covers and which ones, for example **4 bars · 5–8**.
- **Cursor column:** the header's bar number above the cursor's bar is **bold and yellow** (≥ 4.5:1 in both themes).

### 5b. Clip types *(decided 2026-12-04, operator)*

- **Standard letters:** lane clips use these keys: `x` base, `v` variation, `e` ease, `f` fade, `b` build, `d` drop, `k` break, `t` fill.
- **Colours:** each standard letter has its own background colour in lane rows. A run of one letter is one continuous band, spaces between its bars included. Text keeps ≥ 4.5:1 contrast in both themes. Non-standard letters keep the plain row tint.
- **Names:** where a run is wide enough to hold its name (at least the name's length plus one character), the band shows the name (`base`, `variation`, `drop`…) over its letters. The row with the cursor always shows its letters, so it can be edited *(assumption)*.
- **Text size:** the playlist section (rows, header and scrollbars) is drawn at 15px, larger than the editor's 13px. Columns still line up with the header.

### 5c. Muting lanes *(decided 2026-12-04, operator)*

- Each lane row has a **speaker button** before its name, over the row's indentation, so columns don't move. It is a toggle named "Mute kick", and its pressed state says whether the lane is muted.
- A muted lane **plays as rests**. The file doesn't change: Play, Resume and Update send the code with that row's letters turned into `-`. Its row is dimmed.
- **While playing**, muting or unmuting applies at once, as Update does. That includes any other edits not yet applied.
- **Session only:** mutes are kept while the track is open and cleared by Open and New. They are never saved, put in the URL or sent anywhere but the player.
- Playback highlights and sliders keep working, because the muted code has the same length as the document.

### 5d. The standard clip form *(decided 2026-12-04, operator)*

- Each lanes-table entry spells its clips out inline: `fills: { color: 'orange', clips: { t: tomFill, x: fillBase } }`, not `keysHigh: { color: 'violet', clips: keysHighClips }`.
- The editor **flags** what doesn't follow it, without stopping it from playing:
  - `clips: keysHighClips` is underlined in yellow, with an **Inline** button after it. Inline moves the object into the entry and removes `const keysHighClips = …` when nothing else uses it, as one undo step.
  - A clip key that isn't one of the standard letters (§5b) is underlined, and its tooltip lists them.
- The Create agent writes the standard form and letters (see [Create agent](../create-agent/README.md)).

### 6. Telling lanes apart

- Lane rows in the playlist section get **alternating background tints** (zebra stripes) that run across the full scroll width. The `section` row and the header have their own distinct style.
- The tints are subtle. Text in both themes keeps at least **4.5:1** contrast. Playback highlights (#97), change marks (#180), the active line (#181), the selection, bar selection (§4) and occurrence highlights (§6 of editor navigation) all stay visible over them.
- **Bar guides** *(decided 2026-12-03, operator)*: a faint vertical line marks the start of each bar (from bar 2), through every row and the header's bar numbers.
- **Cursor row** *(decided 2026-12-03, operator)*: the playlist row holding the cursor has a highlighted border.

### 7. Create agent

*Decided 2026-12-03 (operator): the agent writes this layout.*

- When the Create agent writes a **new arranged track** in the playlist layout, it writes **one** playlist object, a `section` row when the song has sections, and the four `// MARK:` sections in the order **PLAYLIST → LANES → CLIPS → ENGINE**, with the steps of each bar lined up in columns.
- It writes named clips in `// MARK: CLIPS` as `function` declarations. It does not move CLIPS above LANES: the declared section order is part of the layout.
- When it **edits** a track that already follows this layout, it keeps the layout: one playlist object, the same section order, and every lane's row the same length when it changes the arrangement.
- It does **not** restructure a track in another layout (several playlist objects, for example) unless the user asks. When asked, it merges the pages into one playlist object, adding a `section` row from the old page names.
- Short loops without an arrangement don't need the playlist layout. The rest of the code standard (#68) still applies.

## Non-goals

- A visual grid or piano-roll editor that replaces the playlist code.
- Converting existing multi-page tracks automatically. The agent does it only when asked (§7).
- Cutting, deleting, inserting empty bars, or dragging bars to move them. Renaming, deleting or reordering lanes from a menu. These are possible follow-ups.
- Copying and pasting bars between tracks, tabs or other apps.
- Per-lane mute, solo or volume controls in the header.
- Making the playlist layout part of the code standard, or changing imports (pattern-gen) to write it.
- Changing how clips are edited (see #219) or how step cards work (#213).

## Privacy and security

Nothing new crosses a boundary. The playlist section, header, bar selection, copy, paste and Add lane all work in the parent app on the editor's own text and syntax tree. **Nothing is evaluated.** Lane and section names are shown as text, never as HTML. Copied bars are held only for the open session. They are never logged, stored or sent to the local API or the player. Edits reach the player only when the user plays, exactly as typing does today, so untrusted code still runs only in the opaque-origin sandbox.

The Create agent change only alters the instructions the agent follows. What reaches the provider through the local API (the conversation, the current file and lookup results) is unchanged, and the AI key stays on the local API. Uploaded audio is not involved.

## Acceptance criteria

1. In a track with exactly one playlist object, the object's lines don't wrap. The rows scroll sideways together, without moving code outside the section, using a scrollbar at the section's top, one at its bottom (kept in step), or trackpad/Shift+wheel.
2. Lane names stay visible at the left while the rows scroll sideways. Moving the cursor to an off-screen part of a row scrolls it into view.
3. A sticky header shows bar numbers lined up with each bar's step in every row, including rows mixing `x`, `ab` and `[x x]` steps. It stays at the top while scrolling vertically through the section (below the pinned definition line), and it scrolls sideways with the rows.
4. With `section: "intro - - - verse - - - -"`, the header shows `intro` over bars 1–4 and `verse` from bar 5. Editing the row updates the header immediately. A playlist without a `section` row shows bar numbers only.
5. A track with several playlist objects shows no playlist section, header or bar commands. Its text is unchanged, and §8/§9 lane jumps and step cards still work.
6. Clicking, shift-clicking and dragging over bar numbers selects one bar or a range across all rows, shown shaded. Escape or clicking in the code clears it.
7. With bars 5–8 selected, Cmd/Ctrl+C then Cmd/Ctrl+V on bar 9 (or **Paste bars before bar 9** from the right-click menu) inserts those four bars before bar 9 in every row and the `section` row. Later bars move right, every row grows by 4 steps, and the columns stay aligned. **Paste at end** appends instead.
8. Rows shorter than the paste point are padded with rests. Lanes missing from the copy get rests. A paste is one undo step, marks the track unsaved, and doesn't play.
9. With no bars selected, Cmd/Ctrl+C/V copy and paste ordinary text, and right-clicking outside the playlist rows and header shows the browser's menu.
10. The right-click menu on a bar number or step offers Copy bars, Paste bars before bar N, Paste at end and Add lane, with unavailable entries disabled. It can be opened and used by keyboard.
11. Add lane with a new valid name adds a row with one `-` per existing bar (after the right-clicked lane, or at the end) and a lanes-table entry with an empty `clips`, in one undo step. A playing track keeps playing without errors. Duplicate or invalid names are rejected with a message.
12. Lane rows alternate in tint in both themes, with text at ≥ 4.5:1 contrast. Playback highlights of playlist cells, change marks, the active line, the selection and bar selection stay visible.
13. Playback highlighting of the current bar's cells in every playing lane (#97) still works inside the scrolled, non-wrapping section.
14. Typing, sliders, hover docs, §8 lane jumps, §9 step cards, find, the minimap and the pinned line keep working, inside the section and outside it. A 500-line track with a 128-bar, 12-lane playlist scrolls and types without visible lag.
15. A new arranged track written by the Create agent has exactly one playlist object, a `section` row when it has sections, aligned columns, and `// MARK:` sections in the order PLAYLIST, LANES, CLIPS, ENGINE. Named clips are hoisted `function` declarations, so lanes can refer to them before the CLIPS section and the resulting track plays without a temporal-dead-zone error. Agent edits to such a track keep that layout, with all rows the same length. The agent restructures a multi-page track only when asked.
16. Nothing in this feature evaluates code, or logs, stores or sends lane names, section names, copied bars or code.

## Open product decisions

- **Lane colour.** Should the alternating tint use each lane's `color` from the lanes table instead of plain zebra stripes? Plain stripes are assumed.
- **Code standard.** Should the playlist layout later become part of the code standard (#68), so imports write it too?
