# Editor find widget: find and replace styled like VS Code

**Issue:** [#187](https://github.com/wygarner/streusel/issues/187)  
**Status:** Implemented in [#189](https://github.com/wygarner/streusel/pull/189). Product brief: [tasks/editor-find-widget/product-brief.md](../../../../tasks/editor-find-widget/product-brief.md)  
**Builds on:** [Create workspace](../create-workspace/README.md) (#46)

## User problem and outcome

Pressing Cmd+F (Ctrl+F on Windows and Linux) in Create's code editor opens CodeMirror's stock search panel: a full-width bar along the bottom of the editor with plain checkboxes and text buttons ("next", "previous", "all", "match case", "regexp", "by word", "replace", "replace all"). It doesn't match the rest of the workspace, it takes a full row of editor height, and it is laid out differently from the find widget most people already know from their code editor.

**Outcome:** find and replace looks and works like VS Code's find widget. A compact box floats at the top right of the editor. Its controls are icon buttons and toggles, and it shows how many matches there are. Streusel's own colours and type are used throughout.

## Target user

Anyone editing a track in Create who searches the code: renaming a sound everywhere, jumping to a pattern name, or finding every use of a function.

## Product behavior

### Opening and closing

- **Cmd/Ctrl+F** with focus in the editor opens the widget and focuses the find field, with its text selected. If text on one line is selected in the editor, that text becomes the query.
- Pressing Cmd/Ctrl+F while the widget is open focuses its find field again and selects the text.
- **Escape** in the widget, or its **close** button, closes it and returns focus to the editor. The cursor stays on the match that was current when the widget closed.
- The query and option toggles are remembered while the app stays open and are shown again the next time the widget opens. Nothing is saved to disk or the server.

### Layout

- A compact box anchored to the **top right** of the editor, overlaying the code. It doesn't push the code down or take a row of its own.
- It has a small shadow and a border, and follows the app's light or dark theme through the existing design tokens. It must not look like a copy of VS Code's colours or icons: the layout and behaviour are the reference, and the styling is Streusel's.
- **Find row**, left to right:
  - a **chevron** toggle that shows or hides the replace row;
  - the **find field**, with three toggle buttons inside its right edge: **Match case** (`Aa`), **Match whole word** (`ab` underlined) and **Use regular expression** (`.*`). A toggle that is on looks pressed (highlighted);
  - a **match count**: "3 of 12", or "No results" when the query has no matches. With an empty query, the count is blank;
  - **Previous match** (up arrow) and **Next match** (down arrow) icon buttons;
  - a **Close** (×) icon button.
- **Replace row** (hidden by default, shown by the chevron), aligned under the find field:
  - the **replace field**;
  - **Replace** (replaces the current match and moves to the next) and **Replace all** icon buttons.
- The widget fits inside the editor. When the editor is narrower than the widget (phone width, or a wide side panel), it shrinks to the editor's width and the find field gets narrower. Nothing scrolls sideways.

### Searching

- Matches update as the user types. Every match in the file is highlighted, and the current match is highlighted more strongly. Both highlights are visible in light and dark themes and stay distinguishable from the active line, the selection and playback highlights.
- **Enter** in the find field goes to the next match, and **Shift+Enter** to the previous one. Both wrap around the end and start of the file. The editor scrolls to keep the current match in view.
- F3 / Shift+F3 and Cmd/Ctrl+G / Cmd/Ctrl+Shift+G also go to the next or previous match, as they do today.
- An invalid regular expression shows no matches and marks the find field as invalid (a red border). It doesn't throw an error or show a dialog.
- **Enter** in the replace field does Replace. **Replace all** is one undo step.

### Interaction with the rest of Create

- **Read-only editor** (while the AI is writing): find still works, and the replace row's field and buttons are disabled.
- Replace edits count as normal edits: they mark the track unsaved and go into undo history.
- Opening the widget never moves keyboard shortcuts away from the editor: once it is closed, every editor shortcut works as before.
- The widget sits above the code, sliders and hover docs, and doesn't hide the editor's focus ring.

### Accessibility

- Every button and toggle has an accessible name and a tooltip naming its keyboard shortcut, where it has one.
- The toggles report their on/off state to assistive tech.
- The match count is announced politely when it changes.
- Tab moves through the widget's controls in visual order.

## Non-goals

- Find in selection, preserving case on replace, and search history.
- Match markers in the scrollbar or minimap.
- Searching across tracks, patterns or the Reference tab.
- A different "go to line" dialog (Cmd/Ctrl+Alt+G stays as it is).
- Changing any other editor behaviour or keyboard shortcut.
- Using VS Code's icon font, colours or other assets.

## Acceptance criteria

1. Cmd/Ctrl+F in the editor opens the widget at the editor's top right, over the code, with the find field focused. No bottom search bar appears.
2. A selection on one line pre-fills the find field. Pressing Cmd/Ctrl+F again refocuses the field and selects its text.
3. Typing highlights all matches, with the current one emphasized, and shows "N of M". With no matches the count reads "No results", and with an empty query it is blank.
4. Enter and Shift+Enter, the arrow buttons, and F3/Cmd+G (with Shift for previous) move between matches, wrapping at both ends and scrolling the match into view.
5. The `Aa`, whole-word and `.*` toggles change the matches immediately and look pressed when on. An invalid regex shows no matches and marks the field invalid, without an error.
6. The chevron shows and hides the replace row. Replace replaces the current match and moves to the next. Replace all replaces every match as one undo step. Both mark the track unsaved.
7. While the editor is read-only, find works and replace is disabled.
8. Escape or × closes the widget and returns focus to the editor. Reopening shows the last query and options.
9. The widget follows light and dark themes using the app's design tokens, and its highlights are distinguishable from the active line, selections and playback highlights.
10. At phone width, or with a wide side panel, the widget stays inside the editor and nothing scrolls sideways.
11. All controls have accessible names and tooltips, the toggles expose their state, the match count is announced, and the controls are reachable with Tab.

## Privacy and security

None. The query and replacement text stay in the browser's memory while the app is open. They are not logged, stored or sent anywhere. The widget never evaluates the code.

## Decisions and assumptions

- *(Decision, Wyatt 2026-12-01)* Style find like VS Code's find widget.
- *(Assumption)* **Replace stays.** The current panel has replace, so dropping it would be a regression. It is hidden behind the chevron, as in VS Code.
- *(Assumption)* The replace row starts hidden. Opening replace directly with a shortcut (VS Code's Cmd+Alt+F) is not required; engineering may add it if it doesn't clash with an existing shortcut.
- *(Assumption)* The query and options are remembered only while the app is open.
- The VS Code look is a layout and interaction reference only. Icons and colours are Streusel's own.

## Open product questions

None blocking.

## Risks

- Highlight colours that are too faint or too strong could clash with the active line (#181), selections or playback highlights.
- The widget could hide code at the top right of the editor. VS Code has the same trade-off, and the user can close the widget.

## Related constraints

- [architecture.md](../../../system-docs/engineering/architecture.md): the editor never evaluates code; nothing here changes that.
- [stack.md](../../../system-docs/engineering/stack.md): plain CodeMirror, shadcn/ui and Tailwind tokens.
