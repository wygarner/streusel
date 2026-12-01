---
title: Create agent makes targeted edits (prompt v6)
type: enhancement
issue: 171
status: in review
---

# Task brief: targeted edits

- **Product brief:** [product-brief.md](product-brief.md)
- **Contracts:** [packages/prompts/README.md](../../packages/prompts/README.md), [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md)

**Approval:** given with the implementation PR (requested directly by the operator, 2026-12-01).

## Decisions

| # | Decision |
|---|---|
| T1 | **Edit blocks in the reply text, not a write tool.** Tools stay read-only, and the API contract changes only by the enum gaining `v6`. |
| T2 | **Exact, unique matches against the original file, all or none** (`applyEdits`). No fuzzy matching: a wrong guess would change code nobody asked about. |
| T3 | **One correction per turn**, in `runAgentTurn` (`check`), shared by the app and the eval. The message names the reason and repeats no code. |
| T4 | **Edits are dispatched to the untouched editor state** as minimal changes in one transaction, without `setState`. Whole files keep the streaming path. |
| T5 | **A cut-off reply with edits changes nothing.** A partial set of edits may not make sense. |

## Subtasks

1. `packages/shared`: `v6`.
2. `packages/prompts`: `prompts/v6`, `edits.ts`, `parseChatReply`, `check`, eval check 20 and fixtures.
3. `apps/web`: `generate.ts`, `useChat.ts`, `ChatTab.tsx`, `CodeEditor.tsx`.
4. Docs.

**Migration:** none. **Privacy:** what is sent is unchanged, plus the rejected reply in a correction. **Logging:** `[streusel] AI edits not applied` with failure categories only.

## Tests

`pnpm build && pnpm lint && pnpm typecheck && pnpm test`; `pnpm --filter @streusel/web test:e2e`; the live eval in CI.

| Branch | PR | State |
|---|---|---|
| `enhancement/171-targeted-edits` | implementation, into `develop` | open |
