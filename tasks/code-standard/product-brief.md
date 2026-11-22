---
title: Streusel code standard — comments, named groups, sections, chords, Strudel visuals and sliders
type: enhancement
issue: 68
status: ready-for-engineering-planning
---

# Product brief: Streusel code standard

Durable product doc: [docs/product-docs/features/code-standard/README.md](../../docs/product-docs/features/code-standard/README.md). The doc is the source of truth; this brief summarizes it for planning.

## Problem and intended outcome

Imports, the Create agent and panel inserts each write Strudel code their own way. None of them name parts, show structure, or use Strudel's visuals and controls. Today Streusel can't display visuals or sliders at all.

**Outcome:** one standard for all code Streusel writes, based on common Strudel practice. It covers:

- a metadata header and `setcpm(<bpm>/4)`;
- short section and group comments;
- named musical material;
- **named groups per instrument** (`drums.kick`);
- lettered sections with a readable arrangement (#66);
- chord names;
- **Strudel's piano roll by default with fixed instrument colours**, and **Strudel sliders**, both working in Create.

## Scope

- The rules in the [product doc § The standard](../../docs/product-docs/features/code-standard/README.md#the-standard).
- pattern-gen output (imports) follows the standard.
- New Create agent prompt version and eval conformance checks. Edits keep the user's existing style.
- Panel insert starter snippets follow the standard's form. Saved Pattern inserts are unchanged.
- Create displays Strudel visuals (`pianoroll`, `punchcard`, `scope`, `spectrum`, `spiral`, `pitchwheel`, inline `_` forms, `.color()`) while playing.
- Create supports Strudel `slider(...)` as live, draggable controls.
- The agent's docs snapshot includes the visual-feedback and colours pages.

## Non-goals

- Streusel-made visuals or controls.
- Hydra, MIDI/OSC, input devices.
- Reformatting existing files.
- A setting to turn the standard off.
- Classifying sections by role.
- Sound or bank changes.

## Requirements and acceptance criteria

The full list is in the [product doc § Acceptance criteria](../../docs/product-docs/features/code-standard/README.md#acceptance-criteria). In summary:

1. Import snapshots match the full standard.
2. Agent eval: new-track fixtures follow the standard, and edit fixtures keep the user's style. Prompt versions are reported separately.
3. Insert starters follow the form, and Pattern inserts are unchanged.
4. Any Strudel visual shows below the editor in Create while playing, without hiding it. Stop clears or freezes it.
5. Sliders are draggable in the editor and change the sound live without restarting. Re-evaluating keeps the value.
6. One line mutes a part, and one line mutes an instrument song-wide. Commenting out any part keeps the code valid.
7. No identifying source-audio data appears in headers or names. Logs are unchanged.
8. The sandbox e2e test still passes, and the app bundle has no evaluator.
9. The docs snapshot includes the visual-feedback and colours pages.

## Privacy and security

- **The sandbox stays** even though Streusel is localhost-only. Untrusted pattern code runs in the user's browser and, outside the sandbox, could reach the local API: overwrite tracks or spend Anthropic credits. Visuals and sliders must work with code running only in the opaque-origin player. Changing that is a separate architecture decision.
- Audio retention, the API-only AI key and logging rules are unchanged. No new external hosts.

## Links

- Product doc: [code-standard](../../docs/product-docs/features/code-standard/README.md)
- Related: [structured-imports](../../docs/product-docs/features/structured-imports/README.md) (#66), [pattern-gen](../../docs/product-docs/features/pattern-gen/README.md), [create-agent](../../docs/product-docs/features/create-agent/README.md), [create-workspace](../../docs/product-docs/features/create-workspace/README.md)
- System docs: [architecture.md](../../docs/system-docs/engineering/architecture.md), [stack.md](../../docs/system-docs/engineering/stack.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)
- Issue: [#68](https://github.com/wygarner/streusel/issues/68)

## Assumptions

- The agent adds sliders sparingly.
- `@title` is omitted, because the file name is the track name.

## Decisions already made

- The standard applies to imports, the Create agent and panel inserts (operator).
- Strudel's own visuals and controls are used. Streusel ones are added only if needed (operator).
- "Classes" means named groups per instrument (operator).
- The piano roll is on by default (not commented out), with fixed colours per instrument (operator).
- Imports get one volume slider per instrument group (operator).
- Create shows the visual below the editor (operator).
- `setcpm` replaces `setcps`.
- The agent keeps the user's style when editing their file.

## For engineering to decide

- How visuals reach a visible surface while pattern code stays in the opaque-origin player.
- How slider widgets in the parent editor send values to the player.
- Which Strudel packages the player loads.
- The visual area's size and behaviour below the editor.
- The exact constructs for groups, muting and arrangement.
- How conformance is checked.
- Player startup and size budgets.

## Open questions

None. All three were settled by the operator on 2026-11-22.

## Risks

- Sliders and inline widgets normally come from `@strudel/codemirror`, which Streusel avoids because it bundles the evaluator. Rebuilding them across the sandbox boundary is the biggest unknown.
- The agent may drift from the standard.
- Objects, sliders and colours make short loops longer.
- Drawing packages may exceed the player's budgets.
- #66 must adopt this standard rather than ship its own layout first.

## Source request (summarized)

The operator asked for a defined standard for the code Streusel produces, covering visualization, controls, comments, named variables and "classes" (named groups per instrument), and asked for research into common Strudel practice. The operator chose the full scope (imports, the agent and inserts), Strudel's own visuals and controls, and object groups per instrument.
