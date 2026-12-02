---
title: "Create chat: show where the AI changed the code and explain it in Strudel syntax"
type: enhancement
issue: 180
status: ready for engineering
---

# Product brief: see and understand AI changes

- **Durable doc:** [Create chat: see where the AI changed the code](../../docs/product-docs/features/create-chat-change-explain/README.md) (criteria 1–21)
- **Issue:** [#180](https://github.com/wygarner/streusel/issues/180)
- **Related:** [Create workspace § Chat tab](../../docs/product-docs/features/create-workspace/README.md#chat-tab), [Create Agent](../../docs/product-docs/features/create-agent/README.md), [Playback highlighting](../../docs/product-docs/features/playback-highlighting/README.md), [targeted edits brief](../create-targeted-edits/product-brief.md)
- **System docs:** [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md), [packages/prompts/README.md](../../packages/prompts/README.md)

## Source request

The operator asked (2026-12-01) for excellent UX so the user can see where an AI chat change landed, and for the chat to explain how the change works using Strudel syntax.

## Problem and outcome

Targeted edits (#171) keep scroll and cursor still, so a change can land off-screen unnoticed, and small in-line edits are easy to miss. Replies say what changed in plain text, not how the Strudel code works. Outcome: the user sees each change marked, can jump to it, and learns the syntax from the reply.

## Scope

1. **Change marks** in the editor: gutter bar and line tint for added/changed lines, a stronger tint on the changed text within a line, a marker where lines were removed. One pulse on arrival (none with reduced motion). Marks last until the next AI change, the user edits that place, Revert/undo, Clear chat/New/open, or dismiss.
2. **Change bar** at the editor's top edge: count, off-screen hint, ↑ ↓ to move between changes, ✕ to dismiss.
3. **Change chips** in the latest reply: one per change with line numbers and a short label; click to jump and flash.
4. **Explanation in Strudel syntax** in every code-changing reply: one summary sentence, then a short note per change quoting the applied code as inline code and explaining its syntax; strudel.cc links where useful; no repeats; user can ask for less or more. Whole-file writes get a walkthrough of the main parts instead of marks.
5. **Chat renders** inline code and code blocks safely, display only.

## Non-goals

Approve/reject or per-edit accept; side-by-side diff; marks for non-AI edits; saved marks or history; running or inserting code from chat; settings toggles; auto-scroll.

## Key acceptance criteria

See the durable doc for all 21. The most important:

- Marks never change code, cursor, selection, scroll, undo or unsaved state, and are never stored (5).
- Scroll and cursor move only when the user uses the bar or a chip (10).
- Chips never jump to unrelated code after the user edits (12).
- Every quoted snippet appears in the applied code; failed or stopped changes show no marks and claim no change (15, 18).
- A new prompt version with eval checks for the explanation; existing checks still pass (20).
- No HTML or scripts can be injected through reply rendering (21).

## Decisions made

- Operator (2026-12-01): show where changes land; explain every code change in Strudel syntax. Supersedes "teach only on request" for code-changing replies.
- Unchanged: direct apply with one undo step, Revert, Stop, never plays, no approval step.

## Assumptions

Marks persist (not fade) until cleared as above; chips only on the latest change; whole-file writes get no marks; about one or two sentences per change (around 120 words for a typical reply); no settings in v1; scrollbar ticks and a keyboard shortcut are nice-to-have.

## For engineering

Mapping edits to line and in-line ranges; tracking marks through later edits; tying chips to edits and labels (for example a label on each edit block); prompt version and reply format; safe markdown subset; styling alongside playback highlights; doc updates.

## Open questions

1. Chips for the parts of a whole-file walkthrough?
2. Should redo bring marks back?
3. Copy/Insert buttons on chat code blocks later?

## Risks

Explanations not matching the applied code; longer and costlier replies; clutter with playback highlights and sliders; marks drifting after edits; injected content in rendered replies.
