---
title: "Create: show Strudel function docs on hover in the editor"
type: enhancement
issue: 178
status: ready for engineering
---

# Product brief: Editor hover docs

- **Durable doc:** [Editor hover docs](../../docs/product-docs/features/editor-hover-docs/README.md) (acceptance criteria 1–14)
- **Issue:** [#178](https://github.com/wygarner/streusel/issues/178)
- **System docs:** [architecture](../../docs/system-docs/engineering/architecture.md), [stack](../../docs/system-docs/engineering/stack.md), [player sandbox](../../docs/system-docs/engineering/player-sandbox.md), [configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md)

## Source request

The operator asked (2026-12-01) for tooltips like VS Code's when the user hovers over code.

## Problem and outcome

To check what a function in their code does, the user has to leave the editor for the Reference tab and search. Resting the pointer on a Strudel function name, or pressing a shortcut at the cursor, should show a VS Code-style card with that function's documentation from the bundled reference, with a link to the full entry.

## Scope

- Hover cards for Strudel function names and synonyms in Create's editor, at the player's pinned version.
- The card shows the name, synonyms, parameters, description, first example, **Open in Reference** and **View on strudel.cc**.
- VS Code-like show and close rules: a short delay, the card stays open when the pointer moves onto it, and it closes on Escape, typing, scrolling or a content change.
- A keyboard shortcut for the name at the cursor, with focus and screen-reader support.
- A **Hover docs** toggle in the editor toolbar turns pointer hover cards on and off. It is on by default and remembered across reloads as a UI preference (added 2026-12-01 by Wyatt).

## Non-goals

Autocomplete and signature help; errors on hover; strings, sound names and mini-notation; the user's own variables; touch; settings beyond the on/off toggle; cards outside the editor; any network fetch.

## Acceptance criteria

See the [durable doc](../../docs/product-docs/features/editor-hover-docs/README.md#acceptance-criteria). In short: cards appear only for documented names (synonyms resolve to the main function), match the Reference tab's content, follow the show and close rules, and Open in Reference lands on the function. The keyboard path is accessible. Hovering never edits, plays, evaluates, stores, logs or sends anything. Startup is unchanged and the sandbox e2e passes. The toggle is on by default and turns pointer hover off (the shortcut still works). Its state survives reloads and is the only new stored value.

## Decisions made

- Functions and synonyms only; content reused from the Reference tab's bundled snapshot.
- Read-only card: no Copy, Insert or play; Open in Reference for the full entry.
- A toolbar toggle turns hover cards on and off, on by default and remembered across reloads (Wyatt, 2026-12-01).

## Assumptions

- About half a second of delay; Ctrl/Cmd+K Ctrl/Cmd+I as the shortcut (engineering may change either).
- Only the first example; no navigation between functions inside the card.
- A user variable named like a Strudel function shows Strudel's docs.
- The keyboard shortcut still shows the card when the toggle is off.
- The toggle sits with the editor's other toggles (engineering may move it to an overflow menu at narrow widths).
- No touch support in this iteration.

## For engineering

How to find the hovered name without evaluating code; reuse of `@streusel/strudel-docs` and the description renderer; how Open in Reference drives the panel and tab state; card positioning; shortcut conflicts; lazy loading; the toggle's storage key and its row in the browser-storage table in `configuration-and-secrets.md`.

## Open questions

None blocking. Follow-ups: hover help for sound names and mini-notation; autocomplete.

## Risks

Name collisions with user variables; distracting cards; shortcut clashes; JSDoc formatting quirks; cards covering code in narrow editors; toolbar crowding from the new toggle.
