# Create workspace: full-screen editor with a side panel

> **Superseded in part (implemented, [#57](https://github.com/wygarner/streusel/issues/57)):** Chat no longer uses a browser-held key or calls Anthropic from the browser: each turn goes through the local Streusel API, which holds the operator's key ([Server-managed Create AI](../server-managed-create-ai/README.md)). Streusel is localhost-only with no authentication, so statements below about the hosted instance, the operator token or a key in the browser are historical. Layout and editing behavior are unchanged.

**Issue:** [#46](https://github.com/wygarner/streusel/issues/46)  
**Status:** Implemented: patterns API ([#48](https://github.com/wygarner/streusel/pull/48)), chat prompt ([#49](https://github.com/wygarner/streusel/pull/49)), workspace layout and browse tabs ([#51](https://github.com/wygarner/streusel/pull/51)), the chat ([#52](https://github.com/wygarner/streusel/pull/52)), and the Sounds tab (committed to `develop`). Since #54 the chat is the Create agent with read-only lookups ([Create Agent](../create-agent/README.md)). The live prompt eval has not run yet: the repo has no `ANTHROPIC_API_KEY` secret. Product brief: [tasks/create-workspace/product-brief.md](../../../../tasks/create-workspace/product-brief.md)  
**Builds on:** [Side navigation](../side-navigation/README.md) (#37), [Saved tracks](../saved-tracks/README.md) (#40), [AI-assisted track creation](../ai-assisted-track-creation/README.md) (#8), [Sounds page](../strudel-sound-parity/README.md) (#41)

## User problem and outcome

Create is where the user writes a track. Today it is a stack of cards: a page heading, the editor, the player controls and a one-shot *Write with AI* form. Once saved tracks ship, audio conversion moves to Imports. The editor gets only part of the screen, and the user's other material (saved tracks, imports, reusable bits of code) is on other pages. To reuse any of it, the user has to leave the track they are working on.

**Outcome:** Create becomes a full-screen workspace. Most of the screen is the code editor. A resizable panel on the right has four tabs:

- **Chat:** an ongoing conversation with an AI agent that edits the current file.
- **Tracks:** the user's Library tracks, ready to insert or open.
- **Patterns:** the user's own saved snippets, ready to insert.
- **Imports:** tracks converted from audio, ready to insert or open.

The user can write, ask the AI for changes and combine earlier work without leaving the editor.

## Target user

The operator writing Strudel tracks on their own local Streusel instance. They use a desktop or laptop for real editing. Phone width must work, but it isn't the main use.

## Product behavior

### Page layout

- **The navigation collapses on arrival.** Opening Create, by clicking the item, following a link, reloading or using Back and Forward, collapses the side navigation to its icon-only rail.
  - The user can still expand it while on Create.
  - This does **not** change the user's remembered preference (`streusel.navCollapsed`). On any other page, the navigation looks the way the user last chose it.
  - *(Assumption)* If the user expands the navigation while on Create, it stays expanded until they leave Create. The next visit to Create collapses it again.
  - At phone width the navigation already starts hidden. Nothing changes there.
- **Editor plus panel fill the content area.** There is no page heading card and no surrounding cards. The editor and panel take all the width and height next to the navigation rail, and the page itself never scrolls. The editor and the panel each scroll on their own.
- **Editor navigation** (#197). Comments and variable names use readable colours, `// MARK:` section headings are bold and coloured, the first line of a long definition stays pinned at the top while scrolling, and a minimap on the right (hidden at phone width) labels the headings. See [Create editor navigation](../create-editor-navigation/README.md).
  - The page still has a title for assistive technology, such as a visually hidden "Create" heading, and the document title names the page.
- **Editor toolbar.** A compact toolbar sits above the editor. It holds every control Create has after saved tracks ship:
  - the current track's name and whether it has unsaved changes ("Untitled" when it was never saved, and "copy of an import" when that applies);
  - **Play** and **Stop**, plus the player status (and **Pause** and **Resume**, see [Seek bar](#seek-bar));
  - **New**, **Save**, **Copy** and **Download**;
  - **Save as pattern** (see [Patterns tab](#patterns-tab)).

  Nothing is removed. The controls only move.
- **Side panel on the right.**
  - A drag handle between the editor and the panel changes the panel's width. The handle also works from the keyboard: it is focusable, arrow keys change the width, and it has an accessible name.
  - The panel has a minimum and a maximum width, so neither the editor nor the panel can shrink until it is unusable. *(Assumption: about 280 px minimum, and the editor keeps at least about half the width. Engineering may tune these.)*
  - The user can **hide** the panel with a toggle in the toolbar, giving the editor the full width, and show it again.
  - *(Assumption)* The panel's width and whether it is shown are remembered in this browser across reloads. These are UI preferences that hold no content.
  - **Default:** the panel is shown, on the Chat tab, at a moderate width *(assumption: about one third of the content area)*.
- **Tabs.**
  - The panel has four tabs in this order: **Chat, Tracks, Patterns, Imports**. They are keyboard accessible, with one tab selected at a time.
  - Switching tabs keeps each tab's state: a chat in progress, a search box's text, scroll position.
  - In Chat, only the conversation scrolls; the message box stays below it. Sending a message and a reply finishing scroll the conversation to the bottom. It follows a reply as it streams unless the user scrolls up (#169).
  - All tabs are always visible without scrolling (#91). They share the tab bar's width and show their labels when the panel is wide enough. When it is narrower, they show icons, keeping the label as the tab's accessible name and tooltip.
  - *(Assumption)* The selected tab is kept while the app is open but is not saved across reloads.
- **Phone width.** The editor takes the full width. The panel opens as a full-screen sheet from a toolbar control and can be dismissed. Nothing scrolls sideways.
- **State survives navigation.** As today (#37), the editor's code, the current track, the player, and now the chat conversation and panel state survive moving to other pages while the app stays open. Playback stops when the user leaves Create, as it does today.

### Inserting and opening

These rules apply to the Tracks, Patterns and Imports tabs.

- **Insert** puts the item's code into the current file **at the cursor**. If text is selected, the code replaces the selection.
  - The code is inserted exactly as saved, with no changes. *(Assumption: if the cursor is in the middle of a line, the inserted code starts on a new line, so it never splices into existing code.)*
  - One Insert is one undo step in the editor.
  - Insert changes only the editor's contents. The current track stays the same track, and it now has unsaved changes.
  - Insert never plays anything and never sends code to the player.
  - After an Insert, the editor has focus with the cursor at the end of the inserted code.
- **Open** (Tracks and Imports only) does exactly what Open does on the Library and Imports pages in [Saved tracks](../saved-tracks/README.md#library-and-imports-pages):
  - It asks first if the current track has unsaved changes.
  - A Library track becomes the current track.
  - An import opens as an unsaved copy. Saving it creates a new Library track and never changes the import.
  - Open never plays the track.
  - *(Assumption)* Opening a different track also starts a new chat conversation (see [Chat tab](#chat-tab)).
- **Lists never run code.** None of the tabs evaluates, plays or previews a track or pattern. Code shown as text is fine.

### Track URLs and unsaved-change protection

*Added 2026-11-30 (Wyatt). Brief: [tasks/create-track-url-unsaved-warning](../../../../tasks/create-track-url-unsaved-warning/product-brief.md).*

- **A saved track opened in Create is represented in the URL.** The URL identifies the saved Library track or Import that is the source of the current file. It contains an opaque track identifier only: never track code, a track name, an upload filename, a prompt, or another piece of user content.
  - Opening a Library track, from any page or from Create's Tracks tab, updates the URL to that track.
  - Opening an Import updates the URL to that import even though the editor holds an unsaved copy and Save will create a new Library track.
  - Saving a new or imported copy as a Library track updates the URL to the saved Library track without reloading the workspace or warning about navigation.
  - **New** returns to the base Create URL with no track identifier.
  - Insert does not change the URL because it does not change the current track.
- **A track URL can be reloaded, bookmarked, pasted into the address bar, or opened in a new tab.** It opens that saved track in Create without playing it. A reload starts from the saved version, so the normal unsaved-change warning applies before any edited version is discarded. Chat remains in-memory only and is not restored.
- **Unavailable track.** If a track URL identifies a track that was deleted or is otherwise unavailable, Create shows a clear not-found state with an action to start a new track. It does not guess another track, expose the identifier as a track name, or play anything.
- **Unsaved-change warning.** When Create's existing unsaved indicator is active, Streusel warns before an action would leave Create or replace the current file. This includes:
  - choosing another app page or following a link away from Create;
  - browser Back or Forward when it would leave Create or open a different track;
  - entering another address, reloading, closing the tab or window, or closing the browser; and
  - New or Open, which already require confirmation.
- **Dialog outcomes.** For navigation Streusel controls, the dialog offers **Stay** and **Leave without saving**. Stay is the safe default, dismissing the dialog has the same effect as Stay, and the current URL, editor contents, undo history, chat and playback state remain unchanged. Leave without saving continues the original action. Reload, tab/window close and other browser-controlled exits use the browser's own warning and wording; Streusel must not promise custom text there.
- **What counts as unsaved.** The warning uses the same dirty state as the toolbar's unsaved indicator. Any editor-content change since the current Library track was last opened or successfully saved is unsaved, including manual, Insert, AI, Keys and slider edits. An imported copy and a new untitled file are unsaved when their current content has not been saved to Library. UI preferences, search text, panel state, playback state and chat alone do not trigger the warning.
- A successful Library Save clears the warning until the file changes again. A failed Save does not. Returning the editor exactly to its saved contents clears the warning, whether by undo or another edit.

### Chat tab

> **Proposed successor (2026-12-04):** [AI Chat educational playground](../create-agent/educational-playground.md) replaces direct file editing with clear teaching, strong citations when available, and editable, playable, loopable snippets. The behavior below records the currently implemented chat until that enhancement ships.

Chat replaces the one-shot *Write with AI* form. It uses the same bring-your-own Anthropic key and the same privacy boundary ([AI-assisted track creation](../ai-assisted-track-creation/README.md)).

- **Key.** With no key saved, the Chat tab explains what's needed and offers the existing add-key control. With a key saved, a clear-key control stays reachable from the tab. The key rules are unchanged.
- **Conversation.**
  - The user types a message and sends it. The agent's replies appear in the chat, each under the user message it answers, and the user keeps the conversation going over several turns.
  - With every message, the agent gets the conversation so far plus the **current contents of the file**, including any edits the user made by hand since the last turn.
  - It gets nothing else: no other tracks, patterns or imports, no track names, and no sound list beyond what the versioned prompts already contain.
- **The agent edits the file directly.**
  - **Changes to an existing file are targeted** (#171): the agent edits only the places it needs to, and everything else, including the cursor and scroll position, stays as it is. A reply's edits apply together when it finishes, or not at all. The reply says briefly what changed.
  - The agent writes the whole file only when it is empty, or when the user asks to start over, for a different track, or for a rework of all of it. That code streams into the editor.
  - If the edits don't match the file, the agent gets one automatic chance to correct them. If they still don't match, or the reply is cut off, the file is unchanged and the chat says so.
  - Where a change landed is marked in the editor and explained in Strudel syntax in the reply (#180, see [Create chat change marks and explanations](../create-chat-change-explain/README.md)).
  - The agent can also reply without changing the code, for example to answer a question about the pattern. The file is then left untouched.
- **Starting from an empty file.** If the file is empty, the agent writes a new track. This replaces today's "new track" and "edit current pattern" modes: the user no longer picks a mode.
- **Undo.**
  - Each AI change is a single undo step in the editor.
  - The most recent AI change also has a **Revert** action in the chat, which puts the file back to how it was just before that change.
  - *(Assumption)* Revert is offered only for the latest AI change, and only while the user hasn't edited the file by hand since that change. Older changes are undone with the editor's normal undo.
- **While a reply is streaming:**
  - the editor is read-only;
  - the user can press **Stop**;
  - stopping puts the file back to how it was before that reply *(assumption)* and keeps the conversation;
  - the user can't send another message until the reply finishes or is stopped.
- **Never plays by itself.** An AI change never starts or restarts playback. The user presses Play.
- **Conversation lifetime.**
  - The conversation lives only in the open app, in memory.
  - It is lost on reload, and it is cleared by **New**, by opening another track, or by an explicit **Clear chat** control.
  - It is never saved: not on the server, not in browser storage and not in the track file.
- **Errors.** The existing error categories and messages still apply: no key, rejected key, rate limit, network, refusal, aborted, provider error. A failed turn leaves the file unchanged and keeps the conversation, and the user can retry.
- **Long conversations.** *(Assumption)* If a conversation gets too long for the provider, the user is told plainly and offered **Clear chat**. Engineering may trim older turns instead, provided the agent always receives the current file.
- **Input.** Enter sends, and Shift+Enter adds a new line. *(Assumption)*

### Tracks tab

- Lists the user's **Library** tracks, showing name and last-saved time, newest first, the same as the Library page.
- A search box filters by name as the user types, ignoring case and matching parts of names.
- Each track offers **Insert** and **Open**, each with an accessible name, for example "Insert Night bass" and "Open Night bass".
- The current track is marked as open in the editor. It can still be inserted.
- Empty, loading and error states follow the Library page, including Retry. The empty state says there are no saved tracks yet and points to Save.
- The list refreshes after the user saves from the toolbar, so a new track appears without a reload.
- Rename and Delete stay on the Library page. The tab links to it ("Manage in Library").

### Imports tab

- Lists the user's **Imports** (tracks converted from audio), the same way as the Imports page, with the same search box.
- Each import offers **Insert** and **Open**. Open loads an unsaved copy, as on the Imports page.
- Converting audio stays on the Imports page. The tab has no upload control. It links to Imports ("Convert audio on Imports"), and that link is also its empty-state action.
- A conversion that finishes while the user is on Create appears in the list without a reload. *(Assumption: a refresh when the conversion is saved is enough.)*
- Rename and Delete stay on the Imports page.

### Patterns tab

Patterns are a new kind of saved item: reusable snippets of Strudel code that the user names and saves, such as a drum groove, a bassline or an effects chain.

- **Saving a pattern.**
  - The user selects code in the editor and chooses **Save as pattern**, from the toolbar or the Patterns tab.
  - Streusel asks for a name and saves exactly the selected text.
  - With nothing selected, the action is unavailable and says to select code first. *(Assumption: saving the whole file needs a select-all first, so a pattern is never saved by accident.)*
- **Names.**
  - Names follow the same rules as track names: allowed characters, length, and unique within Patterns ignoring case.
  - A name that is already taken is rejected with a clear message. Nothing is overwritten.
  - The name is suggested empty or from the first word of the selection *(engineering's choice)*. It never comes from an uploaded file.
- **Listing.**
  - The tab lists saved patterns by name, newest first, with a search box like the other tabs.
  - Each entry shows the first line or two of its code **as text**, so the user can recognise it.
- **Actions per pattern:**
  - **Insert**, following the shared insert rules;
  - **Rename**, with the same name rules;
  - **Delete**, which asks for confirmation first.

  There is no Open: a pattern is not a track.
- **Changing a pattern.** *(Assumption)* There is no edit-in-place in v1. To change a pattern, the user inserts it, edits it, saves the result as a new pattern, and deletes the old one.
- **Storage.**
  - Patterns are kept on the machine running Streusel, like saved tracks. They are not kept in the browser.
  - They survive reloads, other browsers on the same instance, and restarts and upgrades.
  - They are kept separately from Library and Imports, so they never appear on the Library or Imports pages or in the Tracks and Imports tabs.
  - *(Assumption)* Like tracks, they are plain files the operator can see and back up.
- Patterns are managed only on this tab. There is no Patterns page or navigation item in v1.
- Failed saves, renames and deletes show an error and lose nothing in the editor.

### Sounds tab

*Added 2026-11-20 (Wyatt): "we need a sounds browser on the panel as well".*

- A fifth tab, **Sounds**, after Imports. It shows the same sound list as the [Sounds page](../strudel-sound-parity/README.md#sounds-page): groups that can be collapsed, search that ignores case and matches part of a name, an "Unavailable right now" group, and "No sounds match" with Clear search.
- Each sound has **Preview**, **Copy** and **Insert**.
  - **Insert** puts the sound in **at the cursor, always as valid code**. One Insert is one undo step, it adds no line breaks, and it never plays.
    - Cursor inside a pattern string (`s("bd |")`): the name, spaced from its neighbours (`s("bd piano")`).
    - Cursor outside a string: `s("piano")`. A bare name there would be read as a JavaScript variable and fail with "piano is not defined" (fixed 2026-11-20).
    - A drum-machine bank: `.bank("RolandTR808")` chained onto the call whose string the cursor is in, or right after a `)`. Anywhere else it inserts a short starter, `s("bd sd").bank("RolandTR808")`.
  - **Preview** plays the same short phrase as on the Sounds page. **One sound at a time:** a preview stops what Create is playing, pressing Play stops a preview, and leaving the tab, hiding the panel or leaving Create stops it.
- The tab's player loads the first time the tab is opened, so Create's startup is unchanged.
- The credits stay on the Sounds page.

### Reference tab

*Added 2026-11-23 (Wyatt), #88.* A sixth tab, **Reference**, after Sounds: browse, search and read Strudel's function reference at the player's pinned version, and Copy or Insert a function's examples (Insert follows the rules above; nothing plays). Spec: [Strudel reference tab](../strudel-reference/README.md).

### Keys drawer

*Added 2026-11-23 (Wyatt), #100 (implemented in #103–#106).* A **Keys** toggle in the editor toolbar opens a drawer under the editor with a virtual keyboard: pick a sound and a scale, play notes or scale chords, record a take live, and insert it at the cursor. Spec: [Keys](../virtual-keyboard/README.md).

### Visual area

*Added 2026-11-30 (Wyatt), [#128](https://github.com/wygarner/streusel/issues/128) (implemented in [#130](https://github.com/wygarner/streusel/pull/130)).* While a track that draws a Strudel visual ([Code standard §8](../code-standard/README.md#8-visuals)) plays:

- **Desktop, panel shown:** the visual is at the bottom of the side panel's column, under the tab content and at the panel's width, whichever tab is selected. The tab content shrinks to make room and still scrolls on its own.
- **Desktop, panel hidden, and phone width:** the visual is below the editor and the Keys drawer. It isn't in the phone panel sheet.
- Its height is the same as before #128. There is no resize handle and no stored preference.
- Hiding, showing or resizing the panel, switching tabs, opening or closing Keys, or crossing the phone breakpoint moves or resizes the visual without stopping or restarting playback.
- "Click to start audio" stays under the editor in every layout.
- A track without a visual shows nothing extra, and Stop gives the space back.

Brief: [tasks/visual-below-side-panel](../../../../tasks/visual-below-side-panel/product-brief.md).

### Seek bar

*Added 2026-12-01 (Wyatt), [#173](https://github.com/wygarner/streusel/issues/173).* A row between the toolbar and the editor shows the playing position and any named sections, and the user can seek, pause and resume. Spec: [Create seek bar](../create-seek-bar/README.md).

### Hover docs

*Added 2026-12-01 (Wyatt), [#178](https://github.com/wygarner/streusel/issues/178).* Resting the pointer on a Strudel function name in the editor, or pressing Ctrl/Cmd+K Ctrl/Cmd+I, shows its reference entry in a card, with a link to open it in the Reference tab. A **Hover docs** toggle in the toolbar turns pointer cards off. Spec: [Editor hover docs](../editor-hover-docs/README.md).

### Find and replace

*Added 2026-12-01 (Wyatt), [#187](https://github.com/wygarner/streusel/issues/187).* Cmd/Ctrl+F opens a compact find and replace widget at the top right of the editor, laid out like VS Code's. Spec: [Editor find widget](../editor-find-widget/README.md).

## Non-goals

- Changing how audio conversion works, or moving it back into Create.
- New AI providers, a server-side AI proxy, a server-held key, or saved chat history of any kind.
- Letting the agent read other tracks, patterns, imports, sounds or the player's output, or play audio and "listen". The agent sees only the conversation and the current file. *(Superseded for tracks, patterns, imports and sounds by [Create Agent](../create-agent/README.md), operator decision 2026-11-20. Playing or listening stays out of scope.)*
- Showing AI changes as a diff that the user approves before they apply. Changes apply directly and can be undone.
- Several open files or tabs in the editor, split editors, or a file tree.
- Editing a pattern in place, folders or tags for patterns, sharing patterns, or a built-in library of starter snippets.
- Renaming or deleting tracks and imports from the panel. That stays on their pages.
- Previewing or playing tracks, imports or patterns from the panel.
- Changes to the player sandbox, its CSP, or how the AI key is stored.
- Putting track code, track names, upload filenames, prompts or chat content in a URL.
- Public sharing links, accounts, cross-instance track links or keeping an unsaved draft in the URL or browser storage.
- Custom wording for the browser-controlled reload, close-tab, close-window or browser-exit warning.

## Acceptance criteria

**Layout**

1. Opening Create in any way (nav item, link, reload, Back, Forward) shows the side navigation collapsed to its rail. Leaving Create shows the navigation in the user's remembered state, and `streusel.navCollapsed` is not changed by the automatic collapse.
2. On Create, the editor and panel fill the content area with no page-level scrolling at common desktop sizes. The editor and panel scroll on their own.
3. Every control Create had before (Play, Stop, player status, New, Save, Copy, Download, current-track name and unsaved indicator) is in the editor toolbar and works as before. The existing web, saved-track, AI and player-isolation tests pass or are updated only to find the controls in their new place.
4. The panel can be resized by dragging and with the keyboard, within minimum and maximum widths. It can be hidden and shown. Its width and visibility survive a reload.
5. The panel has the tabs Chat, Tracks, Patterns and Imports in that order (since followed by Sounds and Reference), with correct tab semantics. Switching tabs keeps each tab's state.
6. At phone width the editor is full width, the panel opens and closes as a sheet, and nothing scrolls sideways.
7. The editor code, current track, chat conversation and panel state survive going to another page and back while the app stays open. Playback stops on leaving, as today.

**Chat**

8. With no key, Chat shows how to add one. With a key, the user can hold a multi-turn conversation in which each request includes the conversation so far and the file's current contents, including manual edits made between turns.
9. A reply that changes code streams into the editor, never starts playback, and is one undo step. The latest AI change can be reverted from the chat, which restores the file exactly as it was before that change.
10. A reply can answer without changing the file, and then the file is untouched.
11. While a reply streams, the editor is read-only and Stop is available. Stopping restores the file to how it was before that reply.
12. New, opening another track, Clear chat and reload each clear the conversation. Tests show the conversation is never written to browser storage and never sent to the Streusel API.
13. Tests show the key, the messages and the replies never appear in any request to the Streusel API, in logs, or in any message to the player.
14. Error categories show the existing messages. A failed turn leaves the file unchanged and keeps the conversation.
15. The AI eval harness covers multi-turn editing with versioned fixtures (non-blocking, like today). It checks at least: output parses and evaluates headlessly, and an edit request changes what was asked while keeping the rest of the pattern evaluating.

**Tracks and Imports tabs**

16. Tracks lists Library tracks and Imports lists imports, newest first, each with search that ignores case and matches parts of names. A track saved from the toolbar, or a conversion finished while on Create, appears without a reload.
17. Insert puts the item's code exactly as saved at the cursor, or in place of the selection, as one undo step. It does not change which track is current, marks the file as having unsaved changes, and never plays.
18. Open behaves exactly like Open on the Library and Imports pages, including the unsaved-changes prompt and opening an import as a copy. It never plays, and it clears the chat.
19. Empty, loading and error states match the Library and Imports pages, with links to those pages.

**Patterns tab**

20. With code selected, Save as pattern saves exactly the selection under a valid, unique name. With nothing selected, it is unavailable and explains why. Duplicate or invalid names are rejected with a clear message, and nothing is overwritten.
21. Saved patterns are listed newest first with their first lines shown as text, can be searched, inserted, renamed and deleted after confirmation, and survive a reload, another browser on the same instance, and a stack restart or upgrade.
22. Patterns never appear on the Library or Imports pages or tabs, and tracks never appear in Patterns.
23. Failed pattern actions show an error and lose nothing in the editor. When the operator token is enabled, pattern actions require it, as every other API action does.

**Across the page**

24. No tab evaluates, plays or previews code. The parent app still contains no pattern evaluator, and the player-sandbox isolation e2e passes. Inserted and AI-written code reaches the player only when the user presses Play.
25. Pattern names and code, track names and code, and chat content never appear in logs, metrics or error reports.
26. Everything on the page works with the keyboard alone, and every control has an accessible name.

**Visual area (#128)**

27. On desktop with the panel shown, playing a track with a supported visual shows it under the panel's tab content, at the panel's width. The editor and the Keys drawer keep the height they have without a visual.
28. The selected tab's content still scrolls above the visual, and its controls, including the chat input, stay reachable. The page doesn't scroll.
29. On desktop with the panel hidden, and at phone width, the visual shows below the editor and the Keys drawer.
30. While a track with a visual plays, hiding, showing or resizing the panel, switching tabs, opening or closing Keys, and crossing the phone breakpoint in both directions do not stop or restart playback. The visual keeps drawing, without staying stretched or cut off.
31. Stop removes the visual and gives the tab content its space back. A track without a visual shows nothing extra in either place.
32. "Click to start audio" appears under the editor and works with the panel shown, hidden, and at phone width. The player-sandbox e2e passes unchanged, and nothing new is stored or logged.

**Track URLs and unsaved changes**

33. Opening a Library track or Import in Create puts an opaque identifier for that saved item in the URL. The URL contains no track code, track name, upload filename, prompt or chat content. Insert leaves the current URL unchanged.
34. Saving an untitled file or imported copy updates the URL to the resulting Library track without reloading Create, losing editor or chat state, starting playback, or showing a leave-page warning. New returns to the base Create URL.
35. Opening or reloading a valid track URL loads the saved item without playing it. A deleted or unavailable item shows a not-found state and a start-new action without substituting another track.
36. With no unsaved changes, navigation, Back and Forward, reload and closing proceed without a warning.
37. With unsaved changes, every attempt to leave Create or replace the current file warns first. App-controlled navigation offers Stay and Leave without saving; Stay and dismissal preserve the URL and all in-memory workspace state. Browser-controlled reload and exit use the browser's native warning.
38. The warning follows the same dirty state as the visible unsaved indicator across manual, Insert, AI, Keys and slider edits, undo, successful and failed saves, imported copies and untitled files. Chat, playback and UI-preference changes alone do not mark the file unsaved.
39. Choosing Leave without saving performs the originally requested navigation exactly once. Choosing Stay never changes browser history or causes a delayed navigation on the next action.
40. URL handling and leave-page protection do not evaluate or play code, send anything to the AI provider, change the player sandbox, retain uploaded audio, or add track content to logs or browser storage.

## Privacy and security

- **The AI key stays in the browser.** Chat uses the existing key store. The key goes only to the provider, never to Streusel's API or the player.
- **Chat content.**
  - Messages, replies and the file contents sent as context go directly from the browser to Anthropic, as in #8.
  - They are sensitive user content. They are never sent to Streusel's server, never stored (in memory only, cleared as described), never logged, and never sent to the player.
  - A multi-turn chat sends more of the user's code to the provider per request than the one-shot form did. It is still only the current file and the conversation, and the user starts every request.
- **Untrusted code stays sandboxed.** AI output, inserted tracks, imports and patterns are all untrusted code. They could have been edited on disk outside Streusel. They are inserted into the editor as text and run only in the opaque-origin player when the user presses Play. No tab evaluates or previews code.
- **New stored data on the server: patterns.**
  - Patterns are user-authored code kept on the operator's machine, like saved tracks.
  - They hold only the code the user selected and a name the user typed, never audio, upload filenames or chat content.
  - Pattern names may contain song or artist names, so they are treated like track names: never logged, excluded from git by default, and covered by the hosted backup. If they are not covered, the docs must say so.
  - Engineering records the change in [architecture.md](../../../system-docs/engineering/architecture.md) (Saved tracks row) and [stack.md](../../../system-docs/engineering/stack.md) (backup row).
- **New stored data in the browser.** Panel width and whether the panel is shown are non-sensitive UI preferences. Engineering adds them to the browser-storage table in [configuration-and-secrets.md](../../../system-docs/security/configuration-and-secrets.md). Nothing else new is stored in the browser: no chat, no selected tab, no search text.
- **Track URL.** Browser history receives only an opaque saved-item identifier. Track code, names, upload filenames, prompts and chat content never enter the URL. The URL is navigation state, not a public share link or authorization boundary; Streusel remains localhost-only with no accounts. Engineering must confirm that request and error logging cannot turn the identifier into logged user content.
- **Unsaved work remains in memory.** The warning does not persist drafts or chat. It only gives the user a choice before existing in-memory work is discarded. The current file must not be copied into browser storage to implement it.
- **Audio is unaffected.** This feature does not touch uploads, conversion or the deletion guarantees.
- **Access.** There are no accounts. Anyone past the instance's gate can see and manage all patterns, the same as tracks.

## Decisions and assumptions

- **Decision (Wyatt, 2026-11-19):** Create collapses the side navigation on arrival. The page is a full-screen editor with a resizable right panel whose tabs are Chat, Tracks, Patterns and Imports.
- **Decision (Wyatt, 2026-11-19):** Patterns are **user-saved snippets**, a new saved collection on the instance. There are no built-in starter snippets in v1.
- **Decision (Wyatt, 2026-11-19):** Tracks and Imports offer both **Insert** (at the cursor, or replacing the selection) and **Open** (replace the current file, with a prompt when there are unsaved changes).
- **Decision (Wyatt, 2026-11-20):** the panel gets a fifth tab, **Sounds**. Its Insert puts the sound's name inline at the cursor (not a starter line).
- **Decision (Wyatt, 2026-11-23):** the panel gets a sixth tab, **Reference** (functions only; Copy and Insert, no playback). See [Strudel reference tab](../strudel-reference/README.md).
- **Decision (Wyatt, 2026-11-30, #128):** the visual is shown **below the side panel** on desktop instead of below the editor and Keys. With the panel hidden, or at phone width, it stays below the editor and Keys. Its height is unchanged, and the audio-start bar stays under the editor.
- **Decision (Wyatt, 2026-11-30):** the current saved track is represented in Create's URL, and users are warned before refreshing or navigating away from Create with unsaved changes.
- **Decision (Wyatt, 2026-11-19):** Chat **applies AI changes directly** to the file, streaming, with undo. There is no diff to approve.
- **Decision (carried from #8):** Anthropic only, the key stays in the browser, AI output never auto-plays, and there is no prompt or completion history.
- **Assumptions:** these are marked inline above. The main ones:
  - the automatic collapse doesn't change the saved nav preference;
  - panel width and visibility are remembered, and the selected tab is not;
  - Revert covers only the latest AI change;
  - Stop restores the pre-reply file;
  - Open and New clear the chat;
  - a pattern needs a selection, and has no edit-in-place;
  - a mid-line Insert starts on a new line.
  - "track in the URL" means an opaque identifier for a saved Library track or Import, never code or a user-visible name;
  - the existing toolbar unsaved indicator defines when the warning is active;
  - app-controlled warnings use Stay and Leave without saving, while browser-controlled exits use the browser's native warning.
- **For engineering, not product:**
  - how the agent edits the file: whole-file rewrite or targeted edits, as long as the user sees the change stream in and can undo it;
  - the prompt and the multi-turn eval fixtures in `packages/prompts`;
  - how conversation length is managed;
  - the editor component and how its undo history is integrated;
  - the resize component and exact sizes;
  - the patterns API shape, storage layout, naming-to-file mapping and shared-contract changes, reusing the saved-tracks approach where it fits;
  - how lists refresh;
  - how the automatic nav collapse is kept separate from the stored preference;
  - the order of work relative to the saved-tracks web client.
  - the URL shape and identifier format, URL/history synchronization, initial-load sequencing, unavailable-track lookup, and integration with router and browser lifecycle events;
  - how one dirty-state source is shared by the toolbar, replacement confirmations and leave-page protection without changing the user-visible rules above.

## Open product questions

1. Should the agent be told about the user's selection, for example "change only the selected lines", in a later version?
2. Should the agent be allowed to see the user's saved patterns, or the sound list, so it can reuse them? This is out of scope now and would send more user content to the provider. **Answered (2026-11-20): yes, as read-only tools. See [Create Agent](../create-agent/README.md).**
3. Should patterns get their own page later, with edit-in-place, or is the panel enough?
4. Should the app open on Create with the panel, or on Library, now that Create is a focused workspace? (Carried from #37 and #40.)

## Risks

- **Dependency on saved tracks.** Tracks, Imports, Save, New and Open rely on the saved-tracks web client (#40, PR 2), which hasn't merged yet. Building Create first means rework.
- **Data loss through AI edits.** Changes apply directly. If undo or Revert misbehaves, especially after the user edits mid-way, the user can lose work. Acceptance criteria 9 and 11 must be tested carefully.
- **More user code sent to the provider.** Multi-turn chat sends the file on every turn. That is acceptable, because the user starts every turn with their own key, but it must stay limited to the current file and conversation.
- **Another kind of stored user content.** Patterns add a second saved collection, with the same path-handling, logging and backup risks as tracks.
- **Small screens.** A full-height editor plus panel is tight on laptops and phones. Minimum widths and the hide toggle must keep the editor usable.
- **Browser warning limitations.** Browsers control whether and how refresh/close warnings appear and do not allow reliable custom wording. The product must not imply otherwise.
- **History loops or duplicate actions.** Cancelled Back/Forward navigation can corrupt history or make a later action navigate unexpectedly if state coordination is wrong.
- **URL privacy regression.** Using names or code instead of an opaque identifier would place user content in browser history and potentially request logs.
- **Stale or unavailable links.** A bookmarked track can later be renamed or deleted; stable identifiers and the not-found behavior need deliberate engineering design.

## Related constraints

- [Architecture](../../../system-docs/engineering/architecture.md): AI features (BYO key from the browser), running untrusted code, Saved tracks, logging rules
- [Stack](../../../system-docs/engineering/stack.md): `@strudel/codemirror`, shadcn/ui, AI provider access, backup row
- [Player sandbox](../../../system-docs/engineering/player-sandbox.md)
- [Configuration and secrets: browser storage](../../../system-docs/security/configuration-and-secrets.md)
- [Side navigation](../side-navigation/README.md) · [Saved tracks](../saved-tracks/README.md) · [AI-assisted track creation](../ai-assisted-track-creation/README.md) · [Sounds page](../strudel-sound-parity/README.md)
