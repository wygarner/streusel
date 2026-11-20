# @streusel/prompts

Versioned prompt instructions for AI-assisted track creation, the request builder the browser uses, and a non-blocking eval harness.

Product behaviour: [docs/product-docs/features/ai-assisted-track-creation](../../docs/product-docs/features/ai-assisted-track-creation/README.md). Principle: [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md).

## What's here

| Path | What |
|---|---|
| `src/v1/system.ts` | System prompt v1: output rules, a compact Strudel reference, and the sound names the player actually has. Also exports `CODE_RULES` and `STRUDEL_REFERENCE`, which v2 reuses (a unit test pins v1's exact text, so sharing can't change it) |
| `src/v2/system.ts` | System prompt v2: the Create workspace chat (#46). Reply rules, plus v1's code rules and reference |
| `src/index.ts` | v1: `buildRequest(input)` (one-shot new/edit) and `extractCode(text)`. v2: `buildChatRequest({ turns, message, currentCode })` and `parseChatReply(text)`. Shared: `MODEL`, `EFFORT`, `PROMPT_VERSION` (v1), `CHAT_PROMPT_VERSION` (v2), `CHAT_CONTEXT_BUDGET`. All build the exact Messages API request the browser and the eval send |
| `src/eval/` | The eval harness (Node only; it uses the headless evaluator) |
| `fixtures/*.json` | Eval fixtures: a prompt (and current code, for edit mode), constraints, and a known-good `reference` output |

`src/index.ts` is browser-safe: no evaluator and no network. The browser calls Anthropic itself in `apps/web/src/features/ai/generate.ts` (`streamChat`, prompt v2), with the user's key. v1 (`buildRequest`) is used only by the eval now, so its fixtures stay comparable.

## Chat protocol (v2)

- **Request.** The earlier turns go first, oldest first. Assistant turns are sent as their message text, plus `[changed the file]` when they changed it; old file versions are never re-sent. The new user message comes last, after the **current** file in a `<pattern>` data block. The file can include the user's own edits since the last turn.
- **Reply.** A short plain-text message. When the reply changes the file, it adds exactly one `<file>…</file>` block holding the **complete** new file; no block means no change. `parseChatReply` is safe on partial streaming text. It returns `{ message, file: { code, complete } | null }`, hides a half-written tag, and never treats a fenced code example in the message as a file.
- **Context budget.** When the messages total more than `CHAT_CONTEXT_BUDGET` (120 000 characters), the oldest turns are dropped and `trimmed` is set. The new message and the current file are always sent. Consecutive same-role turns, for example a failed turn the user retried, are merged so roles alternate.
- The conversation itself is never stored here or anywhere else. The browser keeps it in memory: product doc [create-workspace](../../docs/product-docs/features/create-workspace/README.md).

## Model

`claude-opus-5-5` at effort `medium`, adaptive thinking, streaming, with server-side refusal fallbacks (`fallbacks: 'default'`). The user pays with their own key. To change the model or effort, edit the constants in `src/index.ts`, then re-run the eval and compare.

## Versioning

A prompt change that could change output goes in a new directory (`src/v2/system.ts`), with `PROMPT_VERSION` bumped and `buildRequest` switched over in the same PR. The eval report names the version, so pass rates stay comparable. Typo fixes can stay in place.

## Eval

```sh
pnpm --filter @streusel/prompts... build
pnpm --filter @streusel/prompts eval -- --dry-run         # score the fixtures' reference outputs (free)
ANTHROPIC_API_KEY=… pnpm --filter @streusel/prompts eval  # live: calls the provider for every fixture
pnpm --filter @streusel/prompts eval -- --only house-beat
```

Each fixture's output is checked over 8 cycles:

1. it parses (Strudel transpiler)
2. it evaluates headlessly (`@streusel/pattern-gen/headless`, the same function scope as the player)
3. it schedules at least `minEvents` events (default 1)
4. its tempo is within `bpmTolerance` (default ±3) of `bpm`
5. every name in `instruments` appears as a sound (`s`) on some event

Chat fixtures add:

6. a complete `<file>` block is present exactly when `expectFile` is true. A reply that rightly has no file skips checks 1–5.
7. when it is present, checks 1–5 run on the file
8. every name in `keepInstruments` (sounds already in `currentCode` that the request didn't ask to change) still appears as a sound

New/edit fixtures are scored against v1 (`buildRequest`) and chat fixtures against v2 (`buildChatRequest`). The report names both versions.

The report is a markdown table with the pass rate, printed to stdout and appended to `$GITHUB_STEP_SUMMARY` in CI. The exit code is 0 unless the harness itself fails: quality is signal, not a merge gate. Provider errors are recorded as error type and status only. Unit tests (`pnpm --filter @streusel/prompts test`) run the dry run, so every fixture's reference must pass the checks.

**CI:** the `prompt-eval` job runs when `packages/prompts/**` or `packages/pattern-gen/**` change, or on manual dispatch. It uses the `ANTHROPIC_API_KEY` repo secret (a separate, low-limit key; never used at runtime) and is skipped when the secret isn't available.

## Fixture format

```json
{
  "id": "edit-add-hats",
  "mode": "edit",
  "prompt": "Add a hi-hat line playing eighth notes.",
  "currentCode": "setcps(110/60/4)\n…",
  "constraints": { "bpm": 110, "instruments": ["bd", "sd", "hh"] },
  "reference": "setcps(110/60/4)\n…"
}
```

`mode` is `new` or `edit` (edit needs `currentCode`).

A chat fixture (`mode: "chat"`):

```json
{
  "id": "chat-followup",
  "mode": "chat",
  "turns": [
    { "role": "user", "text": "Write a minimal techno beat at 128 BPM." },
    { "role": "assistant", "text": "Here's a minimal techno beat…", "changedFile": true }
  ],
  "message": "Make the hi-hats busier, but keep the kick exactly as it is.",
  "currentCode": "setcps(128/60/4)\n…",
  "expectFile": true,
  "constraints": { "bpm": 128, "instruments": ["hh"], "keepInstruments": ["bd", "cp"] },
  "reference": "Doubled the hi-hats…\n<file>\nsetcps(128/60/4)\n…\n</file>"
}
```

`turns` is optional. `reference` is a whole model reply. A question fixture sets `expectFile: false` and may leave `constraints` empty.

Fixtures are repository data only, never user prompts.
