---
title: Create chat piano rolls are always coloured and labelled
type: enhancement
issue: TBD
status: approved
---

# Product brief: coloured, labelled piano rolls in the Create chat

Amends the [Streusel code standard](../../docs/product-docs/features/code-standard/README.md) (#68). Every decision below was made by the operator on 2026-11-23. This brief records them; it adds no product decisions of its own.

## Problem

A user asked the Create chat to "add piano roll for all the instruments". The agent added a bare `).pianoroll()` to the end of the mix. Every part drew in the same colour with no labels, so the user couldn't tell the trumpet from the bass. This follows prompt v4: in an edit, the agent may add a piano roll when asked, but not colours. New files get the fixed instrument colours but no labels.

## Outcome

Whenever the Create chat adds a piano roll, in a new file or in an edit, each part is coloured and labelled, so the user can see which notes belong to which instrument.

## Decisions (operator, 2026-11-23)

1. **Always coloured and labelled when added.** When the Create chat adds a piano roll, it also colours and labels the parts it shows. In an edit, this is part of what the user asked for. It doesn't count as imposing the standard.
2. **Labels are instrument names.** Each part is labelled with its instrument in plain words (for example `trumpet`, `trombone`, `bass`, `sub bass`, `drums`). Labels aren't note names or sample names.
3. **Create chat only.** Imports (pattern-gen) and panel inserts don't change.

## Colours (from the existing standard)

Each part takes its instrument group's fixed colour from the standard's table (drums orange, bass dodgerblue, …, other silver). Two parts in the same group share a colour and are told apart by their labels.

## Acceptance criteria

1. In an edit that asks for a piano roll, the reply adds `.pianoroll({ labels: 1 })`, and every part it shows has a fixed colour (`.color(...)`) and an instrument-name label (`.label("...")`). The rest of the file keeps the user's style.
2. A new file from the Create chat follows the standard as before, and each mix line also has `.label("<instrument>")`. The piano roll is `.pianoroll({ labels: 1 })`.
3. An edit that doesn't ask for a piano roll still adds no piano roll, colours or labels (#68 AC 2 is unchanged).
4. If a file already has a piano roll and the user asks for a different change, the agent doesn't colour or label the existing roll unless asked.
5. Imports, panel inserts and saved files are unchanged.

## Non-goals

- New colours, or a colour per part instead of per instrument group.
- Labels on other visuals (`punchcard`, `scope` and so on).
- Rewriting existing files.

## Privacy

Labels are instrument words chosen by the agent from the code. They never contain uploaded filenames, titles or artists. Nothing new is logged.
