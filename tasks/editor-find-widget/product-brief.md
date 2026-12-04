---
title: "Editor: VS Code-style find widget"
type: enhancement
issue: 187
status: approved
---

# Product brief: editor find widget

**Source request (Wyatt, 2026-12-01), summarized:** style the code editor's text finder (Cmd+F) like VS Code's.

**Durable product doc:** [Editor find widget](../../docs/product-docs/features/editor-find-widget/README.md) (the full spec and acceptance criteria 1–11). Also [Create workspace § Find and replace](../../docs/product-docs/features/create-workspace/README.md#find-and-replace).

**Issue:** [#187](https://github.com/wygarner/streusel/issues/187)

**Relevant system docs:** [architecture.md](../../docs/system-docs/engineering/architecture.md), [stack.md](../../docs/system-docs/engineering/stack.md) (plain CodeMirror, shadcn/ui and Tailwind tokens), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) (nothing new).

## Problem and outcome

Cmd+F opens CodeMirror's stock bottom bar, with checkboxes and text buttons. It looks out of place and is laid out differently from what users expect. Afterwards, find and replace is a compact widget at the top right of the editor that works like VS Code's, with Streusel's styling.

## Scope

- A floating find widget: chevron, find field with `Aa`, whole-word and `.*` toggles, "N of M" match count, previous and next, and close.
- A replace row behind the chevron: replace field, Replace and Replace all.
- Match highlight colours that work in both themes.
- Keyboard behaviour: Enter/Shift+Enter, Escape, the existing F3/Cmd+G shortcuts, and refocusing on Cmd+F.

## Non-goals

Find in selection, preserve case, search history, scrollbar match markers, searching beyond the open file, changing go-to-line, and using VS Code's icons or colours.

## User-visible requirements

1. Cmd/Ctrl+F opens the widget at the top right over the code. No bottom bar.
2. Live matches with a current-match emphasis and an "N of M" / "No results" count.
3. The option toggles and navigation work as in VS Code, wrapping at both ends of the file.
4. Replace and Replace all work, are undoable (Replace all is one step), mark the track unsaved, and are disabled while the editor is read-only.
5. Escape returns focus to the editor. The query is remembered while the app is open.
6. Light and dark themes, phone width and accessibility are covered.

Acceptance criteria: 1–11 in the durable doc.

## Assumptions and decisions

- Replace stays, behind the chevron.
- A shortcut that opens replace directly is optional.
- The query is remembered in memory only.
- VS Code is a layout and interaction reference. The styling uses Streusel's tokens.

## Open questions

None blocking.

## Risks

- Highlight colours could clash with the active line, selections or playback highlights.
- The widget overlays code at the top right of the editor.
