---
title: "Create editor: minimap instead of scrollbar, VS Code-style variables, definition labels, playlist lane jump"
type: enhancement
issue: 206
status: approved
---

# Product brief: Create editor code navigation

**Source request (operator, 2026-12-02), summarized:** remove the editor's scrollbar and use only the minimap. Make hovering and clicking defined or referenced variables behave like VS Code. Show all defined variables on the minimap like MARK headings. Let the user jump from an instrument in a playlist page to the instrument itself.

**Durable product doc:** [Create editor navigation § 5–8](../../docs/product-docs/features/create-editor-navigation/README.md#5-the-minimap-replaces-the-scrollbar-206), acceptance criteria 15–24.

**Issue:** [#206](https://github.com/wygarner/streusel/issues/206)

**Relevant system docs:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code), [stack.md](../../docs/system-docs/engineering/stack.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md).

## Problem and outcome

In a long playlist-layout track, the user reads a lane name or a clip name and has to scroll and search to find what it is. Afterwards they can hover to see a definition, Cmd/Ctrl+click to go to it and come back, see every top-level definition on the minimap, and jump from a playlist lane straight to its clip. The minimap replaces the scrollbar.

## Scope

§5 (no scrollbar while the minimap is shown), §6 (hover card, go to definition, F12, Cmd/Ctrl underline, occurrence highlight, Go Back), §7 (definition labels and the hover tooltip on the minimap), §8 (lane name → clip).

## Non-goals

Find all references, rename, peek, cross-file or Strudel-source navigation, and a keyboard outline.

## Decisions already made

- **Lane jump goes straight to the clip.** One clip variable → its definition. A clips variable → that definition. Several inline clips → the lanes-table entry. *(Wyatt, 2026-12-02)*
- **Definition labels that would overlap are hidden.** MARK labels always win, and a tooltip on minimap hover finds the hidden ones. *(Wyatt, 2026-12-02)*
- Resolution follows JavaScript scopes and uses the syntax tree only. Nothing is evaluated, logged or stored.

## Assumptions

- The native scrollbar stays at phone width.
- File-defined names shadow Strudel hover docs, and one Hover docs toggle covers both kinds of card.
- Go Back uses VS Code's keys (Ctrl+- on Mac, Alt+← elsewhere), with a fallback chosen by engineering if a key can't be captured.
- A hover card shows at most 8 lines.

## Open questions

None blocking.

## Risks

- Hover docs and definition cards compete for the same hover, so precedence must be exact.
- Cmd+click conflicts with CodeMirror's multi-cursor (Alt/Cmd+click adds a cursor in `basicSetup`).
- Minimap label density in long files.
