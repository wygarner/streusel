---
title: "Create editor: hover a step letter in a playlist row to browse the lane's clips and their instruments"
type: enhancement
issue: 213
status: approved
---

# Product brief: playlist step cards

**Source request (operator, 2026-12-02), summarized:** hovering a letter in a playlist object shows a tooltip with the clips in that lane. From the tooltip the user can drill through the clips and view the instrument definitions.

**Durable product doc:** [Create editor navigation §9](../../docs/product-docs/features/create-editor-navigation/README.md#9-hover-a-step-letter-to-browse-the-lanes-clips-213), acceptance criteria 25–30. Builds on §6 (definition cards) and §8 (lanes tables, playlist pages, lane names).

**Issue:** [#213](https://github.com/wygarner/streusel/issues/213)

**Relevant system docs:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code), [stack.md](../../docs/system-docs/engineering/stack.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md).

## Problem and outcome

In a playlist-layout track, a row like `fills: "- - s t"` says *when* each clip plays but not *what* `s` and `t` are. Today the user has to Cmd/Ctrl+click the lane name, find the lanes entry, then follow each clip and each instrument by hand. Afterwards, hovering `s` shows every clip in the lane with `s` marked, and the user can open a clip, see its code and the instruments it uses, open those, and step back, all without leaving the row.

## Scope

- Step-letter detection inside playlist-page row strings, resolved through the lanes table (§8 rules).
- Lane card: clip list → clip definition + names it uses → their definitions, with breadcrumb, Back and cycle protection.
- Interactive hover card that stays open while used; keyboard operable once focused.
- Go to definition from any level; Cmd/Ctrl+click and F12 on a step letter.

## Non-goals

Previewing or auditioning clips, editing from the card, showing which bars use each clip, lane cards outside recognised playlist pages, and changes to the lane-name card (§8).

## Decisions already made

- Classified as an **enhancement** of Create editor navigation; documented as §9 of the existing feature doc, not a new feature directory.
- Lane recognition, clip resolution and "file-defined name" reuse the #206 rules (§6, §8): syntax tree only, nothing evaluated, logged or stored.

## Assumptions (to confirm or correct)

- **"Instrument" = any file-defined name a clip references**, followed recursively. No special instrument convention.
- A letter that isn't a key of the lane's clips shows no card.
- A `clips` variable that isn't an object literal falls back to its §6 definition card.
- The card closes on leave, Escape, typing or scroll, and each hover starts fresh at the lane list.
- Cmd/Ctrl+click / F12 on a step letter goes to its clip, consistent with §8.
- The Hover docs toggle also governs lane cards.

## Open questions

1. Is "instrument" any referenced name (assumed), or a specific kind of definition such as those under an `// MARK: INSTRUMENTS` heading?
2. For engineering: how the existing hover tooltip becomes interactive (staying open, focus, keyboard) without fighting CodeMirror's hover handling.

## Risks

- **Hover stability:** moving the pointer from a one-character letter into the card can close it; the close delay and hit area need care.
- **Mini-notation parsing:** rows may use `*`, `[ ]`, `< >` and multi-character keys; step detection must not misfire on rests or operators.
- **Precedence** with Strudel hover docs and the §6/§8 cards inside the same string.
- **Deep or wide chains** (an instrument object with many referenced names) can make the card long; it needs a size cap and scrolling.
