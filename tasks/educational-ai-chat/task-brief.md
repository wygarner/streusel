---
title: "Redefine AI Chat as an educational playground"
type: enhancement
issue: null
status: awaiting plan approval
---

# Task brief: educational AI Chat

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable product spec:** [AI Chat educational playground](../../docs/product-docs/features/create-agent/educational-playground.md) (acceptance criteria 1–19)
- **Issue:** none; the product search found no matching Issue. Do not use a closing keyword unless a maintainer creates and links one before implementation.
- **Planning/specification PR:** [#238](https://github.com/wygarner/streusel/pull/238), into `develop`
- **Related, not this task:** [#54](https://github.com/wygarner/streusel/issues/54) (implemented agent tools), [#180](https://github.com/wygarner/streusel/issues/180) (implemented change explanations), and open [#192](https://github.com/wygarner/streusel/issues/192) (quality of the direct-edit explanations this enhancement supersedes). Do not close #192 from this task without maintainer/product direction.
- **Plan approval:** pending. This brief and PR must receive human approval before implementation starts or the planning PR merges.

## Phase and scope

This is the **planning** handoff. The implementation is one TypeScript PR spanning `packages/shared`, `packages/prompts`, `apps/api`, and `apps/web`, followed by system/product documentation updates. It does not touch the conversion worker, job queue, uploads, database, migrations, deployment, or Python.

The implementation replaces Create Chat's edit-producing behavior with:

- explanations grounded in the complete current file;
- strong, directly relevant citations when available, with useful uncited explanations allowed;
- structured interactive teaching examples that use recognizable material from the track but are never framed as patches or paste-ready code;
- editable, playable, stoppable, loopable examples in memory only; and
- no route from an AI response to an editor mutation.

The product brief's two open questions are not blockers. An additional music-theory corpus is optional and is not part of this implementation. Structured lessons are future scope. Adding either later is a product decision and must return to `/product`.

## Engineering decisions

### E1. Prompt v10 is educational and cannot edit

Add prompt **v10**. It keeps v9's read-only tools, music/Strudel expertise, code-standard knowledge, and playlist-layout understanding, but replaces its edit/file reply rules with teaching rules:

- never emit `<file>` or `<edit>`;
- never claim the current file changed;
- never give an exact replacement block or tell the user to paste the example unchanged;
- explain the theory, audible purpose, relationship to the current track, and steps the user can perform themselves;
- use recognizable track elements and the requested measure/section/part; report uncertainty rather than inventing a location; and
- use strong citations when available, but do not fabricate or require one.

Files: new `packages/prompts/prompts/v10/` Markdown, `packages/prompts/src/v10/system.ts`, generated `packages/prompts/src/generated/prompts.ts`, `packages/prompts/src/index.ts`, prompt hash/version tests, and `packages/prompts/README.md`.

v2–v9 remain byte/hash pinned and available for historical eval comparisons. Set `AGENT_PROMPT_VERSION` to v10 and compare v10 against v9 in the eval.

### E2. Teaching-example reply grammar is structured and bounded

Add a browser-safe parser in `packages/prompts` (new `src/examples.ts` with tests) for zero or more blocks shaped as:

```text
<example>
<title>...</title>
<cycles>...</cycles>
<code>...</code>
<explanation>...</explanation>
<listen>...</listen>
<practice>...</practice>
</example>
```

Text outside the blocks is the ordinary reply. `practice` describes changes the user can make themselves; it is not a patch or replacement. `cycles` is an integer from 1 through 16 and controls one-pass/loop duration. Engineering constants bound the response to at most four examples, titles to 80 characters, each prose field to 4,000 characters, and each code field to 50,000 characters, all within the existing API text limit.

The parser:

- returns only complete examples while streaming and never flashes partial tags as prose;
- treats example fields as untrusted text;
- rejects duplicate/missing fields, over-limit values, and `<file>`/`<edit>` anywhere in a v10 final response;
- strips no content silently from a complete example: an invalid example fails the response with the safe category `invalid_reply`; and
- never evaluates code.

`runAgentTurn` may use its existing one-correction mechanism for a malformed v10 response. If the corrected response is still invalid, the web shows the sanitized failure and no example. No editor state is involved in correction.

### E3. Edited examples round-trip as bounded data

Do not change v2–v9 conversation semantics. Add a v10 request builder/type that serializes each retained assistant turn's current example state with that turn, so a follow-up can discuss what the user edited. Example state is wrapped and escaped as data, never instructions, using the same data-boundary principle as `<tool_data>`.

The overall `AI_CONTEXT_BUDGET` still applies: old turns and their examples are dropped together from oldest to newest. The latest user message and the **complete current file** are never trimmed. If the current file plus required latest input cannot fit the validated request, fail clearly rather than omit part of the file.

Likely files: `packages/prompts/src/index.ts`, `packages/prompts/src/examples.ts`, `packages/prompts/src/prompts.test.ts` or a new examples/request test, `apps/web/src/features/ai/chat/useChat.ts`, and `apps/web/src/features/ai/generate.ts`.

### E4. Shared/API contract change is only prompt-version support

Add `v10` to `AI_PROMPT_VERSIONS` and `ALLOWED_BLOCKS` in `packages/shared/src/ai.ts`, with the same provider block types as v9. Add v10 to `PROVIDER_SETTINGS` in `packages/prompts/src/index.ts`. The browser still sends the existing validated `AiMessagesRequest` to `POST /api/ai/messages`; the provider key, model, effort, maximum tokens, tools, and system prompt remain fixed by the local API.

No endpoint, NDJSON event, provider SDK boundary, route body limit, authentication, configuration variable, or public REST shape changes. `apps/api/src/ai/routes.test.ts` and provider/request tests prove v10 is accepted and earlier/unknown versions retain current behavior.

### E5. One dedicated sandbox player serves all teaching examples

Create one lazily mounted player iframe for Chat examples, shared by every example card in the current conversation. It uses the existing `PlayerFrame`, `usePlayer`, typed `evaluate`/`loop`/`stop` protocol, strict player CSP, and `sandbox="allow-scripts"` opaque origin. No evaluator or Strudel runtime enters the parent app.

Generalize the existing internal audition request in `apps/web/src/features/player/usePlayer.ts` so a non-editor example can play for `cycles` 1–16 with no CodeMirror mapping. Existing lane-card auditions remain one cycle with their current mapping and behavior. The wire protocol already supports arbitrary bounded loop/until cycles, so `apps/web/src/protocol/player.ts` needs tests/comments only if implementation changes its types; no protocol-version bump is expected.

Playback coordination:

- Example Play stops current-track playback and the panel preview/take before evaluating the example.
- Current-track Play, another example's Play, a panel sound preview/take, Clear chat, New/Open, leaving Create, or an example error stops the active example.
- Loop off plays one `cycles` pass; Loop on repeats that same range until stopped.
- Nothing auto-plays, and editing example code never evaluates it until Play.

Likely files: `apps/web/src/features/player/usePlayer.ts` and tests, `apps/web/src/features/player/PlayerFrame.tsx` only if it needs a presentation option, `apps/web/src/pages/CreatePage.tsx`, `apps/web/src/features/editor/PatternPanel.tsx`, `apps/web/src/features/workspace/SidePanel.tsx` only for stop coordination, and `docs/system-docs/engineering/player-sandbox.md`.

### E6. Chat renders editable teaching cards, not code transfer controls

Add `TeachingExampleCard.tsx` (and tests) under `apps/web/src/features/ai/chat/`. Each card has:

- title and active/status state;
- a labelled editable code control (a controlled text area is sufficient; do not add a second editor dependency);
- Play/Stop and Loop controls with keyboard and screen-reader labels;
- explanation, what to listen for, practice steps, and optional citations rendered through the safe text renderer; and
- no Copy, Apply, Insert, diff, file, edit, or editor-navigation action.

Add safe descriptive Markdown links (`[label](https://...)`) to `ChatText.tsx`. Only `http:` and `https:` destinations become anchors; malformed, relative, `javascript:`, `data:`, and HTML links render as text. Continue using React text nodes, no HTML passthrough and no general Markdown dependency.

`useChat.ts` stores example code and edits in React memory, serializes them only into a user-initiated follow-up, and clears them with the conversation. `ChatTab.tsx` presents the educational purpose and removes edit-oriented copy: change chips, Revert, “Changed the file,” direct-edit examples, and editor-read-only language.

### E7. Remove the web path from AI output to the editor

`useChat` no longer receives an `EditorHandle` and never calls `beginAi`, `streamAi`, `commitAi`, `cancelAi`, `replace`, `clearMarks`, or `goToMark`. It calls `getCode()` only to build read-only context.

After all references are removed, delete the AI-only editor plumbing and tests that have no other consumer:

- the AI methods and mark subscription on `EditorHandle` in `apps/web/src/features/editor/CodeEditor.tsx`;
- `onMarksChange` threading through `PatternPanel.tsx` and `CreatePage.tsx`;
- `apps/web/src/features/editor/change-marks.ts` and `change-marks.test.ts`; and
- edit/change-chip/Revert cases in `apps/web/src/features/ai/ai.test.tsx`, `agent.test.tsx`, `apps/web/e2e/ai.spec.ts`, and editor tests.

Do not weaken ordinary editor undo, dirty-state, playback highlighting, sliders, Keys, saved-track insertion, or playlist/lane-card behavior while removing the AI-only path. Legacy prompt edit parsing stays in `packages/prompts` for v6–v9 eval compatibility; it is simply unreachable from the v10 web flow.

### E8. Track grounding and measure references are prompt/eval behavior

The model receives the complete file and must reason from its text. Do not evaluate the file in the parent app and do not add an API that interprets user code. v10 prompt rules require naming the source part/section, distinguishing what the example preserves from what it demonstrates, and stating when a measure/section cannot be mapped reliably.

Add synthetic eval fixtures with explicit playlist/section/bar structure, including the product's “tension before the drop at measure 94” case and a deliberately unmappable measure. Deterministic checks should verify:

- no `<file>` or `<edit>` and no paste/replace instruction;
- every example parses and evaluates headlessly;
- example sounds/banks and tempo are drawn from the fixture track unless contrast was requested;
- expected part/section/location terms appear in the explanation;
- an unmappable-location fixture states uncertainty and does not invent a section; and
- citations are optional, but every emitted citation is a descriptive `http(s)` link.

The live prompt eval remains non-blocking. The #54 quality convention applies: new v10 teaching fixtures should pass at least 2 of 3 live runs, while v9 retains its historical score.

### E9. Product decisions not taken by engineering

- Do not add a new theory corpus in this task. If engineering believes one is required, route the source, license, packaging, and update policy to `/product` and stop that part.
- Do not add structured courses, quizzes, saved progress, Copy/Insert, or other transfer controls. Any request to add one returns to `/product`.
- Do not decide the disposition of #192 in this task. Ask the maintainer/product owner after v10 is approved or merged.

## Ordered subtasks (narrow to wide)

Each numbered subtask should be an independently reviewable commit in one implementation PR.

| # | Layer | Work | Likely files/modules |
|---|---|---|---|
| 1 | Shared contracts | Add v10 prompt enum/allowed blocks; contract tests | `packages/shared/src/ai.ts`, `packages/shared/src/shared.test.ts` |
| 2 | Prompt/reply contract | Add v10 Markdown/system export; teaching-example parser and bounded history serialization; compile/hash tests | `packages/prompts/prompts/v10/*`, `src/v10/system.ts`, `src/examples.ts`, `src/index.ts`, `src/generated/prompts.ts`, `src/*.test.ts`, `README.md` |
| 3 | Eval | Add education/track-grounding/no-edit/citation checks and synthetic fixtures; keep v9 baseline | `packages/prompts/src/eval/{fixtures,checks,score,report}.ts`, new focused eval helper/tests, `packages/prompts/fixtures/agent-teach-*.json` |
| 4 | API/backend | Accept v10 through the unchanged envelope/provider path; prove validation, streaming, cancellation and safe logging | `apps/api/src/ai/routes.test.ts`, `apps/api/src/ai/provider.ts` only if its version coverage requires a change |
| 5 | Worker/other services | No worker, queue, conversion, database, migration, deployment or Python work | none |
| 6 | Web state/rendering | Replace edit application with example state; add cards and safe descriptive links; remove chips/Revert/direct-edit copy | `apps/web/src/features/ai/chat/{useChat,ChatTab,ChatText}.tsx`, tests, new `TeachingExampleCard.tsx`, `apps/web/src/features/ai/generate.ts` |
| 7 | Web playback | Shared example player, variable-cycle audition, audio coordination, accessibility and error states | `apps/web/src/features/player/usePlayer.ts`, `apps/web/src/pages/CreatePage.tsx`, `apps/web/src/features/editor/PatternPanel.tsx`, `apps/web/src/features/workspace/SidePanel.tsx` as needed, unit tests |
| 8 | Web cleanup/E2E | Remove AI-only editor mutation/marks; verify file non-mutation, memory-only state and sandbox playback | `apps/web/src/features/editor/{CodeEditor,change-marks}.ts*`, `apps/web/src/features/ai/*.test.tsx`, `apps/web/e2e/{ai,sandbox}.spec.ts` |
| 9 | Docs | Record implemented v10 behavior, new frame, no storage/config/API change, prompt/eval contract and PR state | `docs/system-docs/engineering/{architecture,player-sandbox}.md`, `docs/system-docs/security/configuration-and-secrets.md`, product spec/status, `packages/prompts/README.md`, this branch table |

## Contracts and behavior that must be preserved

- **AI key:** `ANTHROPIC_API_KEY` remains in the local API process only. It never reaches the browser, iframe, response text, logs, or storage.
- **Transport:** `POST /api/ai/messages` remains a bounded validated NDJSON stream. Model, effort, prompt, tools and limits remain repository-owned. Disconnect/Stop aborts the provider request.
- **Full context:** every latest turn includes the complete current file. Only older conversation turns may be trimmed.
- **No retention:** messages, file context, replies, lookups, examples, example edits and citations stay in open-app memory only and are never placed in browser storage, the URL, track files, the database, telemetry or logs.
- **Read-only tools:** existing sound/saved-file/docs/song tools remain bounded and read-only. Tool inputs/results stay out of logs; results remain data, not instructions.
- **Editor isolation:** AI output cannot mutate editor text, cursor, selection, scroll, undo, dirty state, saved state, marks or playback state. The user edits their file themselves.
- **Sandbox:** all generated/user-edited example code runs only in an opaque-origin iframe with the typed protocol and current CSP. The parent app never imports or evaluates Strudel code.
- **Audio ownership:** no auto-play; one active example; current track/panel preview/example playback stop one another as specified. Keys' existing held-note rules must not regress.
- **Uploaded audio:** this task never reads uploads or audio. Imports exposed to tools contain generated code only. Upload deletion, the one-hour sweeps and queue leases are untouched.
- **Version history:** v2–v9 prompt text, parsers and eval baselines remain available and hash-pinned. v10 is additive at the API contract even though the web switches to it.
- **Localhost boundary:** no new host, open-web fetch, authentication, tunnel, telemetry or external service is added.

## API, schema and queue impact

- **REST/NDJSON:** no endpoint or event-shape change. `AiMessagesRequest.promptVersion` adds `v10`; this is the only shared request-schema change.
- **Teaching grammar:** the `<example>` grammar is a `@streusel/prompts` text/reply contract, not a REST schema and not trusted until parsed and bounded.
- **Player protocol:** no version bump expected. Existing `evaluate`, `loop`, `stop`, `playing`, `stopped` and `error` messages cover examples. If implementation discovers a wire change is necessary, stop and update this approved brief before changing it.
- **Queue/worker:** no impact. Job lifecycle, leases, stages, retry rules, result schema and upload deletion remain exactly as documented.

## Database migration plan

No migration is needed. The feature adds no database column, table, stored record, browser-storage key, saved file format, URL state or persisted example. Rollout and rollback are code-only: older clients/servers continue accepting v2–v9, while the implementation adds v10 support before the web selects it in the same release.

## Logging, failures and alerting

No new backend log payload is needed. Preserve the API's existing safe fields only:

- `{ feature: 'ai', outcome, inputTokens?, outputTokens? }` for finished/provider outcomes;
- `{ feature: 'ai', outcome: 'failed', errCode }` for an unexpected route error, never the bound error; and
- browser warnings with categories only (`tool`, `kind`), never messages, prompts, file/example code, titles, citations, URLs, part names or provider response bodies.

New failure handling:

| Failure | Handled where | User behavior | Safe logging |
|---|---|---|---|
| malformed/incomplete/forbidden v10 reply after one correction | `packages/prompts` parser + `useChat` | `invalid_reply`; file unchanged; no example shown | optional browser warning `{ feature: 'ai', kind: 'invalid_reply' }` only |
| example evaluation error | sandbox → example card | stop that example and render the bounded player error as text | none; never log code or the error message |
| audio blocked | existing `PlayerFrame` flow | show the existing user-gesture guidance | none |
| invalid/unsafe citation destination | `ChatText` tokenizer | render as plain text, not a link | none |
| unmappable measure/section | model reply, enforced by prompt/eval | explain uncertainty; do not invent a location | none |
| provider/tool/network failure | existing API/generate/tool paths | existing sanitized error/activity state | existing category-only fields |

There is no alerting or on-call system: Streusel is localhost-only. Do not add telemetry, counters or an external error tracker.

## Success criteria

- All 19 durable acceptance criteria pass.
- There is no reachable browser code path from a v10 reply to editor mutation.
- A synthetic track-specific “measure 94” fixture yields an explanation and independently playable teaching example using recognizable fixture elements, without a replacement/file/edit block.
- Editing an example affects only that card and is reflected in the next user-initiated turn.
- One-pass and loop playback use only the example iframe, coordinate with existing audio and never auto-play.
- No new persisted state, log content, external host or secret exposure is introduced.
- v10 teaching fixtures pass at least 2 of 3 live eval runs; v9 remains reported separately. Prompt eval remains non-blocking.

## Targeted test plan

### Unit and contract cases

- **Shared/API:** v10 validates with text/thinking/tool blocks like v9; unknown versions and disallowed roles/blocks still fail; route streaming, abort and sanitized errors are unchanged.
- **Example parser:** zero/one/four examples; all fields; 1/16 cycles; missing/duplicate/over-limit fields; fifth example; partial streaming tags; reserved closing tags inside code rejected; `<file>`/`<edit>` rejection; prose order; no partial tag leakage.
- **History:** the complete current file is always present; edited examples serialize as escaped data; old turns/examples trim together; example content cannot close its data wrapper; no file/edit marker is added.
- **Prompt:** v10 hash pin; v9 unchanged; request/eval equality; read-only tools remain available; malformed example gets at most one correction.
- **Eval:** track tempo/sound/bank reuse; measure-94 section terms; unknown-location uncertainty; no paste/replace/file/edit output; uncited good explanation passes; safe descriptive citation passes; fabricated/unsafe citation fails; example parses/evaluates and schedules events.
- **Web state:** send/Stop/Clear/errors never call editor mutation methods; edits remain in example state; follow-up includes edited state; New/Open/Clear drops examples; no storage calls.
- **Rendering:** title and all fields render as text; editable control is labelled; Play/Stop/Loop state is announced; no Copy/Apply/Insert; Markdown link allowlist; HTML/script/`javascript:`/`data:` remain inert text.
- **Player:** cycles bounds; one pass stops at `cycles`; Loop repeats and can be disabled; second example replaces first; current track/preview coordination; eval/audio-blocked errors; existing one-cycle lane auditions unchanged.

### Browser/E2E cases

- A mocked v10 response streams prose, then renders a complete example card without exposing tags.
- The current editor text, selection, scroll, undo and dirty state remain unchanged through send, reply, example edit, Play, Loop, Stop and follow-up.
- The example uses the fixture track's tempo/sounds and plays only after Play; Loop/Stop behave as labelled.
- Current-track Play, panel preview, another example, Clear, New/Open and leaving Create stop the example.
- Example code cannot read parent DOM/storage/API, and the built parent bundle still contains no evaluator.
- Reload clears conversation and examples; storage/URL contains no prompt, file, reply or example content.
- Keyboard-only and screen-reader names cover code editing, Play/Stop, Loop, active state and safe citation links at desktop and phone widths.

### Commands

```sh
pnpm --filter @streusel/shared test
pnpm --filter @streusel/prompts test
pnpm --filter @streusel/api test
pnpm --filter @streusel/web test
pnpm lint
pnpm typecheck
pnpm build
pnpm --filter @streusel/web exec playwright test ai sandbox
pnpm --filter @streusel/prompts... build
pnpm --filter @streusel/prompts eval -- --repeat 3
```

The live eval requires `ANTHROPIC_API_KEY`; CI runs it as non-blocking when the secret is available. No Python files are touched, so no `uv`, Ruff or pytest command is required. If implementation unexpectedly touches Python or conversion contracts, stop and revise the approved plan before proceeding.

## Review focus

1. No v10 response can reach `CodeEditor` mutation APIs, even when the model emits legacy tags.
2. Example code crosses only the typed opaque-origin player boundary and never runs in the parent.
3. Edited examples are bounded, escaped, memory-only data and are sent only on a user-initiated turn.
4. The complete current file is never trimmed while older history may be.
5. Track grounding is measured by synthetic fixtures, not asserted only in prompt prose.
6. Citation links are optional, descriptive, `http(s)` only and safely rendered.
7. Existing lane auditions, track transport, Keys, panel previews, prompt history and API privacy tests do not regress.

## Branches and PRs

Do not create nested branches.

| Branch | PR | Contents | Status |
|---|---|---|---|
| `docs/educational-ai-chat-product-brief` | [#238](https://github.com/wygarner/streusel/pull/238) into `develop` | Durable product spec, product brief and engineering task brief | open; CI green before this task-brief update; awaiting refreshed CI and human plan approval |
| `enhancement/educational-ai-chat` | implementation PR into `develop` (no closing keyword unless an Issue is created) | Ordered subtasks 1–9 | expected after #238 is approved and merged |

