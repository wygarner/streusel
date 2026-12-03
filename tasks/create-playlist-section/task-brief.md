---
title: "Create editor: one playlist object with a scrollable, bar-aware playlist section"
type: enhancement
issue: 221
status: in-progress
---

# Task brief: playlist section

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable spec:** [Create editor: playlist section](../../docs/product-docs/features/create-playlist-section/README.md) (acceptance criteria 1–16)
- **Issue:** [#221](https://github.com/wygarner/streusel/issues/221)
- **Builds on:** [create-playlist-step-cards](../create-playlist-step-cards/task-brief.md) (#213), [create-editor-code-navigation](../create-editor-code-navigation/task-brief.md) (#206), [create-editor-navigation](../create-editor-navigation/task-brief.md) (#197)
- **Plan approved (Wyatt, 2026-12-03).**
- **PR 2 product amendment approved:** merged PR [#227](https://github.com/wygarner/streusel/pull/227) keeps PLAYLIST → LANES → CLIPS → ENGINE and requires named clips to be hoisted `function` declarations.

## Scope at a glance

The change has two parts.

**A. Web editor (`apps/web/src/features/editor/`).** This part changes no API, worker, queue, database, CSP, storage or server logging. The player sandbox and the `ParentToPlayer` protocol are untouched: edits reach the player only when the user presses Play, as today (`usePlayer.play`). There is one new UI dependency (E9).

**B. Create agent prompt v9 (`packages/prompts`, plus one shared enum value).** This part adds `'v9'` to `AI_PROMPT_VERSIONS` in `@streusel/shared`. That is the documented way to add a prompt version (packages/prompts/README § Versioning). Otherwise the shape of `AiMessagesRequest` is unchanged. What reaches the provider through the local API is unchanged too: the conversation, the current file and lookup results. The eval gets its own source-text parser under `packages/prompts/src/eval/`; it does not import the CodeMirror-dependent parser from `apps/web` or change the working editor.

No migration is needed: nothing touches Postgres or the track files' storage format.

## Engineering decisions

- **E1. Recognising the playlist section (`playlist-section.ts`, new, pure).** `playlistSection(state)` returns `{ decl, object, rows: Row[], sectionRow: Row | null, bars: number } | null`.
  - A **playlist object** is a top-level `const` whose initialiser is an `ObjectExpression` meeting three conditions:
    - every `Property` has a `String` value;
    - at least one key is a lane in the lanes table (`laneEntry`, #206);
    - every key is either a lane in the lanes table or `section`.
  - These conditions are stricter than §8's "playlist page", so the code standard's `const chords = { A: "C^7 …" }` objects never count.
  - The section exists only when **exactly one** top-level object matches. Otherwise the result is null and every decoration, command and menu entry below is inactive. §8/§9 keep using their existing (looser) rules either way.
  - `Row = { key, keyRange, stringRange, steps: { from, to, text }[] }`. Steps come from one tokeniser shared with `stepAt` (#213), extracted from `lane-targets.ts`:
    - steps are separated by whitespace at the top level;
    - a bracket group `[ … ]` or `< … >` is one step;
    - an operator suffix (`x*2`, `a@3`) belongs to its step.
  - `bars = max(rows.steps.length)`.
  - The result is cached per `state` (a `StateField` recomputed on `docChanged` or a syntax-tree change) so the plugins below share one parse.
- **E2. No wrap, independent horizontal scroll (`playlist-scroll.ts`, new).**
  - **Lines:** line decorations on every line of the object, from its `{` line to its `}` line, add `cm-playlistLine`, which sets `white-space: pre` (overriding `EditorView.lineWrapping` for those lines only) and `overflow: hidden`.
  - **Scrolling content:** in each row line, a mark decoration wraps everything after the key's colon (`cm-playlistSteps`, `display: inline-block`), and it is moved by `transform: translateX(calc(-1 * var(--pl-x)))`. `--pl-x` is set on the editor's `contentDOM` by a ViewPlugin, so moving sideways never adds a transaction.
  - **Pinned lane names:** the key part is not transformed, so lane names stay pinned without `position: sticky`.
  - **Offset state:** the offset lives in the ViewPlugin, not in a `StateField`. It is never put in history or the document, and it is reset when the editor is rebuilt.
  - **Scrollbars:** both are real native scrollbars. Each is an `overflow-x: auto` div holding a spacer as wide as the widest row's step content. The top one sits in the header widget (E3) and the bottom one is a block widget before the `}` line. A scroll on either sets `--pl-x` and mirrors the other. `wheel` events over playlist lines with a horizontal delta, or with Shift, are taken (`preventDefault`) and applied to the offset. Vertical wheel is not touched.
  - **Cursor reveal:** an `updateListener` runs on selection changes inside a row. If the caret's `coordsAtPos` falls outside the visible step area, it adjusts the offset, and the update runs inside `requestMeasure`. This covers the cursor being moved by search, go to definition (#206) and step-card jumps (#213).
  - **Spike gate, first commit of subtask 3.** Prove the following before building on this approach:
    - `posAtCoords`, `coordsAtPos`, clicking, drag-selecting, the hover tooltips of §8/§9, slider widgets and `playbackHighlights` marks all land correctly on translated text;
    - the minimap and `stickyDefinition` are unaffected.
  - **If the spike fails,** stop and come back to `/engineering` with the evidence. The fallback is a nested `EditorView` for the playlist object, which is a materially larger change. Do not switch to it silently.
- **E3. Sticky header (`playlist-header.ts`, new).**
  - **In-flow:** a block widget after the object's `{` line reserves the header's height (two rows: section names and bar numbers) and holds the top scrollbar.
  - **Sticky:** a ViewPlugin overlay, built like `sticky-definition.ts`, takes over the header's position when the in-flow widget scrolls above the viewport while some of the object's lines are still visible. It sits below the pinned definition line when that is shown: it reads the sticky line's height from a shared facet, or from that DOM element's `offsetHeight`.
  - **Rendering:** cells are DOM elements set with `textContent`, with `aria-hidden` on the bar-number row. Every element in the header is `contenteditable=false`.
  - **Column alignment (decision for product open question 4: display-side, never rewriting text).** Column `i`'s width is `max(steps[i].text.length)` over all rows, in `ch`.
    - Each step is wrapped in a mark decoration `cm-playlistStep` with `display: inline-block; min-width: <w>ch`.
    - Whitespace runs between steps render as they are typed. The guarantee is that each bar's step starts at the same x in every row when the rows are written with single spaces. The agent and the editor commands always write single spaces.
    - Extra spaces a user types shift their own row only. This is accepted and documented in the spec's status line.
    - The header's cells use the same widths, so the header follows the same rule.
  - **Section labels** come from `sectionRow` steps: a name starts a span, and `-` continues it. The row is styled `cm-playlistSectionRow` (muted, italic) and gets no zebra tint.
  - **Optional, recommended:** the header's bar number for the playing bar takes the `playbackHighlights` class whenever any cell in that column is currently highlighted. This adds no protocol change.
- **E4. Zebra tint.** The line decoration from E2 adds `cm-playlistLane-even` or `cm-playlistLane-odd` by lane index.
  - Tints are `color-mix(in srgb, var(--foreground) 3%|6%, transparent)`. They are translucent like `.cm-activeLine` (#181), so selections, change marks, playback highlights and occurrence highlights stay visible.
  - Contrast is checked by a unit test against both themes' `--card`, the same approach as `highlight-style.test.ts`.
  - Plain stripes are used; product open question 1 (lane `color`) is left as the doc's assumption.
- **E5. Bar selection (`playlist-bars.ts`, new).**
  - A `StateField<{ from: number, to: number } | null>` (bar indices, inclusive), changed only by `StateEffect`s and kept out of history.
  - **Pointer:** `mousedown` on a header bar cell selects it, `shift` extends the range, and dragging over cells extends it.
  - **Clearing:** Escape, any `mousedown` in `.cm-content`, any document change that alters `bars`, or the section disappearing.
  - **Shading:** each row's steps in range, and the header cells, get `cm-playlistBarSelected`.
  - **Keyboard:** while the editor is focused and a bar is selected, ←/→ move the selection and Shift+←/→ extend it. That keymap runs only when the field is non-null.
- **E6. Copy and paste-insert (`playlist-bars.ts`, pure core in `playlist-edit.ts`).**
  - **Clipboard:** a module-level in-memory value `{ bars: number, sectionSteps: string[], lanes: Map<string, string[]> }`. It is never written to the system clipboard, so no clipboard permission prompts and no data leaves the page.
  - **Keymap:** `Mod-c` and `Mod-v`, at `Prec.highest`. Each returns `false` unless the bar selection is non-null, so ordinary text copy and paste is untouched (acceptance criterion 9). `Mod-v` with nothing copied does nothing and returns `true`.
  - **`insertBars(state, at, clip) → TransactionSpec`** is pure and returns one `changes` array:
    - for every row (lanes and `section`): first pad with `" -"` up to `at` steps, then insert `" " + steps.join(" ")` at the boundary before step `at`, or at the end of the string's content;
    - lanes missing from the copy get `-` × `clip.bars`;
    - copied lanes that no longer exist are dropped;
    - a row that didn't exist in the copy (`section`) gets `-`;
    - `userEvent: 'input.paste.bars'`, one undo step, which marks the track unsaved through the existing `onChange`.
    - For quoted strings, the edit never touches the quote characters. A template-string row with `${…}` disables bar commands for the whole section: `playlistSection` exposes `editable: false`, and menu entries show as disabled.
  - After a paste, the bar selection moves to the pasted range.
- **E7. Add lane (`playlist-edit.ts` + `AddLaneDialog.tsx`).**
  - **Validation:** `validateLaneName(state, name)`. The name must match `/^[a-z][A-Za-z0-9]*$/`, must not be `section` or a JS reserved word, and must not already be a lanes-table or playlist key. Messages are fixed strings.
  - **`addLane(state, name, afterLane?) → TransactionSpec`** makes one transaction:
    - **Playlist row:** inserts a row `<indent><name>:<pad> "<'-' × bars, single-spaced>",` on a new line after `afterLane`'s row, or after the last row. Indentation and key padding are copied from the neighbouring row.
    - **Lanes-table entry:** inserts `<indent><name>: { color: '<c>', clips: {} },` after `afterLane`'s entry, or after the last entry.
    - **Colour:** `<c>` is the first entry of a fixed palette (`['orange','blue','green','purple','red','cyan','yellow','pink']`) not already used by a `color:` in the table, falling back to `'gray'`.
    - **Commas:** if the object's last property lacks a trailing comma, the edit adds one.
  - **Dialog:** `AddLaneDialog.tsx` uses the existing `components/ui/dialog.tsx` and `input.tsx`. It validates as the user types, and on Enter it dispatches. Focus then returns to the editor at the new row's first step.
  - **No lanes table:** the command is disabled.
  - **Engine tolerance:** the editor never evaluates, so the edit cannot interrupt playback. The next Play evaluates the user's own engine. The v9 engine template (E10) must tolerate `clips: {}`, rows of any length and the `section` row. Eval check 27 covers that.
- **E8. Right-click menu.**
  - A `contextmenu` DOM handler, in `playlist-bars.ts`, applies on header cells and on playlist row lines. Everywhere else it returns false, so the browser menu shows.
  - On a step, it first selects that bar if the bar isn't already in the selection.
  - It calls an `onPlaylistMenu({ x, y, bar, lane, can: { copy, paste, addLane } })` callback, passed through `CodeEditor` props in the same way as the hover handlers.
  - **Keyboard:** Shift+F10 and the ContextMenu key (keymap, active only when the caret is in a row or a bar is selected) open it at the caret's `coordsAtPos`.
  - `CodeEditor.tsx` renders the menu with the new shadcn `components/ui/dropdown-menu.tsx`, controlled `open`, anchored to a zero-size element at `x,y`. Radix supplies focus, arrow keys, Escape and the disabled-item ARIA. Choosing an entry calls the E6/E7 command on the view.
- **E9. New dependency:** `@radix-ui/react-dropdown-menu` (shadcn's DropdownMenu). This is in line with stack.md's "shadcn/ui on Radix" and adds no runtime network access. It is pinned in the lockfile.
- **E10. Create agent prompt v9.** `prompts/v9/system.md` is v8 plus a `playlist-layout.md` include. That file covers:
  - the four MARK sections in order;
  - one playlist object, with `section` first, one step per bar and single spaces;
  - every row the same length after every change;
  - named clips in the CLIPS section are hoisted `function` declarations, never `const` declarations. Lanes reference those functions before CLIPS, and the engine calls a selected clip function to obtain its pattern. This preserves PLAYLIST → LANES → CLIPS → ENGINE without a temporal-dead-zone failure;
  - a **reference engine** that iterates the lanes table, not the playlist keys, so `section` and lanes with empty `clips` are ignored. It plays each row as a one-step-per-bar pattern through its lane's clips and keeps the silent per-row marker that playback highlighting relies on (#97). The implementer writes the engine and verifies it headlessly;
  - use the layout for arranged tracks only;
  - restructure a track in another layout only when the user asks.

  The version wiring changes in these places:
  - `AGENT_PROMPT_VERSION = 'v9'`;
  - `AGENT_PROMPT_VERSIONS = ['v8', 'v9']`;
  - `buildProviderRequest` settings copy v8;
  - `AI_PROMPT_VERSIONS` adds `'v9'`;
  - the API keeps serving v3–v8.
- **E11. Eval (non-blocking `prompt-eval` job).** Add an eval-only `playlist.ts` parser using a pinned direct `@lezer/javascript@1.5.6` dependency. It parses source text, never evaluates it, and implements the same playlist recognition and bar-token rules as the editor without importing `apps/web`. Unit fixtures cross-check the editor's accepted and rejected shapes. Add three repository JSON fixtures under `packages/prompts/fixtures/`:
  - (a) a new arranged track request;
  - (b) a targeted edit to a playlist-layout track: "add a bridge of 4 bars after the chorus";
  - (c) "merge these pages into one playlist", from a multi-page track.

  New checks, applied from v9:
  - **25:** exactly one playlist object, using the same recognition rules as E1;
  - **26:** MARK headings in the order PLAYLIST, LANES, CLIPS, ENGINE;
  - **27:** all rows have equal step counts; `section` is first when present; every named clip referenced by a lane resolves to a `function` declaration in CLIPS; and the code evaluates headlessly with events over N cycles, including after an empty lane is added to the output by the harness. A `const` clip after LANES fails this check even if an unrelated part still produces events;
  - **28:** for fixture (b), only playlist rows, plus the clips the request needs, change.

  v8 is scored unchanged for comparison.
- **E12. No evaluation, no logging, no storage.** Everything in part A reads the `EditorState` and syntax tree. Names and steps are rendered with `textContent`. The bar clipboard and the scroll offset live in memory only.

## Subtasks (narrow → wide)

There are two implementation PRs; each subtask is a reviewable commit.

| # | Subtask | PR | Likely files |
|---|---|---|---|
| 1 | Shared pure parsing: extract the step tokeniser from `lane-targets.ts`, and add `playlistSection` | 1 | `apps/web/src/features/editor/playlist-section.ts` (new) + test, `lane-targets.ts`. *The eval imports it through a pure, CodeMirror-state-only module path. If importing web code from `packages/prompts` breaks package boundaries, move the pure module to `packages/shared/src/playlist.ts`, without a CodeMirror dependency, working on Lezer `parser.parse(text)`.* |
| 2 | Pure edits: `insertBars`, `addLane`, `validateLaneName`, column widths | 1 | `playlist-edit.ts` (new) + test |
| 3 | Spike gate, then no-wrap lines, translated steps, pinned keys, two scrollbars, cursor reveal, zebra | 1 | `playlist-scroll.ts` (new) + test, `CodeEditor.tsx` (extension list, theme) |
| 4 | Sticky header: in-flow and sticky overlay, bar numbers, section spans, column widths, playing-bar mark | 1 | `playlist-header.ts` (new) + test, `sticky-definition.ts` (expose height) |
| 5 | Bar selection, copy and paste keymap, context menu, Add lane dialog | 1 | `playlist-bars.ts` (new) + test, `AddLaneDialog.tsx` (new), `components/ui/dropdown-menu.tsx` (new), `CodeEditor.tsx`, `apps/web/package.json`, `pnpm-lock.yaml` |
| 6 | E2E and editor docs | 1 | `apps/web/e2e/playlist-section.spec.ts` (new); spec status line; `architecture.md` "Running untrusted code" sentence gains "the playlist section (#221)"; this brief's branch table |
| 7 | Shared prompt-version contract and provider wiring: add v9 without changing the request shape or v2–v8 behavior | 2 | `packages/shared/src/ai.ts`, `src/shared.test.ts`; `packages/prompts/src/index.ts`, `src/v9/system.ts`, `prompts/v9/*.md`, `src/generated/prompts.ts`, `src/prompts.test.ts`; `apps/api/src/ai/routes.test.ts` |
| 8 | Eval-only playlist parser, fixtures and checks 25–28; prompt/package and Create-agent docs | 2 | `packages/prompts/src/eval/playlist.ts` (new) + test, `src/eval/{fixtures,checks,score,report}.ts`, three `fixtures/agent-playlist-*.json` files, `packages/prompts/package.json`, `pnpm-lock.yaml`, `packages/prompts/README.md`, `docs/product-docs/features/create-agent/README.md` |

PR 2 branches from `develop` after PR 1 and product-decision PR #227. It follows the playlist format that PR 1 recognises but does not import from `apps/web`: that module requires CodeMirror `EditorState` and is outside the prompts package boundary. There are no nested branches.

## Must be preserved

- Everything in [#213's list](../create-playlist-step-cards/task-brief.md#must-be-preserved) and [#206's list](../create-editor-code-navigation/task-brief.md#must-be-preserved):
  - §6–§9 hover, jump, Go Back and step cards work inside translated rows;
  - Mod+click on non-symbols still adds a cursor.
- Playback highlighting of playlist cells (#97) marks the right cells inside the scrolled section.
- Lines outside the playlist object keep wrapping. The minimap, the pinned definition line, find, sliders and change marks are unchanged.
- Ordinary Cmd/Ctrl+C/V and the browser's context menu behave as today whenever no bars are selected or the pointer is outside the section.
- Opening, scrolling, selecting bars and opening the menu never change the document, undo history or unsaved state. Paste and Add lane are each exactly one undo step.
- Tracks with zero or several playlist objects render and behave exactly as on `develop`.
- Privacy promises:
  - nothing new is sent to the player, the local API or the provider;
  - the AI key stays on the API;
  - uploaded audio is unaffected;
  - patterns still run only in the opaque-origin sandbox.
- API contract: `AiMessagesRequest` gains only the `'v9'` enum value. The v3–v8 behaviour and the v8 eval scores are unchanged.

## Success criteria

All 16 acceptance criteria in the spec are met, verified by the tests below:

- criteria 1–14 and 16 by PR 1;
- criterion 15 by PR 2.

`ci-ok` is green on both implementation PRs. On the v9 eval report, checks 25–27 pass on every playlist fixture, check 28 passes on the targeted-edit fixture, and checks 1–24 show no regression against v8. A reference track with PLAYLIST → LANES → CLIPS and `const` clips fails check 27; the same track with `function` clips passes and produces events.

## Logging and alerting

**Nothing is added.** All of the following are normal states, not errors, and none of them logs anything:

- the section isn't recognised: features are off;
- rows aren't editable (template strings): commands are disabled;
- a lane name is invalid: an inline message in the dialog;
- a paste with nothing copied: no-op.

No lane names, section names, steps, code or positions are logged. There is no alerting: stack.md says there is no alert routing. The eval report prints fixture ids and check numbers only, as today.

## Test plan

- **Unit (Vitest, `pnpm --filter @streusel/web test -- playlist lane-targets highlight-style`):**
  - **`playlistSection`:**
    - the reference track (one object, so recognised);
    - two playlist pages (null);
    - a `chords` object with string values (not a playlist);
    - an object with a non-lane key (not a playlist);
    - the `section` row, `[x x]`, `<a b>`, `x*2` and template-string steps;
    - `bars` with rows of different lengths.
  - **`insertBars`:**
    - insert in the middle;
    - insert at the end;
    - padding short rows;
    - a lane missing from the copy;
    - a copied lane that no longer exists;
    - the `section` row carries names;
    - one transaction;
    - the result reparses to equal step counts.
  - **`addLane`:**
    - after a given lane, and at the end;
    - with and without a trailing comma;
    - the colour palette and its fallback;
    - an invalid, reserved or duplicate name;
    - no lanes table (disabled).
  - **Column widths and header spans:** checked from `playlistSection`.
  - **Zebra and selection tint contrast:** both themes stay ≥ 4.5:1.
  - **`lane-targets` and `lane-card`:** the existing tests pass unchanged after the tokeniser extraction.
- **Component (`code-editor.test.tsx`):** `Mod-c`/`Mod-v` fall through when no bars are selected.
- **E2E (Playwright, `pnpm --filter @streusel/web e2e -- playlist-section editor-navigation hover-docs sandbox`)**, on a fixture with 64 bars, 6 lanes and a `section` row:
  - rows don't wrap, and outside lines still wrap;
  - the top and bottom scrollbars stay in step, and Shift+wheel scrolls;
  - lane names stay put while scrolling;
  - the header bar `n` is horizontally aligned (±1 px) with the step `n` in every row, after scrolling;
  - the header stays sticky while scrolling vertically, and sits below the pinned line;
  - after Cmd/Ctrl+F finds an off-screen step, the step is visible;
  - selecting bars 5–8, then Cmd/Ctrl+C and Cmd/Ctrl+V on bar 9, makes every row grow by 4, and one undo restores the text;
  - the context menu works by mouse and by Shift+F10;
  - Add lane via the dialog;
  - with no bars selected, text copy and paste works;
  - hovering a step in a scrolled row opens the #213 card on the right letter;
  - playback highlights land in the right cells while playing (reuse the playback-highlights fixture);
  - a multi-page track shows no header;
  - a 500-line track with a 128-bar, 12-lane playlist types `.gain(0.5)` × 20 in under 5 s.
- **Prompts (PR 2):**
  - `pnpm --filter @streusel/shared test` (v9 enum and request validation; v2–v8 unchanged);
  - `pnpm --filter @streusel/prompts test` (version wiring, prompt hash/drift, parser parity fixtures, and checks 25–28 against good and bad outputs, including `const` versus `function` clips);
  - `pnpm --filter @streusel/api test` (v9 is accepted with the same bounded block types as v8; unknown versions remain rejected);
  - `pnpm --filter @streusel/prompts... build` and `git diff --exit-code packages/prompts/src/generated/prompts.ts` after committing the generated prompt;
  - `pnpm --filter @streusel/prompts eval -- --dry-run` (all reference outputs pass for v8 and v9);
  - `ANTHROPIC_API_KEY=… pnpm --filter @streusel/prompts eval` in CI's non-blocking `prompt-eval` job, comparing v9 with v8. Never print or commit the key.
- **Repo gates, both PRs:** `pnpm lint`, `pnpm typecheck` and `pnpm test`.
- **Python:** none. The worker is untouched, so no `uv` checks apply.

## Migration

None. There is no database or storage change. Existing tracks are not rewritten. Tracks with several playlist pages keep working unchanged.

## Implementation notes (PR 1)

- **Spike gate passed.** Translated steps are clipped by an inline-block mark around each row's string. `posAtCoords` and `coordsAtPos` (clicks, typing), step-card hover (#213), playback highlights (#97), the minimap and the pinned line all work on scrolled rows; the e2e tests cover them. There was no need for the nested-editor fallback.
- **E1.** The bar tokeniser `barSteps` is new, in `playlist-section.ts`. `lane-targets.ts`'s `rowWords` is unchanged: it splits a row into words for step letters, not into bars, so #213's behaviour is untouched.
- **E2.** CodeMirror puts higher-precedence marks *inside* lower ones, so the clip mark is `Prec.lowest` and the steps marks are `Prec.low`. The clip, header and scrollbars use `contain: inline-size`, so wide rows don't stop the rest of the file wrapping. A keymap sends End, and Cmd+→ on Mac, to the real end of a row's line: CodeMirror's line-boundary motion stops at the clipped edge.
- **E3.** The header is the in-flow block widget, made `position: sticky`. Its `top` is capped so it leaves with the object's last line. `sticky-definition.ts` is unchanged: the header decides whether a line is pinned with the exported `pinnedLine`. The optional playing-bar mark in the header is **not** done; it is listed as a follow-up.
- **E4 and E5 tints**, chosen with the contrast unit test, which includes the active line:
  - zebra rows are 0% and 5% of the text colour;
  - selected bars are 8% of the primary colour plus a 2px underline.

  Comments stay at 4.6:1 or better in dark and 4.9:1 or better in light.
- **E5, after review.** Any edit or caret move that isn't a bar command ends the bar selection, so typing, the arrow keys and copy/paste go back to the text. This is the Medium finding from the #225 review.
- **E8.** The bar right-clicked is selected if it isn't already in the selection. **Paste bars before bar N** uses the bar right-clicked.
- **For PR 2 (E10), decided in #227.** Keep PLAYLIST → LANES → CLIPS → ENGINE. Named clips in CLIPS are hoisted `function` declarations; lane entries reference those functions, and the engine calls the selected function. Do not move CLIPS above LANES or use `const` clip declarations.
- **Follow-ups:**
  - keep a section name visible at the left edge while its first bar is scrolled out of view;
  - mark the playing bar in the header.

## Implementation notes (PR 2)

- **Parity with the editor.** The eval's `playlist.ts` accepts the same row values as `playlistSection`: string and template-string rows. Unit tests cover the shapes the editor accepts and rejects: a `chords` object, a non-lane key, a section-only object, no lanes table and a template row.
- **Check 27 and `const` clips.** A `const` clip fails check 27 from the static rule: every clip a lane references must be a `function` declaration between CLIPS and ENGINE. The same track with `function` clips evaluates and produces events, both as written and with the harness's empty lane added.
- **Double-quoted rows (#229 review).** Only double-quoted strings are mini-notation in Strudel. A single-quoted row leaves the engine unable to count bars, so the track fails to evaluate. v9's layout rules require double-quoted rows, and a test checks that single-quoted rows fail check 27. Checks 25–28 apply to the versions in `PLAYLIST_VERSIONS`.
- **Check 28 follows the brief (#229 review, finding 3).** Rows may change, new `function` clips may be added in CLIPS, and new entries may be added to a lane's clip map. The header, the rest of PLAYLIST, existing lanes and clips, and the engine must stay as they were. On a failure, the report's notes name the regions that changed, never the code. In the first two live runs, v9 failed the earlier byte-identical rule on `agent-playlist-edit`.
- **Declaration kind.** The eval counts `const` declarations only, as E1 states. The editor's `playlistSection` also accepts `let` and `var`. The agent writes `const`, so this has no effect on scores.

## Branches and PRs

| Purpose | Branch | PR | Target | Status / closes |
|---|---|---|---|---|
| Product doc, product brief and original task brief | `enhancement/221-playlist-section-product-brief` | [#222](https://github.com/wygarner/streusel/pull/222) | `develop` | merged (`f537028`); refs #221 |
| PR 1: editor playlist section (subtasks 1–6) | `enhancement/221-playlist-section` | [#225](https://github.com/wygarner/streusel/pull/225) | `develop` | merged (`b960892`); refs #221 |
| Product decision: declaration order | `enhancement/221-playlist-agent-product-decision` | [#227](https://github.com/wygarner/streusel/pull/227) | `develop` | merged (`0049dc8`); refs #221 |
| Engineering handoff for PR 2 | `enhancement/221-playlist-agent-planning` | [#228](https://github.com/wygarner/streusel/pull/228) | `develop` | merged (`cdaedf8`); refs #221 |
| PR 2: Create agent prompt v9 and eval (subtasks 7–8) | `enhancement/221-playlist-agent-v9` | [#229](https://github.com/wygarner/streusel/pull/229) | `develop` | in review; closes #221 |
