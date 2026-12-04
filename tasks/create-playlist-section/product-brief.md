---
title: "Create editor: one playlist object with a scrollable, bar-aware playlist section"
type: enhancement
issue: 221
status: product-ready
---

# Product brief: playlist section

**Source request (operator, 2026-12-03), summarized:** a playlist track should keep only one playlist object, and the file order should be PLAYLIST, LANES, CLIPS, ENGINE. PR 1 is merged; PR 2 must preserve that order while ensuring the earlier lanes table can refer to later clip declarations without making playback fail. In the editor, the playlist section should:

- scroll horizontally on its own, with a scrollbar at its top and at its bottom;
- have a sticky header with bar numbers and section names;
- let the user add a lane, filled with rests for every existing bar;
- let the user copy one or more bars across all lanes and paste them, with keyboard shortcuts and a custom right-click menu;
- make lanes easy to tell apart, for example with alternating colours.

**Durable product doc:** [Create editor: playlist section](../../docs/product-docs/features/create-playlist-section/README.md). It has 16 acceptance criteria and builds on [Create editor navigation](../../docs/product-docs/features/create-editor-navigation/README.md) §2, §3, §8 and §9.

**Issue:** [#221](https://github.com/wygarner/streusel/issues/221)

**Relevant system docs:**

- [architecture.md](../../docs/system-docs/engineering/architecture.md): Running untrusted code, and AI features
- [stack.md](../../docs/system-docs/engineering/stack.md)
- [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md)
- [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)

## Problem and outcome

Arrangements are split over several playlist objects. Their rows wrap, have no bar numbers, and are edited by hand string by string, so the song is hard to read and slow to rearrange.

The outcome is one playlist object in a fixed file order. Its section of the editor doesn't wrap and scrolls sideways on its own, with a sticky header showing bar and section names. The user can select bars across all lanes, copy them and paste-insert them, add a lane already filled with rests, and follow lanes by their alternating tints. The Create agent writes and keeps this layout.

## Scope

- **Track format (doc §1).** Four `// MARK:` sections in the order PLAYLIST → LANES → CLIPS → ENGINE, with exactly one playlist object. One step per bar. An optional, silent `section` row comes first.
- **Playlist section display (§2, §3).** It appears only when the file has exactly one playlist object. Its rows don't wrap and scroll sideways as a block, with top and bottom scrollbars kept in step. Lane names stay pinned on the left. A sticky header shows bar numbers and section names, lined up with the steps.
- **Bar commands (§4, §5).** Select bars in the header. Copy with Cmd/Ctrl+C or the menu, and paste-insert with Cmd/Ctrl+V or the menu, before bar N or at the end. A custom right-click menu, usable by keyboard. Add lane fills the new row with rests and adds an empty lanes-table entry. Every command is one undo step.
- **Lane readability (§6).** Alternating row tints in both themes, with text at ≥ 4.5:1 contrast.
- **Create agent (§7).** It writes new arranged tracks in this layout, keeps the layout when editing them, and merges multi-page tracks only when the user asks. It writes named clips as hoisted `function` declarations so the required section order also produces playable code.

## Non-goals

- A visual grid editor.
- Automatic conversion of existing tracks.
- Cut, delete, insert-empty or drag-moving bars, and lane rename, delete or reorder.
- Copying bars across tracks or tabs.
- Mute, solo or volume controls in the header.
- Changes to the code standard or imports.
- Clip editing (#219) and changes to step cards (#213).

## Decisions already made (operator, 2026-12-03)

1. **Classified as an enhancement** of the Create editor and agent. It has its own feature directory because no existing doc covers editing the playlist.
2. **The layout rule applies to the editor and the Create agent.** The code standard (#68) and imports are unchanged.
3. **Section names come from a `section` row** in the playlist object. A name marks the bar where its section starts, and `-` continues the current section.
4. **The playlist stays editable code text**, with enhanced display and commands. It does not become a grid widget.
5. **Paste inserts.** Copied bars go before the target bar, and later bars move right.
6. **Lane names stay pinned** on the left while the bars scroll sideways.
7. **Add lane also adds** `name: { color, clips: {} }` to the lanes table.
8. **Keep PLAYLIST → LANES → CLIPS → ENGINE.** PR 2 must not move CLIPS above LANES. Following engineering's recommendation, generated named clips use hoisted `function` declarations instead of `const`, avoiding the temporal-dead-zone failure when the track plays.

## Assumptions (to confirm or correct)

- The metadata tags and the tempo line may come before `// MARK: PLAYLIST`.
- The playlist section, header and bar commands appear only when the file has exactly one playlist object. Other tracks behave as today.
- Copied bars only need to paste back into the same open track and session.
- At phone width the section still scrolls sideways, and the top scrollbar may be hidden.
- Section names are single words: letters, digits, `-` and `_`.
- Pasted lanes that no longer exist are skipped. Lanes missing from the copy get rests.

## Open questions

1. Should the zebra tint use each lane's `color` instead of plain stripes?
2. Should this playlist layout later become part of the code standard (#68), so imports write it too?

Neither question blocks PR 2. The declaration-order conflict is decided: prompt v9 and its eval fixtures enforce hoisted clip `function` declarations and successful playback while retaining PLAYLIST → LANES → CLIPS → ENGINE.

## Risks

- **Mixing wrapped and unwrapped regions in CodeMirror.** A region that doesn't wrap and scrolls sideways inside an editor that wraps everything else may fight its measuring and viewport logic. This affects hover positions, step cards and highlights.
- **Column alignment.** Steps like `ab` or `[x x]` break visual alignment unless it is handled explicitly. Aligning by rewriting the text would add whitespace edits to the user's code.
- **Shortcut conflicts.** Cmd/Ctrl+C/V must copy bars only while bars are selected, and must never get in the way of ordinary text copy and paste or the browser's clipboard permissions.
- **Engine tolerance.** An empty lane, rows of different lengths, or a regression to `const` clip declarations could make a generated track throw while playing. Prompt v9's headless eval must cover empty lanes and the required declaration order.
- **Agent output quality.** Long, aligned rows on one line make edit matching (#171) harder and longer to write. The edits may need eval coverage.
