# Editor hover docs: Strudel function help on hover

**Issue:** [#178](https://github.com/wygarner/streusel/issues/178)  
**Status:** Implemented (#178). Product brief: [tasks/editor-hover-docs/product-brief.md](../../../../tasks/editor-hover-docs/product-brief.md), task brief: [tasks/editor-hover-docs/task-brief.md](../../../../tasks/editor-hover-docs/task-brief.md)  
**Builds on:** [Strudel reference tab](../strudel-reference/README.md) (#88), [Create workspace](../create-workspace/README.md) (#46)

## User problem and outcome

To check what a function in their code does, the user has to switch to the Reference tab, search for the function and then go back to the editor. The Reference spec (#88) listed hover help in the editor as possible later work.

**Outcome:** as in VS Code, resting the pointer on a Strudel function name in Create's editor shows a small hover card with that function's documentation. The card uses the same bundled reference as the Reference tab. The user can read it without leaving the code, and can open the full entry in the Reference tab.

## Target user

The person writing or reading Strudel in Create. This includes beginners working through AI-written or imported code they didn't write, and experienced users checking a parameter.

## Product behavior

### What shows a card

- A **Strudel function name or synonym** in the editor's code, for example `s`, `note`, `.lpf`, `cutoff` or `stack`. The name must match an entry in the bundled reference that the Reference tab shows, at the player's pinned Strudel version.
- **No card** for:
  - text inside strings, including mini-notation and sound names (`"bd sd"`, `"piano"`);
  - comments;
  - numbers, operators and punctuation;
  - names that aren't in the reference, such as the user's own variables, internal helpers or hidden entries.
- *(Assumption)* A name counts when it's used as code, not only when it's called. For example, `lpf` in `const f = lpf` still shows a card. If the user defines their own variable with a function's name, the card may show Strudel's function. This is acceptable.

### Showing and hiding (pointer)

- The card appears after the pointer rests on the name for a short delay, similar to VS Code (about half a second; engineering may tune this). Moving quickly across the code doesn't show cards.
- It is anchored to the hovered name, above or below it, and stays within the editor's visible area. At narrow editor widths it doesn't overflow the screen or make anything scroll sideways.
- **The card stays open while the pointer moves from the name onto the card**, so the user can scroll it, select and copy its text, and click its links. It closes shortly after the pointer leaves both the name and the card.
- It closes at once when the user presses **Escape**, types, scrolls the editor, clicks elsewhere, or when the editor's contents change (for example, an AI change or an Insert).
- Only one card is open at a time. Hovering another name replaces it.

### Showing and hiding (keyboard)

- A keyboard shortcut shows the card for the name at, or immediately next to, the cursor. *(Assumption: VS Code's **Ctrl+K Ctrl+I** (Cmd+K Cmd+I on macOS). Engineering checks it doesn't clash with existing editor or browser shortcuts and may pick another; the shortcut must be documented in the card's accessible description or Create's help.)*
- With the shortcut, nothing happens if the cursor isn't on a documented name.
- Keyboard users can move focus into the card to scroll it and use its links, and Escape closes it and returns focus to the editor at the same cursor position.
- Screen readers announce the card's content when it's opened from the keyboard.

### Turning hover cards on and off

*Added 2026-12-01 (Wyatt).*

- A **Hover docs** toggle in Create's editor toolbar turns pointer hover cards on and off. *(Assumption: it sits with the other editor toggles, such as Keys. Engineering may move it to an overflow menu if the toolbar is too crowded at narrow widths.)*
- It is **on by default**.
- It shows whether it's on or off, both on screen and to assistive technology. It has an accessible name and a tooltip, and works from the keyboard.
- Turning it **off** closes any open card at once, and resting the pointer on code no longer shows cards.
- *(Assumption, as in VS Code)* The **keyboard shortcut still shows the card when the toggle is off**, because the user is asking for it explicitly.
- The choice is **remembered across reloads** in this browser, as a UI preference like the panel's width and Keys settings. It isn't tied to a track and doesn't mark the file as unsaved.

### Card content

In this order, using the same content and formatting as the [Reference tab](../strudel-reference/README.md#browse-and-navigate):

1. **Name**, with its synonyms (for example **lpf**, also `cutoff`, `ctf`, `lp`). When the hovered word is a synonym, the card shows the main function and makes clear that the word is a synonym of it (for example "`cutoff` is a synonym of **lpf**").
2. **Parameters**: each with its name, type and description, when the entry has them.
3. **Description**, with formatting (bold, code, lists, paragraphs).
4. **First example**, shown as code, when the entry has one. Further examples aren't shown in the card.
5. **Links:**
   - **Open in Reference**: shows the panel if it's hidden (or opens the panel sheet at phone width), switches to the Reference tab and opens this function there. Back in the tab then returns to whatever the tab showed before.
   - **View on strudel.cc**: opens the function's strudel.cc page in a new browser tab, as in the Reference tab.

- Long content is limited to a maximum card height and scrolls inside the card.
- A function name mentioned in the description doesn't navigate inside the card. *(Assumption: keeping the card simple. Open in Reference gives full navigation.)*
- The card has **no Copy or Insert buttons**. The user can select and copy text. Insert stays in the Reference tab.

### What hover never does

- It never changes the file, the cursor, the selection, the undo history or the unsaved state.
- It never plays, evaluates or previews code, and it doesn't stop or change playback.
- It doesn't interfere with playback highlighting (#97), slider widgets, Keys or the seek bar. Hovering a highlighted or slider-bearing name still shows its card, and those features keep working while a card is open.
- It works while the editor is read-only during an AI reply, but the card closes when the streamed change reaches the editor.

### Loading

- The reference content loads the first time it's needed (the first hover over code or the first time the Reference tab opens), so Create's startup is unchanged. *(Assumption: the first card may appear a moment later than later ones.)*

## Non-goals

- **Autocomplete**, signature help while typing, and parameter hints.
- **Errors or warnings** shown on hover or as squiggles.
- **Hover help for strings**: mini-notation syntax, sound names, scale or chord names. Possible later work.
- Go to definition, find references, or hover over the user's own variables.
- **Touch devices:** no long-press or tap equivalent. Hover is a pointer-and-keyboard feature *(assumption)*.
- Settings beyond the on/off toggle, such as the delay or what the card shows.
- Hover cards anywhere other than Create's editor (for example, in the chat, the Reference tab's examples or pattern previews).
- Fetching documentation from strudel.cc or anywhere else, or documenting packages the player doesn't load.

## Acceptance criteria

1. Resting the pointer on a documented Strudel function name in Create's editor (for example `s`, `note`, `lpf`) shows a card after a short delay. Moving quickly across code doesn't show cards.
2. Hovering a synonym (for example `cutoff`) shows the main function's card (`lpf`) and says the word is a synonym of it.
3. No card appears for strings (including mini-notation and sound names), comments, numbers, punctuation, undocumented names or the user's own non-Strudel names.
4. The card shows the name, synonyms, parameters, formatted description, first example (when present), **Open in Reference** and **View on strudel.cc**, matching the Reference tab's content for that function at the pinned Strudel version.
5. The pointer can move from the name onto the card without it closing; the user can scroll it, select its text and click its links. It closes after the pointer leaves both, and immediately on Escape, typing, scrolling the editor, clicking elsewhere or an editor content change.
6. **Open in Reference** shows the panel or phone sheet when needed, switches to the Reference tab with the function open, and Back returns to the tab's previous view. **View on strudel.cc** opens in a new browser tab.
7. The keyboard shortcut shows the card for the name at the cursor; focus can move into the card and use its links; Escape closes it and returns focus to the editor with the cursor unchanged. Screen readers announce the card's content.
8. Showing or closing a card never changes the file, cursor, selection, undo history, unsaved indicator or playback, and never evaluates code. Playback highlighting, slider widgets, Keys and the seek bar keep working with a card open.
9. The card stays within the visible editor area at all supported widths, and nothing scrolls sideways.
10. Create's startup is unchanged: the reference content isn't loaded until the first hover or first Reference tab open.
11. Hovering makes no network requests apart from loading the app's own bundled files. The parent app still contains no pattern evaluator, and the player-sandbox isolation e2e passes.
12. Nothing new is stored in browser storage apart from the toggle's on/off state (criterion 14). Nothing about hovers (names, code or positions) is logged or sent to the API.
13. Create's editor toolbar has a **Hover docs** toggle, on by default. It shows its state and works from the keyboard, with an accessible name. Turning it off closes any open card, and pointer hover then shows no cards. The keyboard shortcut still shows the card.
14. The toggle's state survives a reload, and leaving Create and coming back. Changing it doesn't change the file, the unsaved indicator or playback.

## Privacy and security

- **No data leaves the machine.** Cards use the bundled reference. Hovering sends nothing to the Streusel API, the AI provider or any third party. The only outbound action is the user choosing **View on strudel.cc**.
- **Untrusted code stays sandboxed.** The editor's code is untrusted (AI output, imports, patterns, pasted code). Finding the hovered name must treat the code as text only and never evaluate it. Code runs only when the user presses Play, in the opaque-origin player.
- **Safe rendering.** Descriptions come from Strudel's source. They're shown as formatted text without running scripts or loading remote content, as in the Reference tab.
- **One new UI preference; nothing else is stored or logged.** The toggle's on/off state is kept in the app's own browser storage. It is a single on/off value, with no code, track names or hover history. It is added to the [browser storage table](../../../system-docs/security/configuration-and-secrets.md) and checked when read, falling back to "on" if invalid. Nothing else about hovers is kept beyond the open card, and nothing is logged. The AI key is untouched: this feature has no AI involvement.
- **Licensing.** The content is the AGPL-3.0-or-later Strudel snapshot already credited in [third-party content](../../../third-party-content.md). Engineering confirms the notice also covers this use.

## Decisions and assumptions

- **Decision (product, 2026-12-01):** cards cover **Strudel functions and synonyms only**, using the Reference tab's bundled content. Strings, sound names and mini-notation are out of scope.
- **Decision (product, 2026-12-01):** the card is **read-only help**: no Copy, Insert or play. It links to the Reference tab for the full entry.
- **Assumption:** VS Code-like timing (about half a second) and a VS Code-like keyboard shortcut, both tunable by engineering.
- **Assumption:** only the first example is shown; in-card links between functions aren't followed.
- **Decision (Wyatt, 2026-12-01):** a toolbar toggle turns hover cards on and off. It is on by default and remembered across reloads.
- **Assumption:** the keyboard shortcut still works when the toggle is off.
- **Assumption:** no touch support in this iteration.
- **For engineering, not product:** the storage key's name (a new key, or part of an existing preferences key); the toggle's icon and exact placement; how the hovered name is found in the code (without evaluating it); reuse of `@streusel/strudel-docs` and the Reference tab's description renderer; how Open in Reference drives the panel and tab state; the card component and positioning; the exact shortcut; lazy-load and bundle budgets.

## Open product questions

None blocking. Possible follow-ups: hover help for sound names and mini-notation; autocomplete and signature help; a long-press equivalent on touch devices.

## Risks

- **Name collisions.** A user's variable named like a Strudel function shows Strudel's docs. Usually harmless, but can mislead.
- **Hover noise.** Cards appearing while the user reads or selects code can be distracting. The delay, the close rules, Escape and the off toggle keep this in check.
- **Toolbar crowding.** One more toolbar control may not fit at narrow widths.
- **Shortcut conflicts.** The keyboard shortcut may clash with the browser or existing editor bindings on some platforms.
- **Formatting quirks.** The Reference tab's JSDoc formatting issues also appear in the smaller card, where they're more noticeable.
- **Crowding small editors.** At narrow widths a long card can cover much of the code; the height limit and scrolling reduce this.

## Related constraints

- [Architecture: running untrusted code](../../../system-docs/engineering/architecture.md)
- [Stack: editor (plain CodeMirror) and the docs snapshot](../../../system-docs/engineering/stack.md)
- [Player sandbox](../../../system-docs/engineering/player-sandbox.md)
- [Configuration and secrets: browser storage](../../../system-docs/security/configuration-and-secrets.md)
- [Strudel reference tab](../strudel-reference/README.md) · [Create workspace](../create-workspace/README.md) · [Third-party content](../../../third-party-content.md)
