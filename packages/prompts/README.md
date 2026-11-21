# @streusel/prompts

Versioned prompt instructions for AI-assisted track creation, the request builder the browser uses, and a non-blocking eval harness.

Product behaviour: [docs/product-docs/features/ai-assisted-track-creation](../../docs/product-docs/features/ai-assisted-track-creation/README.md). Principle: [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md).

## What's here

| Path | What |
|---|---|
| `prompts/<version>/*.md` | **The prompt text, in Markdown.** `v1/system.md` (one-shot output rules) includes `v1/code-rules.md` and `v1/strudel-reference.md`. `v2/system.md` (the Create chat, #46) includes the same two files. Read and review prompts here |
| `scripts/compile-prompts.mjs` | Compiles every `prompts/**/*.md` into `src/generated/prompts.ts`, one string constant per file (`v1/code-rules.md` → `V1_CODE_RULES`), with includes expanded. Runs as the first step of `build` |
| `src/generated/prompts.ts` | **Generated, committed. Don't edit.** `prompts:check` and a unit test fail when it's out of date. In CI, `pnpm build` regenerates it and the next step (`git diff --exit-code`) fails if the committed copy was stale |
| `src/v1/system.ts` | Exports `SYSTEM_V1`, `CODE_RULES` and `STRUDEL_REFERENCE` from the generated module, plus the `DRUM_SOUNDS`/`SYNTH_SOUNDS`/`EXTRA_SAMPLES` arrays (also written literally in the Markdown; a test keeps them in step) |
| `src/v2/system.ts` | Exports `SYSTEM_V2` and the `<file>` tags (`FILE_OPEN`, `FILE_CLOSE`; a test checks the Markdown uses the same tags) |
| `src/index.ts` | v1: `buildRequest(input)` (one-shot new/edit) and `extractCode(text)`. v2: `buildChatMessages({ turns, message, currentCode })` (the bounded messages a client sends to the local API), `buildProviderRequest(envelope)` (the fixed provider request for a validated `AiMessagesRequest`), `buildChatRequest(input)` (both together, for the eval) and `parseChatReply(text)`. Shared: `MODEL`, `EFFORT`, `MAX_TOKENS`, `PROMPT_VERSION` (v1), `CHAT_PROMPT_VERSION` (v2), `CHAT_CONTEXT_BUDGET` (re-exported from `@streusel/shared`'s `AI_CONTEXT_BUDGET`) |
| `src/eval/` | The eval harness (Node only; it uses the headless evaluator). `report.ts` builds the per-version report |
| `fixtures/*.json` | Eval fixtures: a prompt (and current code, for edit mode), constraints, and a known-good `reference` output |

`src/index.ts` is browser-safe: no evaluator and no network. The browser never calls Anthropic: `apps/web/src/features/ai/generate.ts` (`streamChat`, prompt v2) sends `buildChatMessages` output to the local API, which holds the operator's key (#57). v1 (`buildRequest`) is used only by the eval now, so its fixtures stay comparable.

## Server transport boundary (#57)

The approved direction ([server-managed Create AI](../../docs/product-docs/features/server-managed-create-ai/README.md), [task brief](../../tasks/server-managed-ai-key/task-brief.md)) moves the provider call into the local API:

- A client builds only the conversation: `buildChatMessages(input)` returns `{ messages, trimmed }`. It sends `{ promptVersion: 'v2', messages }` to `POST /ai/messages`. `AiMessagesRequest` in `@streusel/shared` validates that body strictly.
- The API (`apps/api/src/ai/provider.ts`, the only runtime module with the key) calls `buildProviderRequest(envelope)`. Model, effort, token limit, system prompt and betas come from the prompt version here. A client can never choose them.
- The eval uses `buildChatRequest`, which is `buildProviderRequest` applied to `buildChatMessages`. A unit test proves the two produce the same request, so the eval scores what the API sends.
- Adding a prompt version means extending `AI_PROMPT_VERSIONS` and its allowed block types in `@streusel/shared`, and its settings in `buildProviderRequest`.

The web app (`apps/web/src/features/ai/generate.ts`) sends `buildChatMessages` output to the local API; `buildChatRequest` (below) is kept for the eval.

## Chat protocol (v2)

- **Request.** The earlier turns go first, oldest first. Assistant turns are sent as their message text, plus `[changed the file]` when they changed it; old file versions are never re-sent. The new user message comes last, after the **current** file in a `<pattern>` data block. The file can include the user's own edits since the last turn.
- **Reply.** A short plain-text message. When the reply changes the file, it adds exactly one `<file>…</file>` block holding the **complete** new file; no block means no change. `parseChatReply` is safe on partial streaming text. It returns `{ message, file: { code, complete } | null }`, hides a half-written tag, and never treats a fenced code example in the message as a file.
- **Context budget.** When the messages total more than `CHAT_CONTEXT_BUDGET` (120 000 characters), the oldest turns are dropped and `trimmed` is set. The new message and the current file are always sent. Consecutive same-role turns, for example a failed turn the user retried, are merged so roles alternate.
- The conversation itself is never stored here or anywhere else. The browser keeps it in memory: product doc [create-workspace](../../docs/product-docs/features/create-workspace/README.md).

## Model

`claude-opus-5-5` at effort `medium`, adaptive thinking, streaming, with server-side refusal fallbacks (`fallbacks: 'default'`). The operator pays with the key configured on their local API (`ANTHROPIC_API_KEY`). To change the model or effort, edit the constants in `src/index.ts`, then re-run the eval and compare.

## Editing prompts (Markdown)

```sh
$EDITOR packages/prompts/prompts/v2/system.md
pnpm --filter @streusel/prompts prompts:compile   # regenerate src/generated/prompts.ts (build does this too)
pnpm --filter @streusel/prompts test              # hash pins, drift check, eval dry run
```

- A file's single trailing newline is dropped, so a prompt ends exactly where its text does.
- `{{include:<path>.md}}` inserts another prompt file, resolved relative to the including file and confined to `prompts/`. Includes can nest, and cycles are an error.
- Any other `{{…}}` is an error, so a typo can't ship as literal text. Write tags like `<file>` literally.
- There is no runtime templating: the browser and the eval import the same compiled strings.
- Repository Markdown is ignored by Prettier (`*.md` in `.prettierignore`), so formatting tools never change prompt bytes.

## Versioning

A prompt change that could change output goes in a new directory (`prompts/v3/`), with its version constant bumped and its request builder switched over in the same PR. v1 and v2 were moved to Markdown byte for byte (#54): unit tests pin both prompts' SHA-256, so any change to their files fails. The eval report has one section per version, each with its own pass rate, so versions stay comparable and are never averaged together. Every shipped version is hash-pinned, so any change to its text needs a new version.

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

The report has one markdown table per prompt version, each with its own pass rate, printed to stdout and appended to `$GITHUB_STEP_SUMMARY` in CI. The exit code is 0 unless the harness itself fails: quality is signal, not a merge gate. Provider errors are recorded as error type and status only. Unit tests (`pnpm --filter @streusel/prompts test`) run the dry run, so every fixture's reference must pass the checks.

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
