# Strudel reference tab

**Issue:** [#88](https://github.com/wygarner/streusel/issues/88)  
**Status:** Implemented (#88). Product brief: [tasks/strudel-reference/product-brief.md](../../../../tasks/strudel-reference/product-brief.md)  
**Part of:** [Create workspace](../create-workspace/README.md) side panel

## User problem and outcome

People writing Strudel in Create have to leave the app to look up a function on strudel.cc. There they may read docs for a different Strudel version than the one Streusel's player runs. The Create agent can look functions up, but only by asking it.

**Outcome:** a **Reference** tab in Create's side panel where the user can browse, search and read every Strudel function the player supports, next to their code. They can copy a function's examples or insert them at the cursor.

## Target user

The single operator writing or editing Strudel code in Create, from beginners learning what functions exist to experienced users checking a parameter.

## Product behavior

### Placement

- A sixth tab, **Reference**, after Sounds. It follows the panel's existing tab rules: keyboard accessible, its state (search text, the open function, scroll position) is kept while switching tabs, and it works in the phone-width sheet.
- Its content loads the first time the tab is opened, so Create's startup is unchanged.

### Content

- **Functions only:** Strudel's API reference for the packages the player loads, at the **same pinned Strudel version as the player** (1.2.6 today, about 400 functions). This is the snapshot Streusel already bundles for the Create agent.
- Guides, workshop, recipes and other documentation pages are not shown.
- Internal helpers (names starting with `_`) and entries with no description and no examples are left out *(assumption)*.

### Browse and navigate

- **Browse:** functions are grouped by topic (for example effects, tonal, visuals), with an A–Z list inside each group. *(Assumption: topics follow the strudel.cc page each function belongs to. Functions with no page go in an "Other" group.)*
- **Open a function** to see its detail:
  - name, and synonyms (for example `lpf`: `cutoff`, `ctf`, `lp`);
  - description, with formatting (bold, code, lists, paragraphs);
  - parameters, each with its name, type and description;
  - examples, shown as code;
  - the package it comes from;
  - a link, **View on strudel.cc**, that opens strudel.cc in a new browser tab.
- **Navigate within the tab:** a function name mentioned in another function's description or synonyms opens that function in the tab. **Back** returns to the previous function or list, keeping the earlier search and scroll position.

### Search

- One search box. It matches function names and synonyms, case-insensitively and by part of a name, and also matches words in descriptions.
- An exact name or synonym ranks first. For example, `cutoff` finds `lpf` first, and `.lpf` finds `lpf`.
- With no match: "No functions match", with **Clear search**.
- Results update as the user types.

### Examples: Copy and Insert

- Each example has **Copy** and **Insert**.
- **Insert** follows Create's [insert rules](../create-workspace/README.md#inserting-and-opening). It puts the example's code into the editor at the cursor, or replaces the selection. A mid-line insert starts on a new line. One Insert is one undo step. The current track gets unsaved changes, and focus returns to the editor after the inserted code.
- **Nothing plays from the tab.** An inserted example runs only when the user presses Play, in the sandboxed player, like any other code.
- Examples are inserted exactly as written in Strudel's docs. Strudel's own example comments are kept.

## Non-goals

- Guides, workshop, recipes and "understand" pages (they may come later).
- Playing or previewing examples from the tab.
- Looking up the function under the editor cursor, hover tooltips or autocomplete in the editor (possible later work). Hover help is now specified separately: [Editor hover docs](../editor-hover-docs/README.md) (#178).
- Fetching anything from strudel.cc or any other site. Content is bundled and works offline.
- Documentation for Streusel itself, or for packages the player doesn't load (MIDI/OSC, Hydra, Csound and so on).
- Editing, bookmarking or annotating reference entries.
- Changes to the Create agent's lookups.

## Acceptance criteria

1. Create's panel has a **Reference** tab after Sounds, with correct tab semantics. It keeps its search, open function and scroll position when the user switches tabs. It works in the phone-width sheet, and nothing scrolls sideways.
2. The tab's content isn't loaded until the tab is first opened. Create's startup is unchanged.
3. The tab lists every documented function from the bundled snapshot, grouped by topic. Each function shows its name, synonyms, description, parameters, examples, package and a strudel.cc link that opens in a new browser tab.
4. Search finds functions by name, synonym (`cutoff` finds `lpf` first) and part of a name, ignoring case, and also by description words. No match shows "No functions match" with Clear search.
5. A function mentioned in a description or synonym opens in the tab, and Back returns to the previous view with its search and scroll intact.
6. Copy puts an example's exact text on the clipboard. Insert puts it at the cursor, or replaces the selection, as one undo step. A mid-line Insert starts on a new line. Nothing plays. The track shows unsaved changes.
7. The reference matches the player's pinned Strudel version. When the pin changes, the reference changes with it.
8. The tab makes no network requests apart from loading the app's own bundled files. The parent app still contains no pattern evaluator, and the player-sandbox isolation e2e passes.
9. Keyboard only: the user can search, open a function, follow a link to another function, go Back, and Copy or Insert an example.

## Privacy and security

- **No new data leaves the machine.** The reference is bundled content. Searching sends nothing to the Streusel API, the AI provider or any third party. The only outbound action is the user's choice to open the strudel.cc link in a new tab.
- **Untrusted code stays sandboxed.** Examples are inserted as text and run only when the user presses Play, in the opaque-origin player. The tab never evaluates code.
- **Rendering.** Descriptions come from Strudel's source and contain light formatting. They must be shown as formatted text without running scripts or loading remote content (engineering to decide how).
- **No new stored data** *(assumption)*: search text and the open function are kept in memory only, like the other tabs.
- **Licensing.** The content is the AGPL-3.0-or-later Strudel snapshot already credited in [third-party content](../../../third-party-content.md). Engineering confirms the notice still covers this new use, since the reference is now shown to the user directly as well as used by the agent.

## Decisions and assumptions

- **Decision (Wyatt, 2026-11-23):** the tab covers **functions only**, not guides.
- **Decision (Wyatt, 2026-11-23):** examples offer **Copy and Insert**. They don't play from the tab.
- **Assumption:** the tab is named "Reference" and sits after Sounds.
- **Assumption:** grouping by topic follows the strudel.cc page each function belongs to, with an "Other" group.
- **Assumption:** internal helpers and entries with no description and no examples are hidden.
- **Assumption:** nothing about the tab is saved across reloads.
- **For engineering, not product:** reuse of `@streusel/strudel-docs` (its search and data) and how it is shared with the agent; how descriptions are rendered safely; how mentions of other functions are detected; the topic list and labels; bundle and lazy-load budgets; the license notice wording.

## Open product questions

None blocking. Possible follow-ups: guide pages in the tab; looking up the function under the editor cursor; previewing examples.

## Risks

- **Formatting quirks.** JSDoc text from Strudel varies (stray HTML, links to strudel.cc pages). Some entries may read awkwardly.
- **Examples out of context.** Many examples are complete expressions. Inserted mid-file, they can leave code that doesn't run until the user adjusts it. The same holds for Tracks and Patterns inserts.
- **Thin entries.** Some functions have short or missing descriptions. Hiding empty ones reduces noise, but users might expect them.
- **Panel crowding.** A sixth tab made the tab bar wider than narrow panels. Resolved by #91: the tabs switch to icons when the labels don't fit.

## Related constraints

- [Architecture](../../../system-docs/engineering/architecture.md): running untrusted code
- [Stack](../../../system-docs/engineering/stack.md): AI provider row (the docs snapshot), component library
- [Player sandbox](../../../system-docs/engineering/player-sandbox.md)
- [Configuration and secrets: browser storage](../../../system-docs/security/configuration-and-secrets.md)
- [Create workspace](../create-workspace/README.md) · [Create agent § Content sources](../create-agent/README.md#content-sources) · [Third-party content](../../../third-party-content.md)
