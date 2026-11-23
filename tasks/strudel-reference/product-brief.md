---
title: Create Reference tab — view, navigate and search the Strudel API reference
type: new-feature
issue: 88
status: approved
---

# Product brief: Strudel reference tab

Durable product doc: [docs/product-docs/features/strudel-reference/README.md](../../docs/product-docs/features/strudel-reference/README.md). It is the source of truth for behaviour and the acceptance criteria. This brief summarises it for planning.

## Source request

Operator, 2026-11-23: "we need a tab on the panel for the user to view, navigate, and search the strudel api reference". Follow-up answers: the tab covers functions only, and examples offer Copy and Insert.

## Problem and outcome

Looking up a Strudel function means leaving Create for strudel.cc, which may document a different Strudel version than the player runs. Outcome: a **Reference** tab in Create's side panel to browse, search and read every function the player supports, at the player's pinned version, and to copy or insert its examples.

## Scope

- A sixth panel tab, **Reference**, after Sounds, loaded on first open.
- Functions from the bundled API-reference snapshot (`@strudel/core`, `tonal`, `draw`, `webaudio` at the player's pin), grouped by topic with A–Z inside each group.
- Function detail: name, synonyms, formatted description, parameters, examples, package, and a "View on strudel.cc" link (new browser tab).
- Search by name, synonym, part of a name and description words. Exact matches rank first.
- In-tab navigation between mentioned functions, with Back.
- Examples: Copy, and Insert at the cursor following Create's existing insert rules. Nothing plays.

## Non-goals

Guide, workshop and recipe pages; playing or previewing examples; editor-cursor lookup, hover or autocomplete; any network fetch; packages the player doesn't load; changes to the Create agent.

## Requirements and acceptance criteria

The nine acceptance criteria in the [durable doc](../../docs/product-docs/features/strudel-reference/README.md#acceptance-criteria) cover: tab placement and kept state, lazy load, complete content with every field, search behaviour, in-tab navigation and Back, Copy and Insert semantics, version parity with the player, no network or sandbox regression, and keyboard-only use.

## Decisions

- **Wyatt, 2026-11-23:** functions only, not guides.
- **Wyatt, 2026-11-23:** examples have Copy and Insert, and never play from the tab.

## Assumptions

- The tab is named "Reference" and placed after Sounds.
- Topics follow each function's strudel.cc page, with an "Other" group.
- Internal `_` helpers and entries with no description and no examples are hidden.
- Search text and the open function are held in memory only, never stored.

## Open questions

None blocking. Later candidates: guides in the tab, cursor lookup, example preview.

## Risks

- JSDoc formatting quirks in descriptions.
- Examples inserted mid-file may not run until the user adjusts them (as with other inserts).
- Some functions have thin docs.
- The sixth tab makes the tab bar scroll sideways on narrow panels.

## Links

- Product: [Strudel reference tab](../../docs/product-docs/features/strudel-reference/README.md) · [Create workspace](../../docs/product-docs/features/create-workspace/README.md) · [Create agent § Content sources](../../docs/product-docs/features/create-agent/README.md#content-sources)
- System: [architecture.md](../../docs/system-docs/engineering/architecture.md) · [stack.md](../../docs/system-docs/engineering/stack.md) · [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) · [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) · [third-party-content.md](../../docs/third-party-content.md)
- Package: [packages/strudel-docs/README.md](../../packages/strudel-docs/README.md)
- Issue: [#88](https://github.com/wygarner/streusel/issues/88)
