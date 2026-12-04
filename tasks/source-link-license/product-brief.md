---
title: Show AGPL-3.0-or-later in the in-app source link
type: technical-improvement
issue: 147
status: ready-for-engineering-planning
---

# Product brief: Source link license name

Issue: [#147](https://github.com/wygarner/streusel/issues/147). Durable docs: [Side navigation](../../docs/product-docs/features/side-navigation/README.md) already requires the link on every page; its behavior doesn't change. System doc: [stack.md § License](../../docs/system-docs/engineering/stack.md).

## Problem and intended outcome

Streusel is licensed `AGPL-3.0-or-later` (#140), but the in-app link says "Source code (AGPL-3.0)".

**Outcome:** the app names the license it is distributed under.

## Scope

The link's label, and the tests that check it.

## Non-goals

- Changing the link's destination, position or styling beyond what the longer label needs.
- Changing the license.

## Requirements and acceptance criteria

1. The label reads exactly **Source code (AGPL-3.0-or-later)** wherever the link appears, including its accessible name and collapsed tooltip.
2. It isn't cut off or overlapped in the expanded side navigation or the phone menu. Wrapping to two lines is acceptable.
3. The collapsed rail looks the same as before.
4. The link still opens the configured source URL and is reachable from every page, by keyboard too.

## Privacy and security

No effect.

## Decisions and assumptions

- **Decision (2026-11-30, maintainer):** `AGPL-3.0-or-later` everywhere (#140). #140 left the app label for a follow-up.

## Open questions

None.

## Risks

- The longer label may not fit at narrow widths.

## Source request

The maintainer asked for Issues for the public-repo follow-ups, then for all of them to be planned.
