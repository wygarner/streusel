---
title: "Create: loop a section from the seek bar"
type: enhancement
issue: 176
status: in review
---

# Product brief: Section looping

- **Durable doc:** [Create seek bar § Looping a section](../../docs/product-docs/features/create-seek-bar/README.md#looping-a-section) (criteria 17–20)
- **Issue:** [#176](https://github.com/wygarner/streusel/issues/176)

## Problem and outcome

The seek bar jumps to a section but can't repeat it, so the user edits the code to loop one. The operator asked (2026-12-01) for section looping on the seek bar.

## Scope and non-goals

A **Loop section** toggle that repeats the section the track is in. No loop range other than one section, nothing stored, no code change.

## Assumptions

Seeking moves the loop; Stop returns to the looped section's first bar; Open and New turn it off. The operator confirms these by approving the PR.

## Risks

A loop change within about 0.35 s of the loop point may apply a pass later, because those notes are already scheduled.
