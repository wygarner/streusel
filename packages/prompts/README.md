# @streusel/prompts

Versioned prompt instructions for AI-assisted track creation, the request builder the browser uses, and a non-blocking eval harness.

Product behaviour: [docs/product-docs/features/ai-assisted-track-creation](../../docs/product-docs/features/ai-assisted-track-creation/README.md). Principle: [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md).

## What's here

| Path | What |
|---|---|
| `src/v1/system.ts` | System prompt v1: output rules, a compact Strudel reference, and the sound names the player actually has |
| `src/index.ts` | `buildRequest(input)`: the exact Messages API request, shared by the browser and the eval. `extractCode(text)`: code from a (possibly streaming) completion. `MODEL`, `EFFORT`, `PROMPT_VERSION` |
| `src/eval/` | The eval harness (Node only; it uses the headless evaluator) |
| `fixtures/*.json` | Eval fixtures: a prompt (and current code, for edit mode), constraints, and a known-good `reference` output |

`src/index.ts` is browser-safe: no evaluator and no network. The browser calls Anthropic itself in `apps/web/src/features/ai/generate.ts`, with the user's key.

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

`mode` is `new` or `edit` (edit needs `currentCode`). Fixtures are repository data only, never user prompts.
