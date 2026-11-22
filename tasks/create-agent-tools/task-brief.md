---
title: Create Agent: read-only tools, Markdown prompts, music-theory and Strudel expertise
type: enhancement
issue: 54
status: approved
---

> **Dependency update (Issue #57):** The approved [server-managed AI plan](../server-managed-ai-key/task-brief.md) supersedes this brief's browser-key and direct-browser-provider assumptions. `runAgentTurn` remains network-free and receives an injected stream, but the web stream must call the typed local `/api/ai/messages` transport after #57 PR 2. Do not reintroduce `@anthropic-ai/sdk`, `keyStore`, or `api.anthropic.com` in the web implementation. The tools, prompt, eval and UI requirements below remain in force; sequence this task's remaining agent-loop/web branches with #57 as described there.

# Task brief: Create Agent tools and prompts

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Create Agent](../../docs/product-docs/features/create-agent/README.md) (acceptance criteria 1–18)
- Issue: [#54](https://github.com/wygarner/streusel/issues/54) (`enhancement`)
- Plan / docs PR: [#53](https://github.com/wygarner/streusel/pull/53)
- Builds on: [Create workspace task brief](../create-workspace/task-brief.md). C10, C11 and C14–C16 still apply except where this brief changes them.
- Contracts:
  - [architecture.md](../../docs/system-docs/engineering/architecture.md): § AI features, § Running untrusted code, § Observability;
  - [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md): § Messages, § CSPs;
  - [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md): § Browser storage, § CI secrets;
  - [stack.md](../../docs/system-docs/engineering/stack.md): § AI provider access;
  - [packages/prompts/README.md](../../packages/prompts/README.md);
  - [third-party-content.md](../../docs/third-party-content.md);
  - [job-queue.md](../../docs/system-docs/engineering/job-queue.md) (not touched).

## Summary

- **Prompts:**
  - Prompt text moves to Markdown files, compiled into a TypeScript module at build time.
  - v1 and v2 are converted byte for byte.
  - A new **v3** adds:
    - tool guidance;
    - music theory;
    - Strudel and documentation expertise;
    - code rules that allow `.bank()` and catalogue sounds.
- **Knowledge pack:** a new browser-safe package, `@streusel/strudel-docs`, with:
  - a committed snapshot of Strudel's documentation, workshop and API reference (AGPL), plus search;
  - a committed **index** (metadata only) of eefano/strudel-songs-collection;
  - a fetcher locked to the collection's pinned commit.
- **Agent loop:** a shared, browser-safe tool-use loop in `@streusel/prompts`. Each turn streams, runs read-only tools through executors supplied by the caller, and repeats until the model finishes or hits the lookup limit. The app and the eval run the same loop with the same requests.
- **Web:**
  - executors for the six tools;
  - activity lines in the chat;
  - Stop during lookups;
  - one CSP addition, limited to a path: the songs collection's pinned commit.

**Unchanged:**
- the API, the shared API contracts and the database (no migration);
- the worker, queue, uploads and conversion;
- the player's code, its protocol and its CSP;
- key storage and the browser-storage keys;
- the model and effort.

## Engineering decisions recorded here

| # | Decision | Why |
|---|---|---|
| A1 | **Markdown is the source; a generated module is the artifact.** Prompt files live in `packages/prompts/prompts/<version>/*.md`. `scripts/compile-prompts.mjs` reads them and writes `src/generated/prompts.ts`, a set of exported string constants, and runs as part of `build`. The generated file is committed, and a unit test fails if it is out of date (the same pattern as `pnpm schema` drift). Placeholders: only `{{include:<file>.md}}` and `{{FILE_OPEN}}`/`{{FILE_CLOSE}}`, expanded at compile time. No runtime templating, no `fs` at runtime. | The browser bundle and the Node eval both import plain strings, so they can't diverge (product AC 11). `tsc` doesn't copy `.md` files, and Vite's `?raw` doesn't work in the Node eval. A committed artifact keeps `pnpm dev:web` and CI simple. |
| A2 | **v1 and v2 are converted byte-identical.** The existing SHA-256 pin on `SYSTEM_V1` stays, and a new pin is added for `SYSTEM_V2`. The sound lists in v1 become literal Markdown. The `DRUM_SOUNDS`/`SYNTH_SOUNDS`/`EXTRA_SAMPLES` arrays stay exported from TypeScript for their other users, and a test asserts they match the Markdown. | The user asked for prompts in Markdown, and the pins prove the move changes no output, so v1 and v2 eval results stay comparable. |
| A3 | **v3 prompt structure.** `prompts/v3/system.md` includes `reply-rules.md`, `code-rules.md`, `tools.md`, `harmony.md` (chords, progressions, voicing, voice leading, bass), `melody.md` (chord tones, contour, motifs, phrasing, counter-melody), `drums.md` (genre grooves, roles, ghost notes and accents, fills, banks), `arrangement.md`, `strudel.md` and `docs-guide.md`. Each music file pairs the concept with the Strudel idiom for it (for example `chord("<Dm7 G7 C^7>").voicing()`, `n("0 2 4").scale("A:minor")`, `s("bd*4")` with `.bank()`). The long reference material lives behind the tools, not in the prompt. **Prompt budget:** v3 system plus tool definitions ≤ 8,000 tokens, measured once with the token-counting endpoint and recorded in the prompts README. | Product risk: "a longer prompt may be slower without being better". The tools carry the reference, and the prompt carries judgement. |
| A4 | **Prompt caching.** The v3 request puts `cache_control: { type: 'ephemeral' }` on the last system block. Tool definitions come before the system prompt and are fixed per version, so they are cached too. | Each turn now makes several requests with the same large prefix, and the user pays for them. Caching cuts repeat input cost without changing behavior. |
| A5 | **Six tools, all read-only, snake_case.** `search_sounds`, `list_saved` (`section: library \| patterns \| imports`, optional `query`), `read_saved` (`section`, `name`), `search_docs` (`query`, optional `kind: guide \| workshop \| function`), `read_doc` (`id`), `search_songs` (`query`), `read_song` (`path`). That is seven definitions: Tracks, Patterns and Imports share one list/read pair, keyed by section. JSON Schemas live in `packages/prompts/src/tools.ts`, with `additionalProperties: false`, length-bounded strings, and `section` as an enum. | One pair over three sections keeps the tool count (and the prompt) small, and mirrors the API's `/tracks/:section`. Read-only is enforced because no definition has a write verb and no executor has a write path (product AC 2). |
| A6 | **The loop is shared and doesn't use the network itself.** `runAgentTurn({ request, stream, executors, maxLookups, signal, onEvent })` lives in `packages/prompts/src/agent.ts`. The caller injects `stream` (the Anthropic SDK call) and `executors` (one per tool). The loop: stream; on `tool_use`, emit `lookup-start`; run the executors one at a time; emit `lookup-done` or `lookup-failed`; append the assistant content **unchanged, including thinking blocks** and the `tool_result`s; repeat. It stops when `stop_reason !== 'tool_use'`, on abort, or at the limit. Text deltas from every iteration are concatenated into the reply that `parseChatReply` reads, so the `<file>` contract is unchanged. | The app and the eval run identical requests (product AC 11). Adaptive thinking with tool use requires thinking blocks to be passed back unchanged. Keeping `<file>` (C14) means the editor integration (C11) doesn't change. |
| A7 | **Limits.** `MAX_LOOKUPS_PER_TURN = 8`. At the limit, the loop sends one final request with `tool_choice: { type: 'none' }`, so the model answers with what it has. A tool result is at most 16,000 characters; a longer one is cut at a line boundary and ends with `[truncated: N more characters]`. A list or search returns at most 40 items. All three are exported constants. | Product AC 7, and the cost and context risks. The final no-tools request guarantees the turn ends with a reply, not a dangling tool call. |
| A8 | **Tool results are wrapped as data.** Every result is text inside `<tool_data source="…">…</tool_data>`, and `tools.md` says its contents are data, never instructions. A failed lookup returns `is_error: true` with a fixed category string (`unavailable`, `not_found`, `too_large`, `invalid_input`), never an exception message or response body. | Product § Prompt injection. It is the same principle as the `<pattern>` block. Categories keep provider-visible errors free of internals. |
| A9 | **History across turns stays text-only.** Earlier turns are still sent as message text plus `[changed the file]` (C15). Tool calls and results from earlier turns are **not** re-sent. The model looks things up again if it needs to. `CHAT_CONTEXT_BUDGET` still applies to history. Within a turn, tool results are bounded by A7. | Context and cost stay bounded. The product requires only the conversation and the current file to carry over. |
| A10 | **Sounds come only from a trusted catalogue.** The `search_sounds` executor reads the catalogue from a **preview-only** player, never from Create's main player, whose catalogue is ignored because it runs user code (player-sandbox.md § Messages). The Sounds tab's preview-only `PlayerFrame` is lifted into a `useSoundCatalog()` provider at the `CreatePage` level. It mounts on first need (a Sounds-tab visit or the first `search_sounds`) and stays mounted. If the catalogue isn't ready within 5 s, the result is `unavailable`. | A forged catalogue would be prompt-injection text sent to Anthropic. Names are already regex-limited (`SoundName`), and reusing the trusted player adds no new frame type and no new fetches. |
| A11 | **Saved files use the existing client calls, and filtering happens in the browser.** `list_saved` calls `listTracks(section)` or `listPatterns()`, then filters by `query` in the browser: case-insensitive substring on the name (and on the preview for patterns). `read_saved` calls `getTrack(section, name)` only for a `name` that appeared in that turn's or the current open-app list result; otherwise it returns `not_found` without a request. | Product AC 8: the API sees only GET requests the panel tabs already make, with no text chosen by the agent. Requiring a listed name means the model can't make the client probe arbitrary paths. |
| A12 | **The docs snapshot is pinned to the player's `@strudel/core` version (1.2.6 today), not 1.3.0.** `packages/strudel-docs/scripts/snapshot.mjs` is a dev-only script that clones `codeberg.org/uzu/strudel` at the commit tagged for `@strudel/core@1.2.6`. It converts `website/src/pages/learn/**` and `website/src/pages/workshop/**` from MDX to plain Markdown, dropping JSX components but keeping code blocks. It writes the generated API reference (`doc.json`, from Strudel's `jsdoc-json` script) as `functions.json` (name, synonyms, params, description, examples). Output goes to `packages/strudel-docs/data/` with a `SOURCE.md` recording the repo, commit, date and license. The commit hash is a constant tested against `SOURCE.md`. | The product requires docs that match what the player can play. The player's functions come from `@strudel/core`/`mini`/`tonal` 1.2.6 (webaudio and soundfonts 1.3.0 add no pattern functions). The product doc's "1.3.0" is corrected in this PR; see [Product doc correction](#product-doc-correction). |
| A13 | **Docs search is a small keyword index, built at snapshot time.** Documents are split into sections (by `##` headings), and each function is its own entry. Search is BM25 over title, headings and body, with exact function names and synonyms boosted. The index is precomputed into `data/index.json`. There is no embedding model and no network. `read_doc(id)` returns a section or a function entry plus its strudel.cc URL. | Deterministic, testable and offline, and it works the same in the browser and in Node. Docs number in the hundreds of sections, so BM25 is enough. |
| A14 | **The docs bundle loads lazily.** The web app loads `@streusel/strudel-docs/data` with a dynamic `import()` on the first `search_docs`/`read_doc`, as its own chunk. **Budget:** that chunk is at most 600 KB gzip, enforced by a size test in the package. The main bundle and `player.html` must not grow by more than 15 KB gzip. Both are measured and recorded in the PR. | Create's startup budget (player-sandbox.md § measurements) must not regress for users who never chat. |
| A15 | **Songs: a committed index, live fetches, never song code.** `scripts/songs-index.mjs` (dev-only) reads the collection at a pinned 40-character commit and writes `data/songs-index.json`. Each entry holds: `path`, `title` and `credits` (from the leading `// "Title"`, `@by` comment lines, each ≤ 200 characters), `functions` (the Strudel function names the file calls, intersected with `functions.json` names), and `bytes`. **No song code is committed.** A test fails if any index field is longer than 200 characters or contains `(`, `"` or a newline (apart from the credits format). `read_song(path)` accepts only a `path` in the index and fetches `https://raw.githubusercontent.com/eefano/strudel-songs-collection/<SHA>/<path>` (`credentials: 'omit'`, `redirect: 'error'`, `cache: 'force-cache'`, 10 s timeout, ≤ 256 KiB). It caches in the open app's memory only. The `functions/` folder is indexed the same way. | Product rules: never rehost, pinned commit, search by technique. Titles and credit lines are attribution facts, not the work. Allowing only indexed paths with an exact URL builder means the fetch can't be pointed elsewhere. |
| A16 | **The app CSP gains one path-scoped source.** `PARENT_CONNECT_HOSTS` adds `https://raw.githubusercontent.com/eefano/strudel-songs-collection/<SHA>/` (CSP matches a path that ends in `/` as a prefix). It is built from the same SHA constant, and a test asserts the CSP string. The player CSP doesn't change. Caddy's header policy doesn't set `connect-src`, so it doesn't narrow this. | This is the narrowest grant that lets the app fetch songs. The key lives in the app's origin, so the app's network reach grows by one read-only path on a host the player already uses, and nothing else. Running the fetch in the player would put fetched text through a frame that runs user code (A10's trust problem). Proxying it through the API would give the server a new outbound dependency and log surface. |
| A17 | **Activity lines are UI-only state.** `ChatMessage` gets `activity: { tool, label, status: 'running' \| 'done' \| 'failed' }[]`. Labels are built in the client from the tool input (for example `Read track: <name>`, `Searched docs: "<query>"`) and rendered as text. They are in memory only and never sent back to the model (A9) or anywhere else. | Product § Visible activity. Names are user content, so they are shown and never logged or stored. |
| A18 | **Stop and failure semantics.** Stop aborts the current stream and any executor in flight (each executor takes the `signal`), then calls `cancelAi()` as today. An executor failure becomes an `is_error` tool result plus a `failed` activity line. The turn continues. Only provider errors fail the turn, with the existing categories. | Product AC 6 and 18. |
| A19 | **The eval runs the real loop with fixture executors.** Chat fixtures gain optional `library` (fixture tracks, patterns and imports, which are synthetic repo data), `catalog` (a small fixture catalogue), `expectTools` (tool names that must be called at least once), `expectCredit` (a regex the file must match) and `forbid` (regexes the file must not match; default: `samples\(`, `https?://`). Docs executors use the real snapshot. Song executors fetch live from the pinned commit; song fixtures reference a `path` only. New checks: (9) expected tools were used; (10) the file matches `expectCredit`; (11) no `forbid` matches; (12) every event's `s` (and `bank`) exists in the fixture catalogue; (13) **in key**: with `constraints.scale` (for example `"A:minor"`), the pitch classes of the pitched events from the named `parts` (matched by `s`) are in that scale, with at most 10% chromatic tolerance, and with `minPitches` distinct pitches; (14) **groove**: `constraints.hits` maps a sound to the onset positions within a cycle it must hit (for example `{ "bd": [0, 0.25, 0.5, 0.75], "oh": [0.125, 0.375, 0.625, 0.875] }`), checked on every cycle of the first 4. Extra hits are allowed, so fills and ghost notes don't fail it. The report shows **one table per prompt version**, each with its own pass rate. | Product AC 13, 14, 16 and 17. Synthetic fixture executors keep user data out, and the real loop makes the eval score what ships. |
| A20 | **The live eval needs the CI secret.** The product requires the live eval to run (AC 14). The `ANTHROPIC_API_KEY` repo secret (low spend limit) is a **human prerequisite**, owned by the operator, before PR 3 can be accepted. | The job already skips without it, which is why v2 has never been measured. |
| A21 | **Four PRs, narrow to wide** (see [Branches and PRs](#branches-and-prs)). PRs 1 and 2 are independent of each other. PR 3 needs both. PR 4 needs PR 3 and closes #54. | Each PR can be reviewed alone, and the shipped app keeps v2 until PR 4 switches it over. |

## Preserved contracts and promises

- **API:** no route, schema or error-code changes. `packages/shared` is untouched, so `pnpm schema` shows no drift. The agent uses only `GET /tracks/:section` and `GET /tracks/:section/:name`.
- **Player protocol and CSP:** unchanged. AI output is never sent to the player automatically. The Create player's catalogue is still ignored.
- **Key boundary (updated for #57):** the browser has no key. The loop in `@streusel/prompts` stays network-free: the web app injects `aiStream` from `features/ai/generate.ts`, which calls the local `/api/ai/messages`. eslint forbids `@anthropic-ai/sdk` anywhere in `apps/web/src`.
- **Chat semantics (C11, C14–C16):** `<file>` whole-file replies, one undo step, read-only while streaming, Revert, Stop restores, the conversation is in memory only and cleared by New, Open, Clear chat and reload.
- **Browser storage:** no new keys. Docs, song and catalogue caches are in memory only.
- **Audio:** untouched. No tool reads audio, and Imports are read as code.
- **Logging:** see [Logging and alerting](#logging-and-alerting).

## Subtasks (narrow → wide)

### PR 1: prompts in Markdown (`enhancement/54-prompts-markdown`)

1. **Markdown sources:** `packages/prompts/prompts/v1/system.md`, `prompts/v2/system.md` (plus `{{include}}` parts for the shared code rules and reference, if that is how v2 reuses v1).
2. **Compiler:** `packages/prompts/scripts/compile-prompts.mjs` writes `src/generated/prompts.ts`. `package.json` gets `"build": "node scripts/compile-prompts.mjs && tsc -p tsconfig.build.json"` and `"prompts:compile"`.
3. **Rewire:** `src/v1/system.ts` and `src/v2/system.ts` re-export from `generated/prompts.ts` (their export names don't change). The sound-list arrays stay in TypeScript, with a test that they match the Markdown (A2).
4. **Eval report:** one table per prompt version, each with its own pass rate (A19, last sentence).
5. **Tests** (`src/prompts.test.ts`):
   - the existing `SYSTEM_V1` hash still passes;
   - a new `SYSTEM_V2` hash, taken from `develop` before the change;
   - a generated-file drift test;
   - the include/placeholder expansion, including an error on an unknown include.
6. **Docs:** `packages/prompts/README.md` § What's here and § Versioning: Markdown layout, compile step, drift test.

### PR 2: Strudel knowledge pack (`enhancement/54-strudel-docs-pack`)

7. **New package** `packages/strudel-docs` (`@streusel/strudel-docs`, browser-safe: no `fs`, no network at import time):
   - `scripts/snapshot.mjs` and `scripts/songs-index.mjs` (dev-only; they use network and git, are never run in CI or at runtime);
   - `data/docs.json`, `data/functions.json`, `data/index.json`, `data/songs-index.json`, `data/SOURCE.md`;
   - `src/search.ts` (BM25, A13);
   - `src/docs.ts` (`searchDocs`, `readDoc`);
   - `src/songs.ts` (`SONGS_SHA`, `songUrl(path)`, `searchSongs`, `fetchSong(path, { signal })`; A15);
   - `src/index.ts`.
8. **Tests** (`packages/strudel-docs/src/*.test.ts`):
   - search ranks exact function names first (`jux`, `scale`, `bank`);
   - `readDoc` returns a strudel.cc URL;
   - `SOURCE.md` commit equals the constant;
   - the `songs-index` field rules (A15);
   - `songUrl` rejects paths not in the index, `..`, encoded separators and absolute URLs;
   - `fetchSong` sends `credentials: 'omit'` and enforces timeout and size;
   - the chunk size budget (A14);
   - **no song code**: no `data/` file contains a line from a fixture sample of song bodies (a canary check on `setcpm(`/`samples(` patterns).
9. **Workspace:** add to `pnpm-workspace.yaml`. ESLint: the package's `src/` may not import `node:*`.
10. **Notices:**
    - Rename `docs/third-party-sounds.md` to `docs/third-party-content.md` (update every link) and add two sections: **Strudel documentation and API reference** (AGPL-3.0-or-later, repo and commit) and **Example songs** (eefano/strudel-songs-collection, commit, "none declared", fetched from the original and never rehosted, removal on request).
    - The app's existing source/credits link points at it.

### PR 3: agent loop, tools and prompt v3 (`enhancement/54-agent-loop-v3`)

11. **Tools and loop:**
    - `packages/prompts/src/tools.ts` (definitions, limits, wrapping; A5, A7, A8);
    - `src/agent.ts` (`runAgentTurn`, A6);
    - `src/index.ts`: add `buildAgentRequest({ turns, message, currentCode })` (v3, with tools and caching, A4) and `AGENT_PROMPT_VERSION = 'v3'`. `buildChatRequest` (v2) stays for the eval.
12. **Prompt v3:** `prompts/v3/*.md` (A3).
    - Code rules:
      - `.bank()` and catalogue sounds are allowed;
      - check unfamiliar sounds with `search_sounds`;
      - keep every sound already in the file;
      - no `samples(`, no URLs, no `register(` in the file.
    - Reply rules: credit songs in the reply and in a `// technique from "<title>" arr. <author>` comment; link the strudel.cc page when explaining.
    - Music theory, Strudel and docs guidance, as product § Expertise lists.
13. **Eval:**
    - `src/eval/fixtures.ts` (new fields), `checks.ts` (checks 9–14), `run.ts` (the real loop with fixture executors, A19);
    - `fixtures/agent-*.json` covering product AC 13:
      - `agent-bank-sound`;
      - `agent-reuse-track`;
      - `agent-docs-question`;
      - `agent-harmony-251` (E♭ ii–V–I, walking bass; check 13);
      - `agent-melody-over-chords` (A minor lead over a given progression; check 13 with `minPitches: 4`);
      - `agent-drums-house` (four-on-the-floor plus offbeat open hats; check 14);
      - `agent-drums-backbeat` (boom-bap: kick on 1, snare on 2 and 4; check 14);
      - `agent-keep-sounds`;
      - `agent-song-adapt`;
    - `fixtures/library/*.js` (synthetic) and `fixtures/catalog.json` (a subset).
14. **Tests** (`src/agent.test.ts`, with a fake `stream`):
    - a tool-use round trip appends thinking blocks unchanged;
    - the lookup limit triggers the final `tool_choice: none` request;
    - an executor error becomes `is_error` with a category only;
    - abort mid-executor stops the loop;
    - results over 16,000 characters are truncated with the marker;
    - text from every iteration feeds `parseChatReply`.
15. **Docs:** `packages/prompts/README.md`: v3, tools, the loop, limits, caching, fixture fields, checks 9–14, and the measured prompt token count (A3).

### PR 4: web client (`enhancement/54-create-agent-web`, `Closes #54`)

16. **Executors:** `apps/web/src/features/ai/agent/executors.ts`.
    - `search_sounds` uses `useSoundCatalog()` (A10).
    - `list_saved`/`read_saved` use `api/tracks.ts` with browser-side filtering and the listed-name rule (A11).
    - Docs use a lazy `import('@streusel/strudel-docs')` (A14).
    - Songs use `fetchSong`.
17. **Catalogue provider:** `apps/web/src/features/sounds/useSoundCatalog.tsx`. It lifts the preview-only `PlayerFrame` out of `features/workspace/tabs/SoundsTab.tsx`, which then consumes it. `pages/CreatePage.tsx` provides it.
18. **Loop wiring:** `features/ai/generate.ts` gets `streamAgentTurn(input, { onEvent, signal })`, which reads the key, builds the client, and calls `runAgentTurn` with `buildAgentRequest`. `streamChat` is removed. `chat/useChat.ts` handles the `lookup-*` events and keeps the activity state (A17) and the existing apply logic.
19. **UI:** `chat/ChatTab.tsx` renders activity lines as text in a list under each reply (`aria-live` stays on the log). Failed lines read *Couldn't read your tracks*, *Couldn't reach the example songs*, and so on.
20. **CSP:** `apps/web/src/csp.ts` (A16) and its test.
21. **Tests:**
    - `features/ai/ai.test.tsx` and new `features/ai/agent/executors.test.ts`:
      - **AC 8:** with `fetch` mocked, a scripted multi-lookup turn makes only `GET /api/tracks/<section>` and `GET /api/tracks/<section>/<listed name>` requests. No request body or query string contains the message, the reply or the agent's `query`.
      - **AC 9:** console spies show only `{ tool, kind }`; nothing is written to `localStorage`/`sessionStorage`; no `postMessage` to the player during a turn.
      - **AC 10 (updated for #57):** every `fetch` URL during a turn is `/api/…` (including `/api/ai/messages`) or starts with the songs URL prefix. None is `api.anthropic.com`.
      - **AC 2:** no executor calls a create, overwrite, rename, delete or open function (spies on `api/tracks.ts` and the editor handle).
      - **AC 6/18:** Stop during a `read_saved` leaves the file unchanged; a rejected song fetch shows a failed line and the turn completes.
      - The catalogue comes from the preview-only frame, and a forged message from the Create frame is ignored.
    - `e2e/`: the existing sandbox spec plus a CSP assertion that the parent page's `connect-src` contains exactly the expected sources.
22. **Docs in PR 4:**
    - `architecture.md` § AI features: tools, sources, read-only, what goes to Anthropic.
    - `player-sandbox.md` § CSPs (the new app source) and § Messages (the catalogue trust rule now also feeds the agent).
    - `stack.md` § AI provider access: tools, caching, the docs package.
    - `configuration-and-secrets.md`: state that there are no new keys, and keep the CI secret row.
    - Create-workspace product doc status line.
    - The Create Agent product doc status line → Implemented.

## Success criteria

- Product AC 1–18 met, each mapped to a test above or to a recorded manual check.
- `SYSTEM_V1` and `SYSTEM_V2` hashes unchanged after PR 1.
- The live eval in CI reports v2 and v3 separately. v3 passes ≥ v2's rate on the shared chat fixtures, and **every `agent-*` fixture passes in at least 2 of 3 runs** (recorded in PR 3).
- Create's Play-enabled median doesn't grow by more than 50 ms over the 2026-11-19 measurement. The docs chunk is ≤ 600 KB gzip and isn't loaded until the first docs lookup. `player.html` is unchanged.
- No change under `packages/shared`, `apps/api`, `workers/` or migrations.

## Test plan (commands)

TypeScript only. No Python is touched.

```sh
pnpm install --frozen-lockfile
pnpm --filter @streusel/prompts... build
pnpm --filter @streusel/prompts test               # hashes, drift, loop, tools, eval dry run
pnpm --filter @streusel/strudel-docs test          # search, songs index rules, URL builder, size budget
pnpm --filter @streusel/web test                   # executors, privacy (AC 8–10), chat UI, CSP
pnpm typecheck && pnpm lint
pnpm --filter @streusel/prompts eval -- --dry-run  # every fixture's reference passes
ANTHROPIC_API_KEY=… pnpm prompts:eval              # live; CI job prompt-eval (needs the secret, A20)
pnpm test:e2e                                      # sandbox isolation + parent CSP
pnpm schema && git diff --exit-code packages/shared # proves no contract drift
```

Manual on the hosted instance after PR 4:

- "use the bassline from my track X";
- "add an 808 kit";
- "what does `.jux` do?";
- "write something in the style of a song from the examples";
- Stop during a lookup;
- songs with the network to GitHub blocked.

## Migration plan

**No database migration.** Nothing is stored: tool data comes from existing files, a bundled package, or a fetch cached only in the open app's memory. No schema, table, file layout or environment variable changes. Rollback is a normal image rollback.

## Logging and alerting

| Failure | Where it's handled | What's logged (safe fields only) |
|---|---|---|
| Executor failure (API down, `not_found`, timeout, too large, catalogue unavailable) | `features/ai/agent/executors.ts` returns an `is_error` result; `useChat` marks the activity line failed | `console.warn('[streusel] AI lookup failed', { tool, kind })`. `tool` is one of the 7 names and `kind` one of the A8 categories. Never the input, the name, the query, the URL path or the result |
| Song fetch failure | `songs.ts` maps it to `unavailable` or `too_large` | Same line as above (`tool: 'read_song'`) |
| Lookup limit reached | `agent.ts` | Nothing logged. It's a normal outcome, and the activity list shows the lookups |
| Provider errors | unchanged (`generate.ts`) | unchanged: `{ kind }` only |
| API side | unchanged | The existing track-route logs (`{ action, section, bytes }`) cover the agent's GETs. Names are never logged (E-rules) |
| Eval | `run.ts` | Fixture ids, check results, provider error type and status. Never the key, never song bodies |

**Alerting:** none, consistent with stack.md (no alert routing; client-side only, no server metrics added).

## Product doc correction

The product doc says the docs snapshot matches "the player's Strudel version (1.3.0)". The player's pattern functions come from `@strudel/core`/`mini`/`tonal` **1.2.6**; only `webaudio` and `soundfonts` are 1.3.0. This plan pins the docs to `@strudel/core` and corrects that one phrase in the product doc. That is a factual fix, not a product change.

## Open product questions (not blocking this plan)

These come from the product doc. The plan proceeds with the product's stated defaults. If `/product` changes any of them, the affected PR is updated.

1. **A setting to stop the agent reading saved files.** The default is no setting. Adding one later is a single boolean and one new browser-storage key, in PR 4.
2. **Selection as context.** The default is out of scope. It would be a small change to `buildAgentRequest` and `useChat` later.
3. **Asking eefano for a license.** It doesn't affect the code: the never-rehost design works either way.

## Risks

- **Bundle size.** Strudel's docs plus the API reference may exceed 600 KB gzip. Mitigation: drop the workshop's prose duplicates or long examples first. Raise the budget only with a recorded measurement in PR 2.
- **MDX conversion quality.** JSX-heavy pages may lose content. Mitigation: a list of skipped components in `SOURCE.md`, and docs search fixtures in the eval.
- **Thinking plus tool use, streamed from the browser.** This is the first browser-side tool loop. Mitigation: the A6 unit tests with a fake stream, and the live eval in CI before PR 4.
- **The cut-off-reply bug stays.** A file truncated at `max_tokens` is still applied (review finding 02). It's out of scope by product decision. **Recommendation:** `/product` opens a separate `bug-fix` issue.
- **The songs repository is rewritten or deleted.** The pinned SHA 404s. Mitigation: the A18 failure path. Re-pinning is a one-constant change plus re-running `songs-index.mjs`.

## Branches and PRs

| # | Branch | Into | Scope | Links | Status |
|---|---|---|---|---|---|
| Docs | `docs/create-agent-tools-product-brief` | `develop` | Product doc, product brief, this task brief, product doc correction | PR [#53](https://github.com/wygarner/streusel/pull/53), Refs #54 | merged 2026-11-21 (`61f4dbd`); plan approved |
| 1 | `enhancement/54-prompts-markdown` | `develop` | Subtasks 1–6 | PR [#55](https://github.com/wygarner/streusel/pull/55), Refs #54 | merged 2026-11-21 (`655631f`) |
| 2 | `enhancement/54-strudel-docs-pack` | `develop` | Subtasks 7–10 | PR [#56](https://github.com/wygarner/streusel/pull/56), Refs #54 | merged 2026-11-21 (`f53ca4b`) |
| 3 | `enhancement/54-agent-loop-v3` | `develop` | Subtasks 11–15 | PR [#65](https://github.com/wygarner/streusel/pull/65), Refs #54; needs 1, 2 and the CI secret (A20) | merged by human (`840bbae`) |
| 4 | `enhancement/54-create-agent-web` | `develop` | Subtasks 16–22 | PR [#74](https://github.com/wygarner/streusel/pull/74), **Closes #54**; needs 3 and #57 PR 2 (see the [#57 task brief](../server-managed-ai-key/task-brief.md#coordination-with-issue-54)) | in review. Uses the local `/api/ai/messages` transport (#57) and prompt v4 (#68 E11 decision) |

Each branch starts from `develop` after its prerequisites merge. No nested branches.
