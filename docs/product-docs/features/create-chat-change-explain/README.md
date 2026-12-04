# Create chat: see where the AI changed the code, and learn how it works

> **Superseded (2026-12-04):** [AI Chat educational playground](../create-agent/educational-playground.md) removed AI file edits, so change marks, jump chips and Revert no longer exist. This document is retained as historical product context.

**Issue:** [#180](https://github.com/wygarner/streusel/issues/180)
**Status:** Implemented in #191 (prompt v7). Explanation quality (#192): prompt v8 in `bug-fix/192-explanation-quality`. Task brief: [tasks/create-chat-change-explain/task-brief.md](../../../../tasks/create-chat-change-explain/task-brief.md). Product brief: [tasks/create-chat-change-explain/product-brief.md](../../../../tasks/create-chat-change-explain/product-brief.md)
**Builds on:** [Create workspace § Chat tab](../create-workspace/README.md#chat-tab) (#46, targeted edits #171), [Create Agent](../create-agent/README.md) (#54), [Playback highlighting](../playback-highlighting/README.md) (#97), [Server-managed Create AI](../server-managed-create-ai/README.md) (#57)

## User problem and outcome

The Create agent now changes only the places it needs to (#171), and the cursor and scroll position stay put. That is good for focus, but the user loses track of the change:

- **Where did it change?** A change can land 40 lines below the screen, with nothing pointing to it. The user reads the whole file or plays it to find out.
- **What changed?** A small edit inside a long line, such as `.lpf(800)` becoming `.lpf(sine.range(400, 2000).slow(4))`, is easy to miss even on screen.
- **How does it work?** The reply says in one to three plain sentences *what* changed, not *how* the Strudel code does it. The user hears the result but doesn't learn the syntax, so the next time they ask the agent again instead of editing themselves.

**Outcome:** after every AI change, the user can see at a glance where the file changed, jump to each change, and read in the chat how the new code works, in Strudel's own syntax. Changes still apply directly, with undo. Nothing has to be approved.

## Target user

Someone writing a track in Create with the chat, often while learning Strudel. They want the agent to do the work and also want to understand it well enough to tweak it by hand.

## User-facing behavior

### 1. Change marks in the editor

When a reply's targeted edits apply, each changed place is **marked** in the editor.

- **Added or changed lines** get a coloured bar in the gutter and a light background tint across the line.
- **Changed text within a line** is also tinted more strongly, so `.lpf(800)` → `.lpf(sine.range(400, 2000).slow(4))` shows exactly which part is new. *(Assumption: engineering may fall back to line-level marks where an exact in-line range isn't practical, but a single-token change on a long line should be pinpointed.)*
- **Removed lines** leave a thin marker between the lines where they were, in a different style from the added-line bar.
- **Brief arrival cue.** When the marks appear, they pulse once (about one second) and then settle to the steady tint. With *reduced motion* on, there is no pulse.
- **How long marks stay.** Marks stay until whichever comes first:
  - the next AI change (its own marks replace them);
  - the user edits inside a marked place (that mark clears; the others stay);
  - Revert, or undo of that AI change (all its marks clear; redo doesn't bring them back);
  - **Clear chat**, **New**, or opening another track;
  - the user dismisses them (see the change bar below).
- **No effect on the file.** Marks never change the code, cursor, selection, scrolling, undo history or the unsaved-changes state. They are never saved or stored.
- **Works with playback highlighting.** Marks and playback highlights (#97) show together. Playback highlights stay visible and readable on top of a marked line, and marks never hide the cursor, selection or sliders. The two use visibly different styles (for example line tint and gutter bar versus token outline).
- **Not colour alone.** The gutter bar and the removed-line marker have distinct shapes, so marks are visible without relying on colour, in light and dark themes.

### 2. Finding changes: the change bar

While an AI change is marked, a small **change bar** shows at the top edge of the editor:

> **3 changes** · ↑ ↓ · ✕

- **↑ / ↓** move to the previous / next change. The editor scrolls just enough to show it and places the cursor at its start. This is the only time scrolling moves, and only because the user asked.
- **Off-screen hint.** When a marked change is outside the visible part of the editor, the bar says so, for example *"2 changes below"*. *(Assumption)* The scrollbar also shows a small tick at each change's position, if engineering can add it cheaply. It is not required.
- **✕** dismisses all marks. The bar disappears with them.
- **Keyboard.** The bar's controls are reachable by keyboard. *(Assumption: a shortcut for next/previous change is nice-to-have; engineering picks one that doesn't clash with existing editor shortcuts.)*
- The bar never covers the code the user is working on in a way that blocks typing; it is a thin overlay or part of the editor's top edge (design detail).

### 3. Jump links in the chat

The reply that made the change lists each change as a small **change chip** under the explanation, for example:

> `L12–14` drums · `L27` bass filter · `L31` removed

- Clicking a chip scrolls the editor to that change, flashes its mark once and puts the cursor there.
- Chips name the line numbers as they were when the change applied. *(Assumption)* After the user edits, a chip still jumps to the right place if the change's mark still exists; when the mark has cleared, the chip still jumps to the best matching place or is shown as unavailable. It never jumps to the wrong code.
- A short human label (for example "drums", "bass filter") comes from the agent's reply. If no label is available, the chip shows the line numbers only.
- Chips appear only on the latest AI change's reply while its marks exist. Older replies keep their text but their chips become plain text. *(Assumption)*

### 4. Explaining the change in Strudel syntax

This changes the reply rules: **every reply that changes the file explains how the change works**, not only what it does. (Previously, teaching happened only on request.)

The reply has:

1. **One summary sentence** of what changed musically, as today. Example: *"Added a slow filter sweep to the bass and a hi-hat roll every fourth bar."*
2. **A short "how it works" for each change**, quoting the new Strudel code as inline code and explaining the syntax in plain words. Example:

   > `.lpf(sine.range(400, 2000).slow(4))` — `sine` is a signal that moves smoothly between 0 and 1. `.range(400, 2000)` turns that into a cutoff from 400 to 2000 Hz, and `.slow(4)` makes one sweep last 4 cycles.
   >
   > `"hh*8".every(4, x => x.fast(2))` — `every(4, …)` applies a change once every 4 cycles; here `fast(2)` doubles the hi-hats into a roll.

3. **Links** to the matching strudel.cc page for a function or concept, where one helps (existing rule from #54).

Rules for the explanation:

- **Explain what's new.** Explain the syntax in the changed code: mini-notation (`*`, `<>`, `[]`, `~`, `?`, `!`, `@`, `,`), functions, signals and arguments. Don't re-explain unchanged code.
- **Don't repeat.** If the same idea was already explained earlier in this conversation, mention it in a few words instead of explaining again.
- **Short.** Each change gets about one or two sentences. A large change explains its main ideas, not every token. *(Assumption: a typical targeted-edit reply stays under about 120 words; engineering tunes the prompt and eval.)*
- **Quotes are real.** Every quote of new code appears in the code that was actually applied. The agent never describes code it didn't write. *(Refined by #192)* It may also quote code it removed or replaced, but only when the sentence says so ("removed `s("rim*2")`", "replaced `.lpf(800)` with …"), and that code must have been in the file before the change.
- **Every change is covered.** Each change that adds or changes code gets its own short note with a quote. When one idea is applied to several parts (for example a colour and label on each instrument), one note may cover them all, but it quotes the new code from each part, or one example plus a short list naming every other part it touched. *(#192)*
- **Whole-file writes** (empty file, start over, full rework) get a short walkthrough of the track's main parts (for example drums, bass, chords) with the key syntax for each, instead of per-change notes. They get no change marks or chips, since every line is new.
- **Replies that don't change the file** (questions) are unchanged: answer the question, teach when asked.
- **The user can ask for less or more.** "Just do it, no explanation" or "explain in more detail" is honoured for the rest of the conversation. *(Assumption: no setting in v1.)*

### 5. How the chat shows code

- Chat replies render **inline code** (`like this`) and **short code blocks** in the editor's monospace font, with the same syntax colours as the editor where practical.
- Code in the chat is **display only**: it is never run, and there is no Play or Insert button on it in v1.
- Other formatting stays minimal: paragraphs, inline code, code blocks, plain links. No headings, tables, images or raw HTML. *(Engineering decides how to render this safely.)*

### 6. When things go wrong

- **Failed, cut-off or stopped change.** The file is unchanged (as today), so there are **no marks, no chips and no change bar**, and the reply must not claim or explain a change. The chat says plainly that nothing was changed.
- **Automatic correction (#171).** If the edits are corrected once automatically, marks, chips and the explanation describe the **corrected** change that was applied.
- **While streaming.** Marks appear when the change applies (at the end of the reply for targeted edits). The explanation text may stream as today, but chips appear only once the change has applied.

## Non-goals

- Approving or rejecting changes, or accepting single edits. Changes still apply directly with undo and Revert (decision from #46, unchanged).
- A side-by-side or inline diff view showing old text next to new text. Removed lines are marked, not shown.
- Change marks for the user's own edits, Insert, Keys or slider changes. Only AI changes are marked.
- A history of past changes' marks, or saving marks or explanations anywhere.
- Running, previewing or inserting code from the chat.
- A settings toggle for explanations or marks (v1).
- Automatically scrolling to a change without the user asking.
- A separate tutorial or lesson mode.

## Acceptance criteria

**Marks**

1. After a reply with targeted edits applies, every added or changed line shows the gutter bar and tint, and every removal shows the removed-line marker. Unchanged lines show no mark.
2. A single-token change on a long line (for example `.lpf(800)` → `.lpf(1200)`) is tinted at that token, not only at line level.
3. Marks pulse once on arrival, and do not pulse with reduced motion on.
4. A mark clears when the user edits inside it; other marks stay. All marks clear on the next AI change, Revert, undo of that change, Clear chat, New, opening a track, or dismiss. Redo doesn't bring them back.
5. Tests show marks never change the code, cursor, selection, scroll position, undo history or unsaved state, and are never written to browser storage, the server or the track.
6. With a track playing, playback highlights stay visible on marked lines and marks don't hide the cursor, selection or sliders.
7. Marks are distinguishable without colour and are readable in light and dark themes.

**Finding changes**

8. While marks exist, the change bar shows the number of changes and says when some are off-screen and in which direction.
9. ↑ / ↓ move between changes in file order, scrolling only as far as needed and placing the cursor at the change. ✕ clears all marks and hides the bar. All controls work by keyboard.
10. Without the user using the bar or a chip, the scroll position and cursor never move because of an AI change (as #171).

**Chat chips**

11. The latest change's reply shows one chip per change, with line numbers and, where given, a short label. Clicking a chip scrolls to the change, flashes it and places the cursor there.
12. After the user edits above a change, its chip still jumps to the right code, or shows as unavailable. It never jumps to unrelated code.
13. A whole-file write, a question-only reply, and a failed, cut-off or stopped change show no chips, marks or change bar.

**Explanation**

14. Every reply with targeted edits contains a summary sentence and, for each change, at least one inline-code quote from the applied code with a plain explanation of its Strudel syntax.
15. Every quote of new code in the explanation appears in the file after the change applied. A quote of removed or replaced code appears in the file as it was before, and the reply says it was removed or replaced. The eval checks this (refined by #192).
16. A whole-file write contains a walkthrough of its main parts with the key syntax for each.
17. When a function or mini-notation idea was already explained earlier in the conversation, the reply doesn't explain it again at length.
18. A failed or stopped change's reply doesn't say the file was changed.
19. Asking for no explanations stops them for the rest of the conversation; asking for more detail gives longer ones.
20. A new prompt version carries the new reply rules. The eval adds checks for 14–17 and reports the new version separately from v6. Existing checks (parse, evaluate, targeted edits) still pass.

**Chat rendering**

21. Inline code and code blocks render in monospace. Code in the chat is never run, and no reply content can inject HTML, scripts or styles into the app.

## Explanation quality (#192)

The first live eval of prompt v7 (PR #191) showed the explanations missing these rules some of the time: a quote that wasn't in the file, changes left unexplained when one idea was applied to several parts, a function explained again later in the conversation, and a whole-file walkthrough over the length limit. The user sees an explanation they can't trust: code they can't find, a change nobody mentioned, or the same lesson twice.

**Outcome:** explanations follow § 4 reliably enough to trust them, as measured by the eval.

**The quality bar** (decision, product, 2026-12-01):

1. **Quotes.** As § 4 *Quotes are real*: new code is in the applied file; removed or replaced code is labelled as such and was in the file before.
2. **Coverage.** As § 4 *Every change is covered*. A change that only deletes code needs no quote, but the reply mentions it.
3. **No repeats.** A function or idea explained earlier in the conversation gets at most a short mention ("`.jux(rev)` again, now on the bass") and is never explained again. This includes the user's own earlier questions answered in the chat.
4. **Length.** A targeted-edit reply stays under about 120 words. A whole-file walkthrough may be longer but stays under 160 words. A user who asks for more detail gets it, without a limit.
5. **No loss elsewhere.** The fix doesn't make the music or code worse: the code standard, targeted edits and music-theory checks pass at least as often as before.

**Measured by:** every explanation fixture passes in at least 2 of 3 live eval runs. That includes new fixtures for the cases above: one idea applied across several parts, a removal, a replacement, a repeat across turns, and a whole-file walkthrough.

**Non-goals for #192:** new explanation features (more detail, Copy/Insert on chat code, chips for whole files), changes to marks or chips, and changes to what is sent to the provider.

**Acceptance criteria (#192)**

22. In the eval, a reply that quotes removed or replaced code passes only when the code was in the original file and the reply says it was removed or replaced. Any other quote must be in the applied file.
23. A reply applying one idea to several parts passes coverage when it quotes each part's new code, or quotes one example and names every other part it changed.
24. A reply explaining a function already explained earlier in the conversation fails the eval. A short mention passes.
25. Targeted-edit replies are at most 120 words and whole-file walkthroughs at most 160, unless the user asked for detail.
26. Every explanation fixture, old and new, passes in at least 2 of 3 runs of `--repeat 3`, and the agent version's pass rate on the other checks is at least the previous version's.

## Privacy and security

- **Core promises unchanged.** No new data leaves the browser or reaches the provider. The conversation and current file already go through the local API to Anthropic (#57); the API key stays with the operator's local API. Uploaded audio is not involved. Untrusted pattern code still runs only in the opaque-origin player when the user presses Play.
- **Marks and chips are in memory only**, like the conversation. Nothing new is written to browser storage, the server, logs or the track. Line numbers and labels are user content and are never logged.
- **Rendering reply text is a new surface.** Replies come from a model that reads user files, docs and fetched example songs, which may contain injected text. Formatted chat must render only the allowed formatting, never HTML or scripts, and links must be plain links that open in a new tab. Engineering decides the rendering approach and records it.
- **Cost.** Longer replies use more output tokens on the operator's key. The explanation length rule and eval keep this bounded.

## Decisions

- **Decision (product, 2026-12-01, #192):** the explanation quality bar in § Explanation quality. Quotes of removed or replaced code are allowed when labelled as such. A targeted-edit reply stays under about 120 words, tighter than v7's eval limit of 160. The fix is measured by `--repeat 3`, not by a single run.
- **Decision (operator, 2026-12-01):** the user must be able to see where an AI change landed, and every code-changing reply explains how the change works in Strudel syntax. This supersedes the #54 assumption that teaching happens only on request (for code-changing replies).
- **Carried from #46 and #171:** changes apply directly as one undo step, with Revert and Stop; no approval step; scroll and cursor don't move on their own; AI output never plays.
- **Product assumptions** (marked inline): marks last until the next AI change or the user edits them; one-second arrival pulse; change bar with ↑ ↓ ✕; chips only on the latest change; whole-file writes get a walkthrough but no marks; explanations about one or two sentences per change; no settings in v1.
- **For engineering, not product:** how edits map to marks and in-line ranges; how marks track later edits; how chips are tied to edits and labelled (for example a label in the edit block); the prompt version and reply format; the markdown subset and safe renderer; the scrollbar ticks and shortcut; styles that sit alongside playback highlighting; updates to [architecture.md § AI features](../../../system-docs/engineering/architecture.md) and [packages/prompts/README.md](../../../../packages/prompts/README.md).

## Open questions

1. Should whole-file writes also get chips that jump to each main part (drums, bass, chords) of the walkthrough?
2. Should marks survive Revert-then-redo, or reappear on redo? (Assumed not.)
3. Should code blocks in the chat later get a "Copy" or "Insert" button?
4. *(#192)* If the prompt alone can't reach the quality bar, should the app also stop the user from seeing a quote that isn't in the file (for example by showing it as plain text rather than code)? Product's default is no: fix the agent and measure it. This would be a separate decision, made with the eval results in hand.

## Risks

- **Explanations that don't match the code.** The model may describe code it didn't write, or explain a change that failed. Mitigation: quotes must appear in the applied code (criterion 15, eval), and failed changes show nothing. The first live eval showed this happening (#192); see § Explanation quality.
- **Longer, noisier replies.** Explaining every change can bury the summary and raise cost. Mitigation: summary first, short per-change notes, no repeats, and the user can ask for less.
- **Visual clutter with playback highlighting and sliders.** Mitigation: distinct styles, criterion 6, and dismiss.
- **Marks drifting after the user edits.** Mitigation: marks clear when edited, and chips never jump to the wrong code (criterion 12).
- **Rendering injected content.** Mitigation: a strict formatting subset with no HTML (criterion 21).
