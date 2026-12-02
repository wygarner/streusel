---
title: "Create chat: explanations quote code that isn't in the file, skip changes, or repeat themselves"
type: bug-fix
issue: 192
status: ready for engineering
---

# Product brief: explanation quality

- **Durable doc:** [Create chat change marks and explanations § Explanation quality](../../docs/product-docs/features/create-chat-change-explain/README.md#explanation-quality-192) (criteria 22–26; § 4 refined)
- **Issue:** [#192](https://github.com/wygarner/streusel/issues/192)
- **Builds on:** [#180](https://github.com/wygarner/streusel/issues/180), PR [#191](https://github.com/wygarner/streusel/pull/191) (prompt v7), [task brief](../create-chat-change-explain/task-brief.md)
- **System docs:** [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md), [packages/prompts/README.md § Versioning](../../packages/prompts/README.md)

## Source request

The operator asked (2026-12-01) to fix the explanation quality that the live eval flagged after #180 merged.

## Problem and outcome

In its first live eval run, prompt v7 failed three explanation fixtures:

- a quote that wasn't in the file, and a function explained again (`agent-explain-no-repeat`);
- 2 of 4 changes not quoted when one idea was applied to every part (`agent-standard-add-pianoroll`);
- a walkthrough of 162 words (`agent-standard-new`).

The user can get an explanation that quotes code they can't find, skips a change, or repeats itself. **Outcome:** explanations meet the § 4 rules reliably, as shown by repeated eval runs, with no loss in music or code quality.

## Scope

1. **Quotes:** new code must be in the applied file. Removed or replaced code may be quoted only when the reply says so, and only if it was in the original file.
2. **Coverage:** every change that adds or changes code is explained. When one idea is applied to several parts, the reply quotes each part's new code, or one example plus a list naming every other part.
3. **No repeats** across the conversation: earlier explanations get at most a short mention.
4. **Length:** targeted-edit replies stay under about 120 words, whole-file walkthroughs under 160, with no limit when the user asks for detail.
5. **Eval:** the checks change to match rules 1–4, with new fixtures for: one idea across several parts, a removal, a replacement, a repeat across turns, and a whole-file walkthrough.

## Non-goals

- Any change to marks, chips, the change bar or chat rendering.
- New explanation features.
- Changes to what is sent to the provider or the API contract, beyond a new prompt version if engineering needs one.
- Hiding or rewriting bad quotes in the app (open question 1).

## Acceptance criteria

From the durable doc, criteria 22–26:

1. A quote of removed or replaced code passes only if it was in the original file and the reply labels it. Any other quote must be in the applied file.
2. One idea applied to several parts passes coverage with a quote for each part, or one example plus every other part named.
3. Re-explaining something from an earlier turn fails; a short mention passes.
4. Targeted replies are at most 120 words and walkthroughs at most 160, unless detail was asked for.
5. Every explanation fixture passes in at least 2 of 3 runs (`--repeat 3`), and the pass rate on the other checks is at least the previous version's.

## Decisions made

- Product (2026-12-01): the quality bar above, including allowing labelled quotes of removed or replaced code and tightening targeted replies to about 120 words.
- Carried from #180: changes still apply directly with undo, and teaching happens with every code change.

## Assumptions

- The fix is in the agent's instructions and the eval, not in the app.
- "Short mention" means one clause naming the function, for example "`.jux(rev)` again, now on the bass".
- Three runs per fixture is enough evidence, as for #54.

## For engineering, not product

- Whether this is a new prompt version (README § Versioning says a change that could alter output needs one) and how it's worded.
- How the eval recognises a labelled removal or replacement, part coverage, and a short mention.
- Whether the eval's word count excludes quoted code.
- Whether the live eval runs with `--repeat 3` in CI or by hand for this change.

## Open questions

1. If instructions alone can't meet the bar, should the app stop presenting a quote that isn't in the file as code? Product's default is no; decide with eval results in hand.

## Risks

- **Instruction trade-offs:** tighter rules can make replies stiff, or hurt music and code checks. Criterion 5 guards against this.
- **Eval noise:** single runs vary, so the bar is 2 of 3.
- **Over-strict checks:** a check that's too literal can fail good replies, for example a quote reformatted with different spacing. Engineering should calibrate the checks against the reference replies.
