---
title: AI-assisted track creation with a user-provided key
type: new-feature
issue: 8
status: awaiting-plan-approval
---

# Task brief: AI-assisted track creation with a user-provided key

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [AI-assisted track creation](../../docs/product-docs/features/ai-assisted-track-creation/README.md)
- Issue: [#8](https://github.com/wygarner/streusel/issues/8). Depends on [#6](https://github.com/wygarner/streusel/issues/6) (`evaluateHeadless`) and [#7](https://github.com/wygarner/streusel/issues/7) (editor, player, parent CSP).
- Contracts: [architecture.md § AI features, § Running untrusted code](../../docs/system-docs/engineering/architecture.md), [stack.md § AI provider access](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (from #7)

## Summary

The browser calls Anthropic's Messages API directly with the user's own key and streams Strudel code into the editor. It has two modes: new track, and edit the current pattern. Prompts are versioned in `packages/prompts`, and a non-blocking CI eval scores them with #6's headless evaluator. No server code changes. The Streusel API never sees the key, prompt, or completion.

## Subtasks (narrow → wide)

### 1. `packages/prompts` (`@streusel/prompts`)

- `src/v1/system.md`: the instructions plus a compact Strudel reference: mini-notation, `setcps`, `stack`, `s`, `note`, `.s()`, common effects, the default-bank sample names (the same eight as #6's drum map plus the synth names), and the rule "output only JavaScript, no prose, no markdown fences, start with `setcps(`".
- `src/index.ts`:

  ```ts
  export const PROMPT_VERSION = 'v1';
  export const DEFAULT_MODEL = 'claude-opus-5-5';
  export function buildRequest(input: { mode: 'new'; prompt: string } | { mode: 'edit'; prompt: string; currentCode: string }): {
    system: string; messages: Anthropic.MessageParam[];
  };
  export function extractCode(text: string): string; // strips a stray ``` fence if the model adds one
  ```

  In edit mode, the current code goes in its own user content block, labelled as the pattern to modify. It is treated as data, not instructions.
- The package has no runtime dependency on the SDK beyond types (`@anthropic-ai/sdk` as a dev/peer dependency for `MessageParam`), so it is safe to import from the browser and from Node.
- Unit tests: `buildRequest` shapes for both modes, `extractCode` cases (fenced, unfenced, leading prose).

### 2. Browser client (`apps/web/src/features/ai/`)

- `anthropic.ts`: `new Anthropic({ apiKey, dangerouslyAllowBrowser: true })` from `@anthropic-ai/sdk` (pinned exact, currently `1.10.0`). The SDK sends `anthropic-dangerous-direct-browser-access`. `client.messages.stream({ model: DEFAULT_MODEL, max_tokens: 16000, thinking: { type: 'adaptive' }, output_config: { effort: 'medium' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', system, messages })`. Forward each `text_delta` to the editor as it arrives. Expose an `AbortController` for a Stop button.
  - The model ID and effort are constants in `@streusel/prompts` (`claude-opus-5-5` at `medium`), so a change happens in one place and is re-evaluated by CI. The user pays with their own key.
  - Server-side refusal fallbacks are on (`fallbacks: 'default'`). Check `stop_reason`: `refusal` → plain message "The model declined this request". `max_tokens` → keep the partial code and show "Output was cut off".
  - Errors: map the SDK's typed errors (`AuthenticationError` → "Key rejected", `RateLimitError`, `APIConnectionError` → "Couldn't reach Anthropic (check network/CORS)", other `APIError` → generic). Never show the raw error body. Never log it.
- **Key storage:** `localStorage` key `streusel.anthropicKey`, read and written only through `keyStore.ts` (try/catch). It is read only at the point of the provider call. It is never put in React context, URL, or console.
- **Settings UI:** a password-type input, Save, and **Clear key**. Show "Stored only in this browser. Sent only to api.anthropic.com".
- **Generate panel:** a prompt textarea, a mode toggle (New / Edit current; Edit is disabled when the editor is empty), Generate / Stop. In both modes the stream replaces the editor contents. Edit mode keeps one undo step so the user can go back to the previous code. **No autoplay**: when generation finishes, the Play button is ready but not pressed.
- Prompts and completions are not saved anywhere: no history, no `localStorage`, nothing after a reload (product decision).
- Parent CSP (from #7): add `https://api.anthropic.com` to `connect-src`. Nothing else changes. The player CSP is unchanged.

### 3. Key isolation tests (issue "Done when")

- With `fetch` mocked to record every request: run a full new-track and edit generation with a sentinel key `sk-ant-TEST-SENTINEL`, then convert a job and poll. Assert that the sentinel, the prompt text, and the completion text appear in **no** request whose URL is under `/api`, and that the sentinel goes only to `https://api.anthropic.com` in the `x-api-key` header.
- Spy on `sendToPlayer` and on the iframe `contentWindow.postMessage`: across generate → play → stop, assert that no message contains the sentinel or the prompt, and that every message parses as `ParentToPlayer`.
- Lint: extend #7's `no-restricted-imports` so that `keyStore.ts` can be imported only from `features/ai/**`.

### 4. Eval harness (`packages/prompts/eval/`)

- `fixtures/*.json`: `{ id, mode, prompt, currentCode?, constraints: { bpm?: number; bpmTolerance?: number; instruments?: string[]; minEvents?: number } }`. Start with about 8 fixtures (e.g. "four-on-the-floor house beat at 124 bpm", "slow ambient pad in d minor", an edit fixture "add a hi-hat line").
- `eval/run.ts` (Node): for each fixture, stream with the same `buildRequest`, `extractCode`, model, and effort as the browser. Then check:
  1. parses (`@strudel/transpiler` transpile without throwing)
  2. evaluates headlessly (`evaluateHeadless(code, { cycles: 8 })` from `@streusel/pattern-gen/headless`)
  3. produces events over 8 cycles (≥ `minEvents`, default 1)
  4. meets constraints: `cps × 60 × 4` within `bpmTolerance` (default ±3) of `bpm`, and every `instruments` entry appears as an event `s` value.
- Output: a markdown table (fixture × check, pass rate, `PROMPT_VERSION`, model) written to stdout and to `$GITHUB_STEP_SUMMARY` when it is set. Exit code is 0 unless the harness itself crashes.
- Script: `pnpm --filter @streusel/prompts eval`. It reads `ANTHROPIC_API_KEY` from the environment only.
- CI: a new `prompt-eval` job in `ci.yml`, with `continue-on-error: true`, run only when `packages/prompts/**` or `packages/pattern-gen/**` change (add a `prompts` output to the `changes` filter), and skipped when the `ANTHROPIC_API_KEY` secret is empty. **Manual step for Wyatt:** add the repo secret `ANTHROPIC_API_KEY` (a separate key with a low spend limit).

### 5. Docs

- `packages/prompts/README.md`: versioning rule (a prompt change gets a new `vN` directory; the eval report names the version), how to run the eval, and fixture format.
- `configuration-and-secrets.md`: browser storage key `streusel.anthropicKey`; CI secret `ANTHROPIC_API_KEY` (eval only, never used at runtime).
- `player-sandbox.md`: the parent CSP now includes `api.anthropic.com`.
- The product doc's status line.

## Files likely to change

`packages/prompts/**` (new), `apps/web/src/features/ai/**` (new), `apps/web/src/App.tsx`, `apps/web/index.html` (CSP), `apps/web/package.json`, `pnpm-lock.yaml`, `eslint.config.js`, `.github/workflows/ci.yml`, `docs/system-docs/{security/configuration-and-secrets.md,engineering/player-sandbox.md}`.

## Contracts that must not change

- The key, prompt, and completion never go to the Streusel API or into server logs, and the key never goes to the player.
- Generated code runs only in #7's opaque-origin player, and only when the user presses Play.
- No API, worker, schema, or migration changes.

## Success criteria

Product doc acceptance criteria 1–6: the key can be added, cleared, and used in both modes; the isolation tests pass; there is no server path; the editor streams and stays editable; play is user-initiated through the sandbox; and the CI eval job reports a pass rate without blocking merges.

## Database migration

None.

## Logging and alerting

No server logging (there is no server path). The browser logs at most the failure category (`auth`, `rate_limit`, `network`, `refusal`, `max_tokens`, `api`) to the console, never the key, prompt, completion, or provider response body. The CI eval writes completions only for repo fixture prompts (no user data) to the job summary. It never prints the key: GitHub masks the secret, and the harness never prints its environment.

## Branches and PRs

| Purpose | Branch | PR target | Status |
|---|---|---|---|
| Task brief (this doc) | `docs/8-ai-assisted-track-creation-task-brief` | `develop` | Open, awaiting approval |
| Implementation | `new-feature/8-ai-assisted-track-creation` (re-cut from `develop` after #6 and #7 merge; the product-brief branch of this name is already merged) | `develop`, `Closes #8` | Not started |
