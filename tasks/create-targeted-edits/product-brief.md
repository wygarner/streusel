---
title: Create agent makes targeted edits
type: enhancement
issue: 171
status: in review
---

# Product brief: targeted edits

- **Durable doc:** [Create workspace § Chat tab](../../docs/product-docs/features/create-workspace/README.md#chat-tab)
- **Issue:** [#171](https://github.com/wygarner/streusel/issues/171)

## Problem and outcome

To change anything, the agent resends the complete file, and the editor replaces its whole document. The operator asked (2026-12-01) that a change be targeted instead.

## Requirements

1. A change to an existing file touches only the text it needs to. Cursor and scroll position stay put.
2. The whole file is written only when it is empty, or when the user asks to start over, for a different track, or for a rework of all of it.
3. A reply's edits are one undo step and apply all or none. Revert, Stop and never-plays are unchanged.
4. Edits that don't match are corrected once automatically. If that fails, or the reply is cut off, the file is unchanged and the chat says so.

## Non-goals

Accepting or rejecting single edits; showing a diff; changing Revert.

## Assumptions

Requirements 2–4 are the implementer's reading of the request; the operator confirms them by approving the PR. Edits appear when the reply finishes, not while it streams.

## Risks

The model may still resend the whole file or misquote a line. The eval's check 20 and the correction cover these.
