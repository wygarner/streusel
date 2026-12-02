---
title: "Create chat: change marks and Strudel explanations (prompt v7)"
type: enhancement
issue: 180
status: in review
---

# Task brief: change marks and Strudel explanations

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable doc:** [create-chat-change-explain](../../docs/product-docs/features/create-chat-change-explain/README.md) (criteria 1–21)
- **Issue:** [#180](https://github.com/wygarner/streusel/issues/180)
- **Contracts:** [packages/prompts/README.md](../../packages/prompts/README.md), [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md), [playback highlighting](../../docs/product-docs/features/playback-highlighting/README.md), [targeted edits task brief](../create-targeted-edits/task-brief.md)

**Approval:** given by the operator by merging the planning PR (#186), 2026-12-01.

## Decisions (engineering)

| # | Decision | Why |
|---|---|---|
| E1 | **Prompt v7** = v6 with new reply rules: a summary sentence, then a short "how it works" per change with inline-code quotes, no repeats, honour "less/more"; a walkthrough for `<file>` replies. Inline code and fenced blocks are allowed in the message (never inside `<edit>`/`<file>`). v6 stays served and hash-pinned. | Any output-changing prompt change is a new version ([prompts README § Versioning](../../packages/prompts/README.md)). |
| E2 | **Optional labels on edits: `<edit label="bass filter">`.** `splitEdits` accepts `<edit>` and `<edit label="…">`. The label is trimmed, capped at 40 characters and display-only; a bad or missing label never fails an edit. Labels are never sent back to the model in history. | Chips need a human name per change (product § 3), and the parser already owns edit blocks. |
| E3 | **`applyEdits` returns which edit produced each change** (`changes[i].edit`, plus the label). No change to matching, all-or-none, or the correction message. | Ties chips to marks without reparsing. |
| E4 | **Change marks are a CodeMirror `StateField`** (`change-marks.ts`, next to `playback-highlights.ts`), set by an effect in the same transaction as `commitAi`'s `ai.edit` dispatch. Each mark has an id, a line range, an in-line range (the minimal change), or a point for a removal. Marks map through later transactions. **Any non-`ai.edit` change that touches a mark removes it** (as `placeHighlights` drops touched ranges). That one rule covers user edits, undo of the AI change, and Revert (`ai.revert` replaces the document). Redo doesn't recreate marks. Marks are never in history, `onChange` or dirty state. | One rule satisfies criterion 4 and keeps marks honest. Effect-only state can't affect undo or saved state (criterion 5). |
| E5 | **Rendering:** line decoration (tint plus a gutter bar via `GutterMarker`), mark decoration for the in-line range, and a widget for removals, with distinct shapes (bar versus wedge). Arrival pulse is a one-shot CSS animation disabled under `prefers-reduced-motion`. Playback's `.cm-strudel-playing` outline stays on top: marks use background and gutter only, never outline. | Criteria 3, 6 and 7. |
| E6 | **Whole-file writes (`<file>`) get no marks.** `commitAi(code)` without `changes` sets none. | Product § 4. |
| E7 | **Change bar** is a small React overlay owned by `CodeEditor`, fed by a `marks` listener (count, positions, and which are above or below the viewport via `view.visibleRanges`). ↑/↓ call `goToMark(i)` (`scrollIntoView` + cursor), ✕ calls `clearMarks()`. Shortcuts: **Alt-F5 / Shift-Alt-F5** (next/previous change, as in VS Code), not bound elsewhere in Create. Scrollbar ticks are **out of this PR** (product marked them optional). | Criteria 8–10. |
| E8 | **Chips** are stored on the latest assistant `ChatMessage` as `{ markId, label, fromLine, toLine, kind }`. Clicking calls `editor.goToMark(markId)`, which flashes the mark. A chip whose mark is gone renders disabled ("no longer in the file"); it never guesses a position. Older messages drop their chips (plain text). | Criterion 12: never the wrong code. |
| E9 | **Safe message renderer** (`ChatText.tsx`): a small tokenizer turns reply text into paragraphs, fenced code blocks, inline code spans and bare `https://` links, rendered as React elements. No `dangerouslySetInnerHTML`, no markdown library, no HTML passthrough. Links get `target="_blank" rel="noopener noreferrer"`. Code is monospace without syntax colouring in this PR. | Criterion 21. Prompt injection through docs or songs can't add markup. No new dependency. |
| E10 | **Failed, cut-off or stopped turns** set no marks and no chips (existing `notApplied`/`stopped` paths). After an automatic correction, the corrected reply is the one parsed, so its marks and chips match what applied. | Criteria 13 and 18. |
| E11 | **No API or schema change beyond the version enum**: `AI_PROMPT_VERSIONS` gains `v7` with v6's allowed blocks. Same model, effort and `MAX_TOKENS` (16000 is ample for longer messages). | Smallest contract change. |

**Product questions:** none blocking. Product's open questions 1–3 (chips for whole-file walkthroughs, redo, Copy/Insert) are deferred and not implemented here.

## Subtasks (narrow to wide)

1. **`packages/shared`** — `src/ai.ts`: add `v7` to `AI_PROMPT_VERSIONS` and `ALLOWED_BLOCKS`; `shared.test.ts`.
2. **`packages/prompts`**
   - `prompts/v7/` (`system.md`, `reply-rules.md`, `tools.md` and includes copied from v6, then reply rules changed per E1/E2); `src/v7/system.ts`; regenerate `src/generated/prompts.ts`; hash-pin v7.
   - `src/edits.ts`: label parsing (E2), `edit` index and label on changes (E3); `edits.test.ts`.
   - `src/index.ts`: `AGENT_PROMPT_VERSION = 'v7'`, `AGENT_PROMPT_VERSIONS = ['v6', 'v7']`, provider settings for v7; history strips labels.
   - Eval (`src/eval/checks.ts`, `score.ts`, `report.ts`, fixtures): see Test plan checks 21–24. Add `explainReference` replies to targeted fixtures; one new multi-turn fixture `agent-explain-no-repeat.json`.
   - `README.md`: v7, labels, checks 21–24.
3. **`apps/web` editor**
   - New `src/features/editor/change-marks.ts` (+ `change-marks.test.ts`): field, effects, decorations, gutter, theme, `marksFor(changes)`.
   - `CodeEditor.tsx`: install the extension; `commitAi(code, changes)` sets marks in the same dispatch; `EditorHandle` gains `goToMark`, `clearMarks`, `onMarks` subscription; keymap (E7); the change bar overlay (`ChangeBar.tsx`).
   - `code-editor.test.tsx`: marks don't touch history, dirty state, cursor or scroll.
4. **`apps/web` chat**
   - `useChat.ts`: chips from `applied.changes` + marks; clear chips on new change, Revert, Clear chat; keep the logging categories-only.
   - New `ChatText.tsx` (+ test) and `ChatTab.tsx`: render messages through it; chips row; "Changed the file" line kept.
   - `CreatePage.tsx`: clear marks on New, Open and Clear chat.
   - `e2e/ai.spec.ts`: a mocked targeted-edit reply shows marks, bar count, off-screen hint, chip jump; undo clears marks.
5. **Docs** — `architecture.md § AI features` (v7, marks are in-memory editor state, safe renderer), product doc status line, this brief's branch table.

## Must be preserved

- **Privacy:** what is sent to `POST /api/ai/messages` is unchanged in shape; history is still text plus `[changed the file]`, now with no labels. The key stays on the local API. Marks, chips, labels and line numbers live only in memory: never in browser storage, the URL, the track, the server or logs.
- **Edits:** exact unique matching, all-or-none, one correction, one undo step, Revert, Stop, never plays, cursor and scroll still on apply (#171).
- **Playback highlighting** (#97) still renders and stays visible on marked lines.
- **Sandbox:** nothing in chat is evaluated; code runs only in the opaque-origin player on Play.
- **v6** stays served and its hash pin unchanged; v2–v5 unchanged.

## Migration

None. No database, queue or stored-data change.

## Logging and alerting

- No new log lines are needed. Existing `[streusel] AI edits not applied` (categories) and `AI chat failed` (kind) stay as they are.
- A label longer than the cap or malformed is dropped silently (display-only; not a failure).
- Never log labels, line numbers, message text, quotes or code. No alerting: this is browser-only UI with no server failure mode.

## Success criteria

Product criteria 1–21, plus: v7 eval pass rate on `agent-*` fixtures is at least v6's on checks 1–20, and checks 21–23 pass on at least 2 of 3 runs per targeted fixture.

## Test plan

```sh
pnpm build && pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @streusel/shared test
pnpm --filter @streusel/prompts test            # parser, labels, hash pins, dry-run eval
pnpm --filter @streusel/web test                # change-marks, CodeEditor, ChatText, useChat
pnpm --filter @streusel/web test:e2e -- ai.spec.ts
pnpm --filter @streusel/prompts eval -- --repeat 3   # live, CI (non-blocking)
```

No Python areas are touched.

Unit cases that must exist:

- `change-marks`: in-line range for a one-token change; removal point; a user edit inside one mark clears only that mark; undo of the AI change clears all; redo doesn't restore; `ai.revert` clears; marks never create history entries or `onChange` calls.
- `edits`: `<edit label="x">` parses; an unterminated or over-long label doesn't fail the edit; change → edit index mapping with no-op edits dropped.
- `ChatText`: `<script>`, `<img onerror>`, `javascript:` links and HTML entities render as text; fenced and inline code render in `<code>`.
- `useChat`: a correction's final reply drives the chips; `notApplied`/`stopped` give none; chips clear on the next change.

New eval checks (v7, targeted fixtures unless stated):

- **21 Quotes are real:** every inline-code span of 4+ characters containing `(`, `"`, `.` or a mini-notation symbol appears, whitespace-normalized, in the file after the edits.
- **22 Each change is explained:** each edit's new text contains at least one quoted span from the message.
- **23 Short:** the message is at most 160 words unless the user asked for detail.
- **24 Walkthrough (`<file>` fixtures):** at least two quoted spans appear in the new file.
- `agent-explain-no-repeat` (multi-turn): the second reply doesn't re-explain a function already explained in turn one (its message names it in at most one short clause, checked as at most one sentence containing it).

## Risks

- **Model compliance with labels or quotes**: mitigated by optional labels and eval checks 21–22.
- **Longer history consumes the context budget**: explanations add text to every assistant turn. `CHAT_CONTEXT_BUDGET` trimming already handles this; watch the eval's `trimmed` count.
- **Gutter and decoration conflicts with sliders and playback marks**: covered by unit and e2e checks.
- **Renderer edge cases**: covered by the injection unit tests.

## Branches and PRs

| Branch | PR | Purpose | State |
|---|---|---|---|
| `docs/180-create-chat-change-explain-product-brief` | [#184](https://github.com/wygarner/streusel/pull/184) | Product doc and brief | merged |
| `docs/create-chat-change-explain-product-brief` | [#182](https://github.com/wygarner/streusel/pull/182) | Mistaken PR (carried #178's commit, no #180 content) | merged, no effect |
| `docs/180-create-chat-change-explain-task-brief` | [#186](https://github.com/wygarner/streusel/pull/186) | Task brief | merged |
| `enhancement/180-create-chat-change-explain` | implementation, into `develop`, `Closes #180` | Subtasks 1–5 | open, in review |
