---
title: "Create chat explanation quality (prompt v8)"
type: bug-fix
issue: 192
status: awaiting product decision (Q10)
---

# Task brief: explanation quality

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable doc:** [create-chat-change-explain § Explanation quality](../../docs/product-docs/features/create-chat-change-explain/README.md#explanation-quality-192) (product criteria 22–26; § 4 refined)
- **Issue:** [#192](https://github.com/wygarner/streusel/issues/192)
- **Builds on:** [#180 task brief](../create-chat-change-explain/task-brief.md), PR [#191](https://github.com/wygarner/streusel/pull/191)
- **Contracts:** [packages/prompts/README.md](../../packages/prompts/README.md) (§ Versioning, checks 21–24), [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)

**Approval:** given by the operator by merging the planning PR (#194), 2026-12-02.

## Evidence

v7's first live run ([CI run 46805109649](https://github.com/wygarner/streusel/actions/runs/46805109649), single run): v6 15/18, v7 14/18. The explanation failures:

| Fixture | Eval note | Product rule |
|---|---|---|
| `agent-explain-no-repeat` | 1 quote not in the file; re-explained 1 term | Quotes; no repeats |
| `agent-standard-add-pianoroll` | 1 quote not in the file; 2 changes not quoted | Quotes; coverage |
| `agent-standard-new` | 162 words | Length |

The report records only check names and counts, never quoted text, so we can't see which quotes failed. A likely cause is a quote of the replaced code (for example `.lpf(800)` before the change). v7's check 21 rejects that, and product now allows it when the reply labels it.

## Decisions (engineering)

| # | Decision | Why |
|---|---|---|
| Q1 | **Prompt v8** = v7 with revised reply rules only. `AGENT_PROMPT_VERSION = 'v8'`, `AGENT_PROMPT_VERSIONS = ['v7', 'v8']`, and `AI_PROMPT_VERSIONS` gains `v8` with v7's allowed blocks. v7 stays served and hash-pinned. | Any change that could alter output is a new version (README § Versioning). Same model, effort and limits. |
| Q2 | **v8 reply-rule changes:** (a) quote new code by copying it from your `<new>` blocks; quote removed or replaced code only with "removed", "replaced" or "instead of" in the same sentence. (b) For one idea applied to several parts: quote each part's new code, or one example and then name every other part. (c) Already explained earlier: one clause only, with the example from the product doc. (d) About 120 words for edits, 160 for a whole file, no limit when asked for detail. (e) A one-line self-check before the blocks: every quote is in a `<new>` block or labelled as removed; every edit is mentioned. | Each rule maps to one failure in the evidence table. |
| Q3 | **Check 21 (v8):** a code-like quote passes if it's in the applied file. Otherwise it passes only if it's in the original file and its sentence matches `/\b(remov|replac|instead of|dropp|delet|swapp)/i`. Unchanged for v7. | Product criterion 22, kept mechanical. |
| Q4 | **Check 22 (v8) coverage:** a change with inserted code is covered by a quote from its lines (as v7), or by the message naming the part. A part's names are its edit `label` and any `.label("…")` value, `const` name or sound name (`s("…")`, `.s("…")` first token) on its changed lines, matched case-insensitively as whole words. A pure deletion is covered when the message mentions it or contains a labelled removal quote. Deletions never count as missing on v7. | Product criterion 23. Names come from the code and labels, never guessed. |
| Q5 | **Check 23 (v8) length:** prose words only. Fenced blocks are excluded, and each inline code span counts as one word. Limit 120 for targeted replies, 160 for `<file>` replies. v7 keeps 160 on all words. | The product brief left this to engineering. Prose length is what the reader feels; code quotes are the point of the feature. |
| Q6 | **No-repeat (v8):** unchanged rule (a term in at most one sentence), now also run on fixtures whose earlier turn answered a question. | Product criterion 24. |
| Q7 | **Repeated live eval:** `ci.yml`'s `workflow_dispatch` gains an `eval_repeat` input (1–10, default 1) passed as `-- --repeat N`. Push and PR runs stay at 1, so normal cost is unchanged. The implementation PR records one dispatched `eval_repeat: 3` run. | Product criterion 26 needs 3 runs; dispatch keeps the extra cost opt-in. |

**Product questions:** none blocking. Open question 1 (an app-side guard) stays deferred: decide after the `--repeat 3` result.

## Amendment 1 (2026-12-02, after the review of PR #195)

**Review of [#195](https://github.com/wygarner/streusel/pull/195).**
- Process is in order: it targets `develop`, #192 is open with `bug-fix`, CI is green (`prompt-eval` is non-blocking), and the code matches Q1–Q5 and Q7.
- **The success criteria aren't met.** The PR's single live run scored v7 14/21 and v8 13/21.
- Two of the causes are plan errors (below), not implementation errors.
- The implementation's deviation, `explainFrom: 'v8'` instead of a rewritten piano-roll reference, **is accepted**. The original instruction couldn't hold while v7 is scored unchanged.

| # | Finding | Severity |
|---|---|---|
| F1 | **Q6 contradicts product criterion 24.** "A term in at most one sentence" fails a summary sentence plus the one-clause mention v8 asks for. Both repeat fixtures fail on both versions for this reason. | Blocking (plan error) |
| F2 | **Quote failures can't be diagnosed.** "Quote not in the file" fails in 5 fixtures on both versions, including fixtures whose references pass, but the report hides quote text, so near-copies (spacing, elisions, paraphrase) can't be told apart from invented code. | Blocking (plan error) |
| F3 | Two v8 replies at 121 and 122 prose words against 120. The model aims at the limit rather than under it. | Minor (prompt) |
| F4 | `REMOVAL_WORDS` satisfies a deletion's coverage if it appears anywhere in the prose, even about another change. Acceptable for now, and noted. | Info |

**Amended decisions:**

| # | Decision | Why |
|---|---|---|
| Q6′ | **No-repeat (v8):** a reply fails if a sentence that names a term in `explained`, *other than the reply's first sentence*, has more than 15 prose words (inline quotes count as one word, as in Q5). The summary sentence and short mentions pass. v7 is still scored as it shipped. | Matches product criterion 24: a short mention passes, re-explaining fails. |
| Q8 | **Eval diagnostics:** for a failed check 21, the Explained cell lists up to 3 failing quotes, each truncated to 60 characters, with `\|`, backticks and line breaks escaped. This reverses the #180 rule "never quoted text", **for the eval report only**. | The eval sees only repository fixtures (synthetic, #54 A19) and model replies to them. No user data, key or file ever reaches it. App and API logging rules are unchanged. |
| Q9 | **Spacing calibration (v8):** when matching quotes against the file, ignore whitespace next to `(`, `)`, `,`, `[` and `]` on both sides. Whitespace inside quoted strings elsewhere still counts, since spaces separate steps in mini-notation. | Product risk 3 asked engineering to calibrate for "a quote reformatted with different spacing". |
| Q10 | **Elided quotes (`…` or `...`) are a product question, not decided here.** If the Q8 diagnostics show elisions are the main cause, route to `/product`: does a quote with an ellipsis count as real when every part is in the file? | It changes what "quotes are real" means to the user. |
| Q11 | **v8 hasn't shipped, so its text may be revised in place in #195** (with the pin updated) rather than becoming v9. One revision is allowed: for example, aim for about 100 words so replies land under 120 (F3), and add a worked "summary + short mention" example. | README § Versioning pins *shipped* versions. |

**Amended order of work in #195:**
1. Q6′, Q8 and Q9 in `eval/explain.ts` and `report.ts`, with unit tests in both directions.
2. Push, and read the PR's single live run with the diagnostics.
3. Then either route Q10 to `/product`, or make the one prompt revision (Q11).
4. Then, with the operator's go-ahead on cost, run `gh workflow run ci.yml --ref bug-fix/192-explanation-quality -f eval_repeat=3`.

The success criteria are unchanged. If they still aren't met after step 4, stop and return the results to `/product` for open question 1, the app-side guard.

**Docs:** `packages/prompts/README.md` records Q6′, Q8 and Q9, and states that eval diagnostics can show fixture-derived quotes.

## Amendment 2 (2026-12-02, after #195 merged)

**#195 merged without CI** (`d837ead`), at the operator's request during a GitHub Actions outage. Its body was changed to `Refs #192`, so #192 stays open. Locally, build, lint, typecheck, `prompts:check` and the full test suite passed. A full CI run on `develop` afterwards passed every job.

**v8 has shipped.** `AGENT_PROMPT_VERSION` is v8 on `develop`, and its hash is pinned. Q11's in-place revision is no longer possible: any prompt revision is now **v9**, with v8 kept and pinned (README § Versioning).

**Live eval with the Amendment 1 diagnostics.** One run on `develop`: [run 46943166545](https://github.com/wygarner/streusel/actions/runs/46943166545), `eval_repeat: 1`.

| | v7 | v8 |
|---|---|---|
| Fixtures passed (all checks) | 16/21 | 16/21 |
| Checks 1–20 | 21/21 | 20/21: `agent-song-adapt` used all 8 lookups and made no file change |
| Explanation failures (of 11 `explain` fixtures scored) | 4: no-repeat (v7 rule), coverage, two check-21 fails | 4, **all check 21** |

The v8 check-21 failing quotes:

| Fixture | Failing quote | Cause |
|---|---|---|
| `agent-standard-add-pianoroll` | `stack(...)` | elided |
| `agent-keep-sounds` | `<...>` | elided |
| `agent-standard-new` | `"<[a1@3 e2] ...>"` | elided |
| `agent-explain-no-repeat` | a full `note("<[…] […]>")` bass line | not elided; the reply isn't in the report, so the mismatch can't be diagnosed |

v7 shows the same pattern: `.lpf(slider(...))` is elided. The Q6′ and Q9 fixes cleared the earlier false failures: both repeat fixtures, `chat-empty-file` and `chat-followup` now pass on v8.

**Decision: Q10 goes to `/product`.** Elisions are the main cause of check-21 failures on v8, so under Q10 this is a product question, not a calibration or prompt fix:

> Does a quote with an ellipsis (`…` or `...`) count as real when every part of it is in the file, in order?

- **If yes:** a follow-up amendment specifies the matching (split on the ellipsis, each part spacing-free and in order, within one line or part), with tests in both directions. Then the 3-run dispatch.
- **If no:** v9 adds one reply rule, "quote whole expressions, never shorten with `...`", with a worked example. Then the 3-run dispatch.

No prompt or check change happens until `/product` answers. The success criteria and the 3-run bar are unchanged. The 3-run dispatch still needs the operator's go-ahead on cost.

**Watch item:** `agent-song-adapt` on v8 ran out of lookups without changing the file. That's a single run; the 3-run dispatch shows whether it's a regression on checks 1–20.

## Subtasks (narrow to wide)

1. **`packages/shared`** — `src/ai.ts`: `v8` in `AI_PROMPT_VERSIONS` and `ALLOWED_BLOCKS`; `shared.test.ts` (the unknown-version example becomes `v9`). `apps/api/src/ai/routes.test.ts`: accept `v8`.
2. **`packages/prompts`**
   - `prompts/v8/system.md` (v7's includes) and `prompts/v8/reply-rules.md` (Q2); `src/v8/system.ts`; regenerate `src/generated/prompts.ts`; pin v8's SHA-256.
   - `src/index.ts`: versions and provider settings (Q1).
   - `src/eval/explain.ts`: version-aware checks (Q3–Q6). `checkExplanation` takes `version` and `original` (the file before) and the reply's edit labels.
   - `src/eval/score.ts`: `EXPLAIN_VERSIONS = ['v7', 'v8']`; pass `original`, labels and version. `fixtures.ts`: `explainReference` applies to v7 and v8 (one known-good reply that passes both).
   - Fixtures: revise `agent-standard-add-pianoroll`'s `explainReference` to the one-example-plus-names form. New fixtures, all `explain: true`, all synthetic:
     - `agent-explain-removal` (delete a part; the reply quotes the removed line, labelled);
     - `agent-explain-replace` (replace a filter value; the reply quotes the old value with "replaced");
     - `agent-explain-question-then-change` (turn 1 answered "what does `.jux` do?"; turn 2 asks to apply it; `explained: ["jux"]`).
     - The "one idea across several parts" and "whole-file walkthrough" cases are already covered (`agent-standard-add-pianoroll`, `chat-empty-file`, `agent-standard-new`).
   - Tests: `explain.test.ts` (labelled removal passes and unlabelled fails, coverage by name, prose word count, v7 behaviour unchanged); `prompts.test.ts` (v8 pin, sections equal to v7 except "How to reply", budget, versions `['v7', 'v8']`, the fixture list).
   - `README.md`: v8 and the v8 behaviour of checks 21–23.
3. **CI** — `.github/workflows/ci.yml`: the `eval_repeat` dispatch input (Q7). Its comment states the cost.
4. **`apps/web`** — `ai.test.tsx` and `agent.test.tsx` expect `promptVersion` `v8`. No UI change.
5. **Docs** — `architecture.md § AI features` (prompt v8), product doc status line, this brief's branch table.

## Must be preserved

- **Privacy:** what is sent to `POST /api/ai/messages` is unchanged in shape. Labels and marks are never sent back. The key stays on the local API. Eval notes stay as check names and counts only: never quoted text, labels or code.
- **#180 behaviour:** marks, chips, change bar, safe rendering, targeted-edit format and all-or-none apply are untouched.
- **v7 scoring is unchanged** (checks 21–24 as shipped), so v7 and v8 stay comparable in the report.
- v2–v7 hash pins unchanged.

## Migration

None.

## Logging and alerting

No runtime code changes and no new log lines. The eval report gains no new fields beyond the existing Explained cell's counts. No alerting.

## Success criteria

- Product criteria 22–26.
- One dispatched `eval_repeat: 3` run on the implementation branch where:
  - every `explain: true` fixture passes v8 in at least 2 of 3 runs;
  - v8's pass rate on checks 1–20 is at least v7's in the same run.
- If the bar isn't met after one prompt revision within the PR, stop and return the results to `/product` for open question 1. Don't loosen the checks to pass.

## Test plan

```sh
pnpm build && pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @streusel/prompts prompts:check
pnpm --filter @streusel/prompts test         # checks, fixtures (dry run), pins
gh workflow run ci.yml --ref bug-fix/192-explanation-quality -f eval_repeat=3   # live, operator-approved cost
```

No Python areas are touched. No e2e changes: the UI doesn't change.

## Risks

- **Check calibration:** the removal-word list and name matching can be too strict or too loose. Unit tests fix both directions, and every reference reply must pass.
- **Instruction trade-off:** a longer reply rule can cost music or code quality. The v8-vs-v7 comparison on checks 1–20 guards this.
- **Eval cost:** 3 runs of about 20 fixtures on two versions. It only runs on dispatch.

## Branches and PRs

| Branch | PR | Purpose | State |
|---|---|---|---|
| `bug-fix/192-explanation-quality-product-brief` | [#193](https://github.com/wygarner/streusel/pull/193) | Product doc and brief | merged |
| `docs/192-explanation-quality-task-brief` | [#194](https://github.com/wygarner/streusel/pull/194) | Task brief | merged |
| `docs/192-task-brief-amendment` | [#196](https://github.com/wygarner/streusel/pull/196) | Amendment 1 | merged |
| `bug-fix/192-explanation-quality` | [#195](https://github.com/wygarner/streusel/pull/195), into `develop`, refs #192 | Subtasks 1–5, then Amendment 1 | merged without CI (`d837ead`) |
| `docs/192-task-brief-amendment-2` | this PR | Amendment 2 | open, awaiting approval |
| to be decided after Q10 | implementation, into `develop`, closes #192 | Q10 follow-up (checks or v9) | not started |
