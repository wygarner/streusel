---
title: Server-managed Create AI key for localhost Streusel
type: enhancement
issue: 57
status: approved
---

# Task brief: server-managed Create AI key

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Server-managed Create AI](../../docs/product-docs/features/server-managed-create-ai/README.md) (acceptance criteria 1–10)
- Issue: [#57](https://github.com/wygarner/streusel/issues/57) (`enhancement`, open)
- Product documentation PR: [#58](https://github.com/wygarner/streusel/pull/58) (merged to `develop`; did not close #57)
- Engineering planning/specification PR: [#59](https://github.com/wygarner/streusel/pull/59) (targets `develop`; links without closing #57)
- Related implemented behavior: [AI-assisted track creation](../../docs/product-docs/features/ai-assisted-track-creation/README.md), [Create workspace](../../docs/product-docs/features/create-workspace/README.md)
- Related in-flight work: [Create Agent](../../docs/product-docs/features/create-agent/README.md), [Issue #54](https://github.com/wygarner/streusel/issues/54), [task brief](../create-agent-tools/task-brief.md)
- System contracts:
  - [architecture.md](../../docs/system-docs/engineering/architecture.md): deployment, auth, AI, observability, audio retention and sandbox boundaries;
  - [stack.md](../../docs/system-docs/engineering/stack.md): REST/Fastify, branch model, releases and current deployment decisions;
  - [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md): runtime secrets and browser storage;
  - [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md): parent and player CSPs and opaque-origin isolation;
  - [job-queue.md](../../docs/system-docs/engineering/job-queue.md): explicitly unchanged.
- Package contracts: [packages/prompts/README.md](../../packages/prompts/README.md), `packages/shared/src/api.ts`, `apps/api/src/server.ts`, `apps/web/src/features/ai/generate.ts`.

## Outcome

Create AI uses one optional runtime secret, `ANTHROPIC_API_KEY`, held only by the local API process. The browser calls typed same-origin API routes, receives a sanitized stream, and never receives the credential. The existing Create editing behavior remains: memory-only conversation, streaming file edits as one undo step, Stop/Revert, no automatic playback, and execution only in the opaque-origin player.

The final state is an open-source, strictly localhost-only stack with no account, operator-token, ngrok, or hosted-instance path. AI request content is transient in the API process and never persisted or logged.

## Engineering decisions

| # | Decision | Reason |
|---|---|---|
| E1 | **Runtime secret:** use optional `ANTHROPIC_API_KEY` in `ApiConfig`, not `OperatorSettings`. Empty means unconfigured. It is passed only to the API container, never as a build arg, web variable, worker variable, health field, or response field. The existing CI secret of the same name remains separately scoped to prompt eval. | This is the provider SDK's conventional variable and makes the secret server-only. Keeping it out of shared operator settings prevents accidental serialization. |
| E2 | **Availability route:** `GET /ai/status` returns `AiStatusResponse = { configured: boolean }`. It never validates the key with Anthropic and `/health` remains healthy when AI is unconfigured. | The Chat tab needs a configuration-required state without receiving or probing the credential. AI is optional for conversion and saved tracks. |
| E3 | **Typed provider-turn route:** `POST /ai/messages` accepts `AiMessagesRequest`, a provider-neutral envelope with `promptVersion`, bounded alternating messages/content blocks, and optional `toolChoice: 'auto' | 'none'`. The API maps the version to repository-owned model, system prompt, tools, token limit, effort and fallbacks from `@streusel/prompts`; clients cannot choose those cost/behavior fields. Route body limit: 512 KiB. Unknown keys, prompt versions, tools, block types and over-limit strings are rejected with `400 bad_request`. | It supports current v2 chat and #54's multi-request tool loop without exposing a generic Anthropic proxy or letting a browser select arbitrary models/costs. |
| E4 | **Shared stream contract:** success is `application/x-ndjson`, one `AiStreamEvent` per line. Events are: `{ type: 'text_delta', text }`; then exactly one `{ type: 'message', content, stopReason, usage: { inputTokens, outputTokens } }`. A failure after streaming starts is exactly one `{ type: 'error', error: AiFailureCode }`. The final content union includes only the text, thinking/redacted-thinking, tool-use and tool-result blocks needed by `runAgentTurn`; all fields and lengths are zod-validated. No raw SDK event or exception crosses the API boundary. | Text can keep streaming into the editor, while the final typed content preserves Anthropic thinking/tool blocks that #54 must pass back unchanged. NDJSON works with a fetch POST and AbortSignal without introducing WebSockets. |
| E5 | **Failure vocabulary:** add `ai_not_configured`, `ai_auth`, `ai_rate_limited`, `ai_provider_unavailable` and `ai_failed` to the shared API/stream vocabulary. `refusal` and `max_tokens` are normalized `stopReason` values; a browser abort remains local `aborted`. Before response streaming starts, failures use the normal `{ error }` JSON body: 503 when unconfigured, 429 for provider rate limiting, and 502 for provider auth/unavailability/other upstream failure. HTTP 401 remains reserved for the temporary operator gate until PR 3. After streaming starts, use the sanitized error event. | The client retains the existing understandable error categories without provider bodies, headers, request content or credentials leaking through errors, and cannot confuse a bad provider key with the staged rollout's operator authentication. |
| E6 | **Provider boundary:** `apps/api/src/ai/provider.ts` is the only runtime module that imports `@anthropic-ai/sdk`. It creates the client with the server key, `maxRetries: 1`, and accepts an AbortSignal. `apps/api/src/ai/routes.ts` owns validation, streaming/backpressure and error mapping. Tests inject a fake provider; no test or browser calls Anthropic. | One narrow boundary is easier to audit for secret and content leakage. |
| E7 | **Prompt ownership:** refactor `@streusel/prompts` so the web builds bounded conversation/tool messages, while the API and eval harness use the same exported function to turn a validated envelope into Anthropic request parameters. The web no longer imports provider SDK types. | The app and eval must continue to send equivalent prompt/model/tool requests, but only the API should possess network credentials. |
| E8 | **Cancellation:** the web AbortController cancels fetch; the API listens for the request/response socket closing and aborts the Anthropic stream. It must stop writing after disconnect. Stop still calls `cancelAi()` so partial code is rolled back. | Cancellation must stop both editor mutation and provider spend promptly. |
| E9 | **Localhost enforcement:** native API default `HOST` changes to `127.0.0.1`. In Compose, API may bind `0.0.0.0` only inside the private Compose network and has no published port; the sole published web port stays `127.0.0.1:${STREUSEL_PORT}:80`. Postgres stays loopback-only in development. Same-origin JSON plus the existing Caddy proxy is the browser path. | Container-to-container networking requires an internal wildcard bind, while the host boundary remains loopback-only. |
| E10 | **No authentication:** remove `OPERATOR_TOKEN`, the operator-token dialog/store/header/retry flow, ngrok warning headers and hosted OAuth/tunnel artifacts only in the final localhost PR. Until then, the new AI routes remain covered by the existing global operator gate, so intermediate merges do not expose a spending route. | This honors the product decision without weakening the currently hosted system during a multi-PR rollout. |
| E11 | **Parent CSP:** remove `https://api.anthropic.com` from the parent `connect-src`; the web may call only `'self'` plus the separately approved pinned songs path from #54. Player CSP and protocol do not change. | A browser-direct provider regression becomes a CSP violation. |
| E12 | **Staged rollout:** PR 1 adds unused contracts/API; PR 2 switches the web to it; PR 3 removes hosted/auth paths and completes localhost-only documentation. Each PR starts from `develop` after its prerequisite merges. | Every merge is independently reviewable and deployable, with no nested branches and no interval where an unauthenticated provider route is publicly exposed. |

## API and schema contract

New schemas live in `packages/shared/src/ai.ts` and are re-exported from `packages/shared/src/index.ts`:

- `AiStatusResponse`;
- `AiPromptVersion` (`v2`, plus `v3` when #54's prompt/agent PR lands);
- `AiMessagesRequest` and its message/content block unions;
- `AiStopReason` (`end_turn`, `tool_use`, `max_tokens`, `refusal`);
- `AiUsage`;
- `AiStreamEvent`;
- `AiFailureCode`.

The request schema must enforce the 512 KiB route limit plus structural limits: message count, content-block count, text length, tool-name enum, tool-result length and IDs. Reuse #54's `CHAT_CONTEXT_BUDGET`, maximum eight lookups and 16,000-character tool-result rules rather than defining competing limits. `additionalProperties: false` applies throughout.

The API never accepts an API key, model name, arbitrary URL, system prompt, token limit, provider beta, raw tool definition or provider header from the browser. It never returns provider IDs, response headers, raw errors or the configured key. The final `message.content` is transient user/provider content and must not be bound to a logger or error object.

## Ordered subtasks (narrow → wide)

### PR 1 — shared contracts and API/backend

1. **Shared contracts**
   - Add `packages/shared/src/ai.ts`, exports and schema tests in `packages/shared/src/shared.test.ts`.
   - Extend `ApiErrorCode` only with the safe AI failure codes in E5.
   - Add malicious/oversize fixtures proving unknown properties, arbitrary tool names, provider settings and credentials are rejected.
2. **Prompt boundary**
   - Refactor `packages/prompts/src/index.ts` and, once present, `src/agent.ts`/`src/tools.ts` so a validated envelope is converted to the fixed v2/v3 provider request in one place.
   - Keep `buildChatRequest` compatibility until PR 2 switches the web; eval tests prove the old and new builders create equivalent v2 requests.
   - Update `packages/prompts/README.md` with the server transport boundary.
3. **API configuration and provider**
   - `apps/api/src/config.ts`: add `anthropicApiKey?: string`; native default host becomes loopback in PR 3, not yet in PR 1.
   - `apps/api/src/ai/provider.ts`: Anthropic SDK client, fixed request builder, abort, normalized errors; injectable interface for tests.
   - `apps/api/src/ai/routes.ts`: `/ai/status`, `/ai/messages`, validation, NDJSON writer, disconnect handling and safe logs.
   - `apps/api/src/server.ts`: register AI routes; extend `ServerDeps` with the provider dependency/factory without ever placing the key in request decorations.
   - `apps/api/src/index.ts`: construct the provider only when the key exists.
   - `apps/api/package.json`, `pnpm-lock.yaml`, `apps/api/Dockerfile`: move the runtime Anthropic SDK and prompt package dependencies into the API image.
4. **API tests**
   - New `apps/api/src/ai/routes.test.ts` covers configured/unconfigured status, streamed deltas/final message, refusal/max-token outcomes, each provider failure, oversize/invalid bodies, disconnect abort, backpressure completion and content type.
   - Sentinel tests search captured logs, response headers/bodies and health/status responses for a fake key, prompt, code, track name, tool input/result, completion and provider error body; none may occur except AI content in the intended stream response.
   - Existing `/health`, jobs, tracks, operator gate, schema drift and built-server checks continue to pass.

### PR 2 — web client

5. **Typed AI API client**
   - Add `apps/web/src/api/ai.ts`: status fetch, POST, incremental NDJSON parsing, schema validation, AbortSignal forwarding and safe failure mapping.
   - Until PR 3 removes authentication, both AI calls reuse the existing operator-token/ngrok request headers and distinguish a gate's `401 unauthorized` from provider `ai_auth`. Do not strand the currently hosted client between PR 2 and PR 3.
   - Refactor `apps/web/src/features/ai/generate.ts` to inject this stream into current v2 chat and #54's `runAgentTurn`; it no longer imports `@anthropic-ai/sdk` or reads a key.
   - Remove `apps/web/src/features/ai/keyStore.ts`, the SDK dependency from `apps/web/package.json`, and the `anthropicKey` storage constant.
6. **Chat UI and behavior**
   - `apps/web/src/features/ai/chat/ChatTab.tsx`: remove key form/Clear key; load `/ai/status`; show configuration-required, loading, ready and retryable-unavailable states without rendering a key.
   - `apps/web/src/features/ai/chat/useChat.ts`: update comments and transport only; preserve memory-only history, trim indicator, Stop, Revert, one undo step, failed-turn semantics and no auto-play.
   - Provider authentication copy tells the operator to check local server configuration; it never suggests entering a key in the browser.
7. **CSP and web tests**
   - `apps/web/src/csp.ts`: remove the Anthropic host while preserving #54's exact pinned songs path if it has landed.
   - Rewrite `apps/web/src/features/ai/ai.test.tsx`, `apps/web/src/test/fake-api.ts` and `apps/web/e2e/ai.spec.ts` around `/api/ai/status` and `/api/ai/messages`.
   - Assert no request targets `api.anthropic.com`; no browser storage key contains `anthropic`, `key`, prompt or completion data; no `postMessage` occurs until Play; Stop aborts the local request and restores the file.
   - Production-CSP E2E must fail on any attempted browser-direct Anthropic call and still pass the player isolation suite.

### PR 3 — localhost-only runtime, removal of auth/hosted paths, and docs

8. **Remove application authentication**
   - Delete the token matcher/hook and tests from `apps/api/src/server.ts`, `server.test.ts` and track tests.
   - Remove `OPERATOR_TOKEN` from `packages/shared/src/settings.ts` and its tests.
   - Delete `apps/web/src/features/auth/OperatorTokenDialog.tsx` and `apps/web/src/api/operator-token.ts`; simplify `apps/web/src/api/client.ts`; remove `operatorToken` from `apps/web/src/lib/storage.ts` and update conversion/sandbox tests.
9. **Enforce local runtime and pass the secret**
   - `apps/api/src/config.ts` and `apps/api/.env.example`: native `HOST=127.0.0.1`; document `ANTHROPIC_API_KEY` as optional and secret.
   - `.env.example`: placeholder-only `ANTHROPIC_API_KEY=` plus local settings; never a sample key.
   - `docker-compose.yml`: pass the key only to `api`, set API's internal `HOST=0.0.0.0`, keep only the web loopback port published, remove token/trust-proxy/hosted comments.
   - `deploy/Caddyfile`, `deploy/smoke.sh`, `apps/web/vite.config.ts`, `.gitignore`, `.dockerignore`: remove ngrok/auth assumptions; smoke remains content-safe and gains a boolean `/api/ai/status` check.
10. **Remove hosted-only artifacts**
    - Delete `deploy/hosted/**` and the root `hosted:*` scripts. Do not delete `deploy/release-tag.sh`, `deploy/smoke.sh`, Compose, GHCR image publishing, health checks or migration-before-start behavior.
    - Keep rollback compatibility for operators: release N's migrations remain forward-compatible with the previous image, even though the project no longer operates a central hosted instance.
11. **Reconcile durable and system documentation**
    - Replace the temporary supersession notices with final decisions in `architecture.md`, `stack.md` and `configuration-and-secrets.md`.
    - Update `player-sandbox.md`, `developer-setup.md`, `release-strategy.md`, `README.md`, `packages/prompts/README.md`, the three superseded AI/Create product docs and the #54 task brief.
    - Release docs describe publishing verified images from `production` and local operator upgrades. They must not invent a hosted deployment, tunnel, authentication layer, central backup job or central release sign-off.
    - Historical task briefs remain historical records; add a supersession note only where an active plan (notably #54) would otherwise direct new incompatible work.

### Worker and queue

No worker, conversion pipeline, upload storage, job schema, lease, claim, heartbeat, retry or deletion code changes. Do not add AI work to the Postgres queue. AI streaming remains request-scoped and cancellation-aware.

## Preserved contracts and privacy promises

- Uploaded audio is still deleted in the worker `finally` block and by both sweeps; no AI route accepts audio or an upload/job ID.
- Jobs and track database/file schemas are unchanged. No filename column, prompt column, chat table or provider-usage table is added.
- Track/pattern/import names and code may be sent in an active agent turn but are never logged or persisted by the AI route.
- Conversation, prompt, completion, thinking, tool calls/results and current editor code are memory-only for the active request.
- The provider key exists only in server process environment/memory and the outbound Anthropic authorization header.
- AI output remains untrusted text, enters the editor without playing, and executes only in the opaque-origin iframe after Play.
- The player message protocol, player CSP and sample-host access remain unchanged.
- Prompt versions, fixed model/effort/token settings, context trimming, eval behavior and #54 tool limits remain repository-controlled.
- There is no telemetry sent to Streusel and no new third-party service besides Anthropic.

## Success criteria

- Product acceptance criteria 1–10 are satisfied and mapped to tests above.
- A fresh clone contains no credential; with no key, Chat shows configuration guidance and conversion/saved tracks remain healthy.
- With a fake injected provider, a full streamed chat edits the file as one undo step, never plays and supports Stop/Revert.
- Browser network recording shows only same-origin AI calls (plus #54's separately approved pinned content source); no direct Anthropic request occurs.
- Sentinel scans prove credentials and AI/user content appear in neither server/client logs nor non-stream responses, errors, health, status, metrics labels or browser storage.
- Native development and Compose expose application/database ports only on loopback; the API container has no host-published port.
- There are no `OPERATOR_TOKEN`, ngrok, hosted script or browser-key code paths in active code/config/docs after PR 3.
- Full TypeScript, API integration, Playwright sandbox and Compose smoke checks pass. CI must be green before any implementation PR merges; while the project works without CI (decided 2026-11-20), each implementation PR must instead record the passing local output of its test-plan commands below, and review treats missing local evidence as blocking.

## Test plan and commands

### PR 1 — contracts/API

```sh
pnpm install --frozen-lockfile
pnpm --filter @streusel/shared build
pnpm --filter @streusel/shared test
pnpm --filter @streusel/prompts... build
pnpm --filter @streusel/prompts test
pnpm --filter @streusel/api... build
pnpm --filter @streusel/api test
pnpm --filter @streusel/api test:int
pnpm schema
git diff --exit-code packages/shared/schema
pnpm typecheck
pnpm lint
```

The conversion-result schema should not change; the drift command proves it. AI JSON/stream schemas are TypeScript zod contracts and are tested directly rather than added to the worker's conversion-result schema.

### PR 2 — web

```sh
pnpm --filter @streusel/web... build
pnpm --filter @streusel/web test
pnpm --filter @streusel/web test:e2e
pnpm typecheck
pnpm lint
```

Use fake API/provider streams only. Never place a real key in a command, fixture, snapshot, Playwright trace or CI log.

### PR 3 — localhost/deployment/docs

```sh
pnpm build
pnpm test
pnpm typecheck
pnpm lint
docker compose config
pnpm stack:up
pnpm smoke
pnpm stack:down
pnpm test:e2e
```

Inspect `docker compose config` and `docker compose ps` to confirm only the web port is host-published and it binds `127.0.0.1`. Inspect the built web assets for `api.anthropic.com`, `streusel.anthropicKey`, `x-operator-token` and the sentinel key; none may appear, with one exception decided in the PR 2 review: the retired storage names `streusel.anthropicKey` and `streusel.operatorToken` may appear only in `RETIRED_KEYS` (`lib/storage.ts`), which deletes them at startup so an old secret doesn't linger in the browser.

**Python:** no Python or worker contract is touched, so no `uv` command is required for focused development. CI's full/release runs must still pass the existing worker tests because Compose and release documentation change.

## Database migration plan

No database migration is needed. The feature adds no table, column, queue record, file-store record or persisted chat/provider state. Rollout is forward-compatible:

1. PR 1 adds unused API routes and optional config; the old web keeps working.
2. PR 2 switches the web; the existing operator gate still protects any hosted deployment.
3. PR 3 removes hosted/auth behavior only after every active client uses the local proxy.

Rollback from PR 2 to the preceding web image remains safe because PR 1 leaves the browser-direct code's prerequisites untouched until PR 2. After PR 3, rollback must use the previous complete release/Compose configuration, not mix old hosted web/config with the localhost-only release. Database state is identical throughout.

## Logging and alerting

| Failure/outcome | Where handled | Response/UI | Safe log fields |
|---|---|---|---|
| Key not configured | `ai/routes.ts` before provider construction | `503 ai_not_configured`; Chat configuration guidance | No per-request warning. One startup info line may use `{ feature: 'ai', configured: false }` |
| Invalid or oversized request | Fastify route validation/body limit | `400 bad_request` or `413 bad_request`; file unchanged | Existing completion log: method, normalized route, status, response time, request ID |
| Provider rejects key | `ai/provider.ts` → route mapper | `ai_auth`; operator checks server configuration | `{ feature: 'ai', outcome: 'auth' }` |
| Provider rate limit | Provider mapper | `ai_rate_limited` | `{ feature: 'ai', outcome: 'rate_limited' }` |
| Provider network/5xx | Provider mapper | `ai_provider_unavailable` | `{ feature: 'ai', outcome: 'provider_unavailable' }` |
| Other provider/stream failure | Provider/route boundary | `ai_failed`; file unchanged | `{ feature: 'ai', outcome: 'failed' }` |
| Refusal/max tokens | Final normalized message | Existing refusal/truncated UI | `{ feature: 'ai', outcome: 'refusal' | 'max_tokens', inputTokens?, outputTokens? }` |
| Success | Route after final message | Stream completes | `{ feature: 'ai', outcome: 'success', inputTokens?, outputTokens? }` |
| Browser disconnect/Stop | Route socket-close handler | No further response; web restores file | `{ feature: 'ai', outcome: 'aborted' }` at debug/info only |
| Client stream/schema failure | `apps/web/src/api/ai.ts` | `api`/bad-response message; file unchanged | Browser console category only: `{ kind }` |

Every server line inherits request ID, service, environment and release. `inputTokens`/`outputTokens` are aggregate integers only and optional. Never bind or interpolate the key, authorization headers, request/response bodies, messages, code, thinking blocks, tool IDs/inputs/results, names, provider IDs, raw errors, URLs with content, or provider response headers. Add redaction for `x-api-key` and `anthropic-api-key` as defense in depth even though inbound clients never send them.

Alerting remains **none**, consistent with the localhost-only single-operator product. `/health` does not fail merely because AI is unconfigured; Chat exposes availability. Operators diagnose failures from the safe local log categories. Do not add Grafana shipping, uptime checks or telemetry as part of this task.

## Branches and PRs

| # | Branch | Into | Scope | Issue linkage | Status |
|---|---|---|---|---|---|
| Product docs | `enhancement/57-server-managed-ai-key` | `develop` | Product docs and product brief | PR [#58](https://github.com/wygarner/streusel/pull/58), `Refs #57` | merged by human 2026-11-20 (`4cd3d82`) |
| Plan | `docs/57-server-managed-ai-task-brief` | `develop` | This task brief and #54 active-plan supersession note | PR [#59](https://github.com/wygarner/streusel/pull/59), `Refs #57` | merged by human 2026-11-21 (`54513de`); plan approved 2026-11-20. Its body's phrase "does not close #57" auto-closed #57; reopened 2026-11-21 |
| 1 | `enhancement/57-ai-proxy-api` | `develop` | Shared AI contracts, prompt boundary, API config/provider/routes/tests | PR [#60](https://github.com/wygarner/streusel/pull/60), `Refs #57` | merged by human 2026-11-21 (`b9b6f88`) |
| 2 | `enhancement/57-ai-proxy-web` | `develop` | Web API client, Chat UI migration, key-store/SDK removal, CSP and tests | PR [#62](https://github.com/wygarner/streusel/pull/62), `Refs #57` | merged by human 2026-11-21 (`496f42d`) |
| 3 | `enhancement/57-localhost-only` | `develop` | Remove auth/hosted paths, enforce local config, reconcile deploy/release/system/product docs | `Closes #57`; PR 2 merged | in review |

No branch is based on another task branch. Each implementation branch starts from updated `develop` after its prerequisite merges. The implementation agent owns product-code changes and implementation PRs; engineering reviews them against this brief. Do not merge the planning PR or any implementation PR without explicit human approval, and never merge red CI.

## Coordination with Issue #54

Issue #54's prompt Markdown and knowledge-pack PRs are already merged. Its agent-loop and web PRs are not yet open. This plan supersedes only these active #54 assumptions:

- `runAgentTurn` remains network-free and accepts an injected `stream`, but the web-supplied stream calls `/api/ai/messages`, not Anthropic directly.
- The API and shared contracts are now touched; the worker/database remain untouched.
- The browser key store and direct-provider CSP allowance are removed.
- Provider failures are normalized by the local API before the existing client categories.
- #54's final web PR must start after #57 PR 2, or be revised to consume its merged local transport. It must not reintroduce `@anthropic-ai/sdk` into the web package.

The seven read-only tools, lookup visibility, tool limits, prompt/data-injection protections, memory-only activity, eval fixtures and no-auto-play behavior from #54 remain unchanged.

## Risks and review focus

- **Secret/content leakage:** review every error/log binding and test with distinctive sentinels, including provider error bodies.
- **Streaming correctness:** NDJSON parsing must handle split UTF-8/code points, split lines, backpressure, an error after deltas, malformed/truncated final lines and abort races.
- **Tool-loop compatibility:** final thinking/tool blocks must round-trip unchanged while still being structurally validated and kept out of logs/storage.
- **Localhost escape:** review Compose ports, native bind defaults, Caddy and documentation together; deleting auth is safe only when no network-accessible path remains.
- **Staged dependency with #54:** rebase/sequence its remaining branches so neither direct-provider code nor conflicting API types return.
- **Release/runbook drift:** hosted scripts and instructions must disappear together, while production-branch tagging, full green CI, multi-arch images, compatible migrations, health/SHA checks in release verification and prior-version rollback remain documented.
