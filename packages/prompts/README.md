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
| `prompts/v3/*.md`, `src/v3/system.ts` | **v3, the Create agent (#54).** `system.md` includes `reply-rules.md`, `code-rules.md`, `tools.md`, `harmony.md`, `melody.md`, `drums.md`, `arrangement.md`, `strudel.md` and `docs-guide.md`. Exports `SYSTEM_V3` |
| `prompts/v4/*.md`, `src/v4/system.ts` | **v4, the Create agent with the [Streusel code standard](../../docs/product-docs/features/code-standard/README.md) (#68).** `system.md` reuses v3's sections through `../v3/…` includes, but has its own `code-rules.md` (new files follow the standard; edits keep the user's layout and style) and a new `code-standard.md` (layout, instrument names, the fixed colour table, sliders, an example). Exports `SYSTEM_V4`. A test keeps the colour table equal to `INSTRUMENT_COLORS` in `@streusel/shared` and checks that the example passes `checkStandard` |
| `prompts/v5/*.md`, `src/v5/system.ts` | **v5, v4 with coloured, labelled piano rolls (#84).** Same includes as v4, with its own `code-rules.md` (when the user asks for a piano roll, even in their own file: `.pianoroll({ labels: 1 })`, and each part gets its group's fixed colour and an instrument-name `.label(...)`; no colours or labels otherwise) and `code-standard.md` (mix lines carry `.label(...)`; the table adds a label column). Exports `SYSTEM_V5`. Tests keep the colour and label columns equal to `INSTRUMENT_COLORS`/`INSTRUMENT_LABELS` and check that the example passes `checkStandard({ labels: true })`. Task: [tasks/create-pianoroll-labels](../../tasks/create-pianoroll-labels/task-brief.md) |
| `prompts/v6/*.md`, `src/v6/system.ts` | **v6, v5 with targeted edits (#171).** Its own `reply-rules.md` (`<edit>` blocks for changes to an existing file) and `tools.md`; every other section is v5's or v3's. Exports `SYSTEM_V6` |
| `prompts/v7/*.md`, `src/v7/system.ts` | **v7, v6 with labelled edits and Strudel-syntax explanations (#180).** Exports `SYSTEM_V7` |
| `prompts/v8/*.md`, `src/v8/system.ts` | **v8, v7 with stricter, shorter change explanations (#192).** Exports `SYSTEM_V8` |
| `prompts/v9/*.md`, `src/v9/system.ts` | **v9, v8 with the playlist layout contract (#221).** New tracks use `PLAYLIST` → `LANES` → `CLIPS` → `ENGINE`, named clips are hoisted `function` declarations, and edits preserve existing playlist layouts unless the request requires restructuring. Exports `SYSTEM_V9` |
| `prompts/v10/*.md`, `src/v10/system.ts` | **v10, v9 with the standard clip form (2026-12-04).** Its own `playlist-layout.md`: clips are written inline in each lane's entry (never `clips: someVariable`), clip keys are the standard letters (`CLIP_TYPES` in `@streusel/shared`: `x` base, `v` variation, `e` ease, `f` fade, `b` build, `d` drop, `k` break, `t` fill), lane steps are `-` or one of the lane's letters, and a several-bar `arrange([n, …])` clip repeats its letter for that many bars. Edits keep the file's letters unless asked. Exports `SYSTEM_V10`. A test keeps the prompt's letter table equal to `CLIP_TYPES` |
| `prompts/v11/*.md`, `src/v11/system.ts` | **v11 educational playground.** Teaches from the complete current track, never edits it, and can return bounded interactive `<example>` blocks with theory, listening guidance and practice steps. Exports `SYSTEM_V11` |
| `src/edits.ts` | v6's `<edit>` blocks: `splitEdits`, `applyEdits(code, edits)` (all or none; returns the new code and the minimal changes) and `correctionMessage` |
| `src/tools.ts` | The seven read-only tool definitions, input validation, limits (`MAX_LOOKUPS_PER_TURN`, `TOOL_RESULT_CHARS`, `TOOL_LIST_LIMIT`), failure categories (`ToolError`), `<tool_data>` wrapping, and the result formatters the app's and the eval's executors share |
| `src/agent.ts` | `runAgentTurn`: the tool-use loop. Network-free: the caller injects `stream` and the executors |
| `src/index.ts` | v1: `buildRequest(input)` (one-shot new/edit) and `extractCode(text)`. v2: `buildChatMessages({ turns, message, currentCode })` (the bounded messages a client sends to the local API), `buildProviderRequest(envelope)` (the fixed provider request for a validated `AiMessagesRequest`), `buildChatRequest(input)` (both together, for the eval) and `parseChatReply(text)`. Shared: `MODEL`, `EFFORT`, `MAX_TOKENS`, `PROMPT_VERSION` (v1), `CHAT_PROMPT_VERSION` (v2), `CHAT_CONTEXT_BUDGET` (re-exported from `@streusel/shared`'s `AI_CONTEXT_BUDGET`) |
| `src/eval/` | The eval harness (Node only; it uses the headless evaluator and `@streusel/strudel-docs`). `checks.ts` (checks 1–18), `explain.ts` (checks 21–24, #180), `playlist.ts` (playlist source analysis for checks 25–28, #221), `score.ts`, `report.ts` (the per-version report), `executors.ts` (fixture executors for the agent loop), `catalog.ts` |
| `fixtures/*.json` | Eval fixtures: a prompt (and current code, for edit mode), constraints, and a known-good `reference` output |
| `fixtures/catalog.json`, `fixtures/library/<section>/*.js` | The agent fixtures' data: a fixed subset of the sound catalogue and synthetic saved files. Repository data, never a user's files or songs from the collection |

`src/index.ts` (with `tools.ts` and `agent.ts`) is browser-safe: no evaluator and no network. The browser never calls Anthropic: `apps/web/src/features/ai/generate.ts` (`streamChat`, prompt v2) sends `buildChatMessages` output to the local API, which holds the operator's key (#57). v1 (`buildRequest`) is used only by the eval now, so its fixtures stay comparable.

## Server transport boundary (#57)

The approved direction ([server-managed Create AI](../../docs/product-docs/features/server-managed-create-ai/README.md), [task brief](../../tasks/server-managed-ai-key/task-brief.md)) moves the provider call into the local API:

- A client builds only the conversation: `buildChatMessages(input)` returns `{ messages, trimmed }`. It sends `{ promptVersion: 'v2', messages }` to `POST /ai/messages`. `AiMessagesRequest` in `@streusel/shared` validates that body strictly.
- The API (`apps/api/src/ai/provider.ts`, the only runtime module with the key) calls `buildProviderRequest(envelope)`. Model, effort, token limit, system prompt and betas come from the prompt version here. A client can never choose them.
- The eval uses `buildChatRequest`, which is `buildProviderRequest` applied to `buildChatMessages`. A unit test proves the two produce the same request, so the eval scores what the API sends.
- Adding a prompt version means extending `AI_PROMPT_VERSIONS` and its allowed block types in `@streusel/shared`, and its settings in `buildProviderRequest`.

The web app (`apps/web/src/features/ai/generate.ts`) sends `buildChatMessages` output to the local API; `buildChatRequest` (below) is kept for the eval.

## Create agent (v3, #54; v4, #68; v5, #84; v6, #171; v7, #180; v8, #192; v9, #221; v10)

`AGENT_PROMPT_VERSION` is **v10**: v9 plus the standard clip form (2026-12-04). `buildAgentRequest(input, version?)` defaults to v10 and accepts `'v9'`, which the eval uses to compare the two versions on the same fixtures (`AGENT_PROMPT_VERSIONS = ['v9', 'v10']`). The API still serves v3 to v9.

**Targeted edits (v6).** A reply changes an existing file with `<edit><old>…</old><new>…</new></edit>` blocks, one per place. Each `old` must match exactly one place in the original file (one whole-line match, or else one match at all), and edits may not overlap. `applyEdits` applies all of them or none. `<file>` is still read and wins over edits; it is for an empty file or a full rework. `runAgentTurn` takes a `check(text)`: the app and the eval pass `editCorrection`, so edits that don't apply are sent back once, with the reasons and no code, and the new reply replaces the old one (`restart` event). Refused and cut-off replies aren't corrected.

**Check 20 (v6).** Fixtures with `targeted: true` must change the file with edits. Their `editReference` is the known-good v6 reply; `reference` stays the whole-file reply for earlier versions. From v6, check 6 also accepts edits that apply to `currentCode`. The web app's Create agent sends `AGENT_PROMPT_VERSION`.

**Labelled edits (v7, #180).** An edit block may open with `<edit label="bass filter">`. `splitEdits` reads the label (trimmed, at most `EDIT_LABEL_MAX` = 40 characters, else dropped; never a failure), and `applyEdits` returns each change with the 1-based `edit` it came from and its `label`, for the chat's change chips. Labels live inside the blocks, so they never reach the chat history sent back to the model.

**Checks 21–24 (v7, #180).** Fixtures with `explain: true` score `explainReference` on v7 (`editReference` or `reference` otherwise): 21, every code-like inline quote (4+ characters with code punctuation) is in the file after the change; 22, each targeted change has a quote from its lines (deletions need none); 23, the message is at most 160 words unless the fixture sets `detail`; 24, a whole new file quotes at least two parts of it. A fixture's `explained` terms (functions explained in earlier turns) may appear in at most one sentence (`agent-explain-no-repeat`). The report's Explained column lists failures by check and count (and, from #192, check 21's failing quotes; see below).

**Checks 21–23 from v8 (#192).** v7 is scored exactly as above, so the two versions stay comparable. On v8:
- **21:** a quote that isn't in the new file still passes when it was in the original file and its sentence says it was removed or replaced (`REMOVAL_WORDS`). Whitespace next to `(`, `)`, `,`, `[` and `]` is ignored on both sides when matching (`spacingFree`, Amendment Q9); other spacing still counts, since spaces separate steps in mini-notation.
- **22:** a change is also covered when the message names its part: the edit label, or a `.label("…")` value, `const` name or sound name on its changed lines (`partNames`). A pure deletion must be mentioned as a removal.
- **23:** counts prose words only, with fenced blocks left out and each inline quote counted as one word (`proseWords`). The limit is 120 with edits and 160 for a whole file.
- **No-repeat:** the reply's first sentence may name an `explained` term freely (the summary). Any later sentence that names one may have at most 15 prose words (`MAX_MENTION_WORDS`, Amendment Q6′), so a short mention passes and re-explaining fails.

**Eval diagnostics (Amendment Q8).** When check 21 fails, the report's Explained cell also shows up to 3 failing quotes as the reply wrote them, each cut to 60 characters with `|`, backticks and line breaks escaped (`cellQuote`). This is the one place quoted text appears, and only in the eval report: the eval sees repository fixtures (synthetic, #54 A19) and model replies to them, never user data. `ExplainResult.failures` still holds check names and counts only, and app and API logging rules are unchanged.

A fixture with `explainFrom: 'v8'` (`agent-explain-removal`, `agent-explain-replace`) gets the explanation checks from v8 only, because v7's rules forbid what its reply does. Earlier versions still get its code checks. `explainReference` is the known-good reply on both v7 and v8.

**Playlist layout and checks 25–28 (v9, #221).** For playlist requests, v9 emits exactly one `const playlist` in the standard section order, gives every lane the same number of top-level steps with the section row first, and declares each referenced named clip as a top-level hoisted `function`. The engine derives the track length from the playlist and keeps an all-rest lane silent. Check 25 verifies the single playlist, check 26 verifies section order, check 27 verifies the structure and both normal and injected-empty-lane playback, and check 28 verifies that an arrangement edit changes only the playlist's rows, plus any clips the request needs (new `function` declarations in CLIPS and new entries in a lane's clip map). When check 28 fails, the report's notes name the regions that changed (`header`, `PLAYLIST`, `LANES`, `CLIPS` or `ENGINE`), never the code. The eval-only `playlist.ts` uses Lezer to inspect source text; it is not imported by the browser. Fixtures `agent-playlist-new`, `agent-playlist-edit`, and `agent-playlist-merge` cover creation, a targeted arrangement edit, and merging existing material.

**Check 29 (v10).** On new and merged playlist fixtures (`playlist: 'new' | 'merge'`), every lane's `clips` is an inline object whose keys are standard letters, and every lane step is `-` or one of its lane's letters (`standardClips` in `playlist.ts`). Edit fixtures keep the file's letters, so check 29 doesn't apply to them. The report adds a Standard clips column. The `agent-playlist-new` and `agent-playlist-merge` references now use `x` (base) for the bass lane.

## Educational Create chat (v11)

The web app uses `TEACHING_PROMPT_VERSION` and `buildTeachingAgentRequest`. The latest message always includes the complete current file. Older user/assistant turns are trimmed together to the shared context budget; assistant turns include the current, escaped in-memory state of their examples so follow-up teaching can discuss a user's experiment.

`parseTeachingReply` accepts prose plus at most four complete `<example>` blocks. Every block has a title, 1–16 cycle duration, code, explanation, listening guidance and practice steps. The parser bounds every field, rejects legacy `<file>`/`<edit>` output, and never evaluates code. The browser runs example code only in its opaque-origin player iframe.

**Repeated live runs.** The CI workflow's manual dispatch takes `eval_repeat` (1–10, default 1), for example `gh workflow run ci.yml --ref <branch> -f eval_repeat=3`. Pushes and PRs always run once.

**Code standard checks (eval, v4 and v5).** A chat or agent fixture with `standard: 'new' | 'edit'` (and optionally `controls: true`, `pianoroll: 'asked'`) gets these checks on v4 and v5 replies. Check 15: a new file passes `checkStandard(kind: 'create')` from `@streusel/pattern-gen`. Check 16: the mix lines carry the fixed colours. Check 17: at most `MAX_UNASKED_SLIDERS` (2) sliders, or at least one when the user asked for controls. Check 18: an edit doesn't add a header, piano roll (unless asked) or (unasked) sliders the file didn't have; on v5, an edit that didn't ask for a piano roll also adds no `.color(` or `.label(`. **v5 only (#84):** check 15 passes `labels: true`, so every mix line needs a label and the roll `labels: 1`. Check 19 (`isLabelledRoll`), for `pianoroll: 'asked'`: the file ends with `.pianoroll({ labels: 1 })` and every part of the rolled `stack(...)` (or the whole final statement without one) has a fixed instrument colour and a non-empty label. The report adds Standard, Colours, Sliders and Style kept columns when any row has them, and Labelled roll when check 19 ran. Fixtures: `agent-standard-new`, `agent-standard-controls`, `agent-standard-edit`, `agent-standard-add-pianoroll`.

Task brief: [tasks/create-agent-tools/task-brief.md](../../tasks/create-agent-tools/task-brief.md). Product: [Create Agent](../../docs/product-docs/features/create-agent/README.md).

- **Request.** `buildAgentRequest({ turns, message, currentCode })` returns `{ request, trimmed }`, where `request` is `{ promptVersion: 'v3', messages }`. The messages are exactly v2's: history is text only plus `[changed the file]`, and earlier turns' lookups are never re-sent (A9). The reply format (`<file>` blocks, `parseChatReply`) is unchanged.
- **Provider request.** `buildProviderRequest` gives v3 the seven tool definitions, `tool_choice` from the envelope (`auto` by default, `none` for the final request), and the system prompt as one block with `cache_control: { type: 'ephemeral' }`. Tools come before the system prompt in the cache prefix, so every request in a turn reuses the cached tools and prompt (A4). The client still chooses only the version and `toolChoice`.
- **Loop.** `runAgentTurn({ request, stream, executors, maxLookups, signal, onEvent })` streams a response. When it stops for `tool_use`, it runs each call through its executor one at a time, appends the assistant content **unchanged** (thinking blocks and their signatures included) and the tool results, and streams again. It returns `{ text, stopReason, lookups, requests, usage, toolsCalled }`; `text` joins every request's text with a blank line and is what `parseChatReply` reads. Events: `text`, `lookup-start` (with the validated input, for activity labels only), `lookup-done`, `lookup-failed` (with a category).
- **Limits (A7).** `MAX_LOOKUPS_PER_TURN = 8`. Calls past the limit get a `limit_reached` error result without running, and the next request is sent with `toolChoice: 'none'`, so the turn ends with a reply. A result over `TOOL_RESULT_CHARS` (16,000) is cut at a line boundary and ends with `[truncated: N more characters]`. Lists and searches return at most `TOOL_LIST_LIMIT` (40) items.
- **Results are data (A8).** A result is wrapped as `<tool_data source="<tool>">…</tool_data>`; a `<tool_data` tag inside it is escaped so a file can't close the wrapper. A failure is `is_error: true` with only a category: `unavailable`, `not_found`, `too_large`, `invalid_input` or `limit_reached`. Executors throw `ToolError(kind)`; any other error becomes `unavailable`, and its message is never sent.
- **Abort.** When `signal` fires, the loop throws `AgentAborted` and makes no further request. Executors receive the signal.
- **Tools.** `search_sounds`, `list_saved`/`read_saved` (`section`: `library`, `patterns`, `imports`), `search_docs`/`read_doc`, `search_songs`/`read_song`. All are read-only and inputs are validated against their definitions before an executor runs. The executors live with the caller: the web app's in `apps/web` (#54 PR 4), the eval's in `src/eval/executors.ts`. Both use the formatters in `tools.ts`.
- **Prompt budget (A3).** v3's system prompt plus tool definitions is about 16,700 characters (13,400 prompt, 3,300 tool definitions), roughly 4,200 tokens by the usual four-characters-a-token estimate, under the 8,000-token budget. A unit test keeps the estimate under budget; the exact count from the token-counting endpoint is recorded in the PR once measured with a key.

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

Agent fixtures (v3) add:

9. every tool in `expectTools` was called at least once (live runs only; the dry run scores a reference reply and shows `–`)
10. the file matches `expectCredit` (a song credit comment)
11. the file matches none of `forbid` (default: `samples\(` and `https?://`)
12. every event's sound, and bank for banked drums, is in the fixture catalogue
13. **in key:** with `scale` (for example `"A:minor"`), the pitched notes of `parts` (matched by `s`; every part when unset) are in the scale, with at most `keyTolerance` (default 10%) outside it, and at least `minPitches` different pitches
14. **groove:** `hits` maps a sound (`"sd|cp"` accepts either) to onset positions within a cycle (for example `{ "bd": [0, 0.25, 0.5, 0.75] }`). Each must be hit in each of the first 4 cycles, within 0.045 of a cycle so 16th swing passes. Extra hits are allowed

New/edit fixtures are scored against v1 (`buildRequest`). Chat fixtures are scored against both v2 (`buildChatRequest`) and v3 (the agent loop, with an empty library and the fixture catalogue), so v3 can be compared with v2 on the same fixtures. Agent fixtures are scored against v3 only. Live v3 runs use the real loop: `buildAgentRequest`, `runAgentTurn`, and a stream that calls the provider with `buildProviderRequest`, the request the local API sends. Their executors read the fixture catalogue and `fixtures/library`, search the bundled docs snapshot, and fetch songs live from the pinned commit (never stored).

`--repeat N` (1–10) repeats every live fixture N times, and each version's table starts with a passed-runs count per fixture. The #54 bar is that every `agent-*` fixture passes at least 2 of 3 runs: `pnpm --filter @streusel/prompts eval -- --repeat 3`.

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

An agent fixture (`mode: "agent"`) has the chat fields plus:

```json
{
  "id": "agent-reuse-track",
  "mode": "agent",
  "library": { "library": ["night-drive", "sunday-keys"], "patterns": ["offbeat-hats"] },
  "message": "Put the bassline from my track night-drive under this beat.",
  "currentCode": "setcps(118/60/4)\n…",
  "expectFile": true,
  "expectTools": ["list_saved", "read_saved"],
  "constraints": { "bpm": 118, "instruments": ["sawtooth"], "scale": "D:minor", "parts": ["sawtooth"] },
  "reference": "Added the D minor sawtooth bassline from night-drive…\n<file>\n…\n</file>"
}
```

`library` names files in `fixtures/library/<section>/<name>.js`. `expectCredit` and `forbid` are regular expressions. A song fixture names a song in its message and checks the credit; it never contains the song's code.

Fixtures are repository data only, never user prompts.
