---
title: Create chat piano rolls are always coloured and labelled (prompt v5)
type: enhancement
issue: 84
status: approved
---

# Task brief: coloured, labelled piano rolls in the Create chat

## Links

- Product brief: [product-brief.md](product-brief.md) (operator decisions, 2026-11-23)
- Durable product doc: [Streusel code standard](../../docs/product-docs/features/code-standard/README.md) §8, §10 and Decisions
- Issue: [#84](https://github.com/wygarner/streusel/issues/84) (`enhancement`). The implementation PR uses `Closes #84`; docs commits use `Refs #84`.
- Parent task: [code-standard task brief](../code-standard/task-brief.md) (E1, E10, E11)
- Contracts: [packages/prompts/README.md](../../packages/prompts/README.md) (prompt versioning, eval checks 15–18), [packages/pattern-gen/README.md](../../packages/pattern-gen/README.md) (`checkStandard`), [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (unchanged)

## Findings

- `@strudel/draw@1.2.6` `pianoroll({ labels: 1 })` draws each note's `label` value and falls back to the note or sample name when it has none (`pianoroll.mjs:251`). `label` is a core control (`@strudel/core` `controls.mjs:1993`). Both already run in the player, so no player, protocol or bundle change is needed.
- The headless evaluator's visual stubs (code-standard E9) ignore arguments, so `.pianoroll({ labels: 1 })` already evaluates in pattern-gen tests and the eval.
- The `checkStandard` piano-roll regex already accepts arguments (`standard.ts:125`).
- v4's `code-rules.md` says edits must not add "colours … or a piano roll unless they ask for them". This is the rule behind the reported reply. Its exact text is pinned by a unit test, so changing it requires **v5** (README § Versioning).

## Engineering decisions

| # | Decision |
|---|---|
| P1 | **Prompt v5** = v4 plus the piano-roll rule. `prompts/v5/system.md` includes v4's sections (`../v4/…`, `../v3/…`), with its own `code-rules.md` and `code-standard.md`. `AI_PROMPT_VERSIONS += 'v5'` in `@streusel/shared`. `buildProviderRequest` gives v5 the same model, limits, tools and caching as v4. `AGENT_PROMPT_VERSION = 'v5'`, and `AGENT_PROMPT_VERSIONS = ['v4', 'v5']` so the eval reports both. |
| P2 | **v5 `code-rules.md`:** the edit rule keeps "keep its layout and style". Add: when the user asks for a piano roll, end the played expression with `.pianoroll({ labels: 1 })`, and give each part it shows `.color("<fixed colour of its instrument group>")` and `.label("<instrument name in plain words>")`. Parts the agent can't place in a group use `other`. Don't colour or label an existing piano roll unless asked. |
| P3 | **v5 `code-standard.md`:** each mix line also has `.label("<INSTRUMENT_LABELS value>")`, and the mix ends with `.pianoroll({ labels: 1 })`. Update the example. A test keeps the label words equal to `INSTRUMENT_LABELS` in `@streusel/shared`, as it already does for colours. |
| P4 | **`checkStandard(code, { kind, labels? })`:** with `labels: true`, every mix line must carry `.label(` and the piano roll must pass `labels: 1`. A missing label fails as `'label'`. Pattern-gen calls it without `labels`, so import output and snapshots don't change. |
| P5 | **Eval (v5 only).** Check 15 passes `labels: true` for v5. New **check 19 (labelled roll):** for a fixture with `pianoroll: 'asked'`, the reply's file ends with `.pianoroll({ labels: 1 })`, and every top-level part of the played `stack` has `.color(` with a value from `INSTRUMENT_COLORS` and a non-empty `.label("…")`. Check 18 is unchanged: unasked piano roll, header or sliders still fail. For v5 it also fails when an unasked edit adds `.color(` or `.label(`. New fixture **`agent-standard-add-pianoroll`**: a two-horn, bass and drums file in the user's own style (`setcps`, no groups), with the message "add piano roll for all the instruments". The report adds a "Labelled roll" column. |
| P6 | **Web.** The Create agent uses `AGENT_PROMPT_VERSION`, so the switch needs no other web change. Confirm the API accepts `promptVersion: 'v5'` through the shared enum. |

## Preserved behaviour

- `POST /api/ai/messages` request and response schemas are unchanged apart from the enum gaining `'v5'` (additive). v4 stays accepted.
- Imports, pattern-gen output and snapshots, panel inserts and saved files are untouched.
- Sandbox: no player, protocol, CSP or bundle change. Pattern code still runs only in the opaque-origin player.
- Privacy: labels are instrument words. Prompts, generated code and labels are not logged.

## Ordered subtasks (one implementation PR)

1. `packages/shared/src/ai.ts`: add `'v5'` to `AI_PROMPT_VERSIONS` and its allowed block types (same as v4).
2. `packages/pattern-gen/src/standard.ts` (+ test): the `labels` option and `'label'` failure.
3. `packages/prompts/prompts/v5/*.md`, `src/v5/system.ts`, `src/index.ts` (version constants, `buildProviderRequest`), `src/generated/prompts.ts` (regenerated), `src/prompts.test.ts` (v5 pinned text, label-table test, example passes `checkStandard({ labels: true })`).
4. `packages/prompts/src/eval/checks.ts`, `report.ts`, `fixtures/agent-standard-add-pianoroll.json`: check 19 and the stricter v5 check 18.
5. Docs: `packages/prompts/README.md` (v5 row, check 19). Also correct its stale line "The web app still uses the v2 chat".

## Database migration

None.

## Logging and alerting

No new failure paths. Prompt-version validation errors keep their existing handling and fields in the API's AI route. Nothing about labels, colours or code is logged.

## Test plan

```sh
pnpm --filter @streusel/shared test
pnpm --filter @streusel/pattern-gen test        # snapshots must be unchanged
pnpm --filter @streusel/prompts build && pnpm --filter @streusel/prompts prompts:check
pnpm --filter @streusel/prompts test
pnpm --filter @streusel/api test               # v5 accepted, v4 still accepted
pnpm typecheck && pnpm lint
```

No Python is touched. CI is unavailable (billing), so the PR must include this local output in place of a green CI run. Optional, with a key: run the agent eval on v4 vs v5 and paste the report, including the new fixture.

Manual check in Create: ask the chat to add a piano roll to the reported track. Each part should draw in its colour with its instrument label, and the labels should be readable on the visual strip.

## Success criteria

Product brief AC 1–5 hold. The v5 eval passes checks 15–19 on the standard fixtures. Pattern-gen snapshots are unchanged.

## Branches and PRs

| Branch | Into | Purpose | Status |
|---|---|---|---|
| `develop` (direct docs commit) | — | Product decision, product doc amendment, this brief | Committed 2026-11-23 |
| `enhancement/84-pianoroll-labels` | `develop` | Implementation, subtasks 1–5 (`/implement`) | Merged in [#85](https://github.com/wygarner/streusel/pull/85) (`6f7e9a3`), 2026-11-23 |
