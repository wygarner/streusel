---
title: Web app for audio conversion and safe pattern playback
type: new-feature
issue: 7
status: awaiting-plan-approval
---

# Task brief: Web app for audio conversion and safe pattern playback

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Web app](../../docs/product-docs/features/web-app/README.md)
- Issue: [#7](https://github.com/wygarner/streusel/issues/7). Depends on [#6](https://github.com/wygarner/streusel/issues/6) (`generatePattern`).
- Contracts: [architecture.md § Running untrusted code, § Auth, § Observability](../../docs/system-docs/engineering/architecture.md), [job-queue.md](../../docs/system-docs/engineering/job-queue.md), `packages/shared/src/api.ts`, [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)

## Summary

Turn `apps/web` from a placeholder into the conversion UI. It has an upload flow that polls the existing jobs API, an editor, and a sandboxed player on an opaque origin. It also adds copy/download export and the optional operator-token prompt. No API, worker, or contract changes.

## Subtasks (narrow → wide)

### 1. UI foundation

- Tailwind + shadcn/ui in `apps/web` (stack.md § Component library). Add only the components this task uses (button, card, progress, alert, dialog, input, toast).
- Vite multi-page build: `index.html` (app) and `player.html` (sandbox), in `vite.config.ts` `build.rollupOptions.input`.
- Dev proxy: `server.proxy['/api']` → `http://localhost:3000`, with the `/api` prefix stripped. This mirrors #9's Caddy so the app always calls same-origin `/api/...`. Add `VITE_API_BASE` (default `/api`) to `apps/web/.env.example` and `configuration-and-secrets.md`.

### 2. API client (`apps/web/src/api/client.ts`)

- `createJob(file: File)`, `getJob(id)`, built on `fetch`. Parse every response with the `@streusel/shared` zod schemas (`CreateJobResponse`, `JobStatusResponse`, `ApiErrorResponse`). An unparseable body becomes a client error code (`network` / `bad_response`) and is never shown raw.
- **Filename:** the upload is sent as `form.append('file', file, 'audio')`, so the browser's multipart header carries a fixed name and the user's filename never leaves the page. Once `createJob` is called, `File` objects are not kept in React state. The file input is reset after submit.
- **Operator token:** `localStorage` key `streusel.operatorToken`. When it is set, send it as `x-operator-token`. On a 401 `unauthorized`, raise an `OperatorTokenRequired` signal. The UI shows a dialog once, saves the token, and retries the request once. A second 401 shows "token not accepted" in the dialog and clears the stored value. Read and write `localStorage` only inside try/catch.

### 3. Upload and job flow (`apps/web/src/features/convert/`)

- States: `idle → uploading → queued → separating → transcribing → generating → ready`, plus `failed(code)`.
- Poll `GET /jobs/:id` every 2 s. A network error gets backoff (2, 4, 8 s, max 15 s) and a "reconnecting…" note, and polling continues. Stop on `succeeded` / `failed` / `expired`.
- Copy for every code in `API_ERROR_CODES`, plus `expired`, `network`, `bad_response`, and `pattern_failed`, in one map (`messages.ts`) typed against the shared enums, so a new code fails the typecheck. The copy never includes server text.
- On `succeeded`: call `generatePattern(result)` (#6's `.` entry only). If it throws, show `pattern_failed` ("We converted your audio but couldn't build a pattern from it. Try converting again.") with a "Convert another file" action. The job is not resubmitted automatically (product decision).
- **Parent bundle safety:** add an ESLint `no-restricted-imports` rule for `apps/web/src/**` except `apps/web/src/player/**` that bans `@strudel/transpiler`, `@strudel/core`, `@strudel/webaudio`, `superdough`, and `@streusel/pattern-gen/headless`. The parent app must never be able to evaluate pattern code.

### 4. Editor (`apps/web/src/features/editor/`)

- CodeMirror 6 with Strudel highlighting from `@strudel/codemirror` `1.3.0`. Use only its editor/highlighting extensions, not its REPL or evaluate wiring (the lint rule above backs this up). If the package can't be used without pulling in the evaluator, fall back to plain `@codemirror/lang-javascript` and note it in the PR.
- Export: **Copy** (`navigator.clipboard.writeText`, with a toast) and **Download** (Blob → `streusel-pattern.js`, a fixed name never derived from the upload). No share link.

### 5. Sandboxed player (`apps/web/player.html`, `apps/web/src/player/`)

- Parent embeds `<iframe src="/player.html" sandbox="allow-scripts" allow="autoplay" title="Pattern player">`. **Never** `allow-same-origin`. A unit test asserts the rendered `sandbox` attribute is exactly `allow-scripts`.
- Typed protocol in `apps/web/src/player/protocol.ts` (zod discriminated unions, each with `v: 1`):
  - parent → player: `{ type: 'evaluate', id, code }`, `{ type: 'stop' }`
  - player → parent: `{ type: 'ready' }`, `{ type: 'playing', id }`, `{ type: 'error', id?, message }`
- Parent: accepts a message only when `event.source === iframe.contentWindow` and `event.origin === 'null'`, and only after the schema parses. Sends with `targetOrigin '*'` (the only target that reaches an opaque origin). Because of that, **the parent only ever sends `evaluate` / `stop` payloads built from editor text**, enforced by a single `sendToPlayer(msg: ParentToPlayer)` function.
- Player: accepts only `event.source === window.parent` with a parsed schema. Uses `@strudel/core`, `@strudel/mini`, `@strudel/transpiler` `1.2.6`, `@strudel/webaudio` `1.3.0` to evaluate and play. Loads default samples on the first evaluate. The `message` in `error` is the Strudel error message, truncated to 500 characters.
- **Audio start:** the parent's Play click sends `evaluate`. Test whether the iframe's `AudioContext.resume()` succeeds in Chrome, Firefox, and Safari when it is triggered by a postMessage that follows the click (issue #7 asks to verify this). If any browser refuses, the player shows its own "Start audio" button inside the iframe, which is still a user action. Record the outcome in `player-sandbox.md`.
- **CSP** for `player.html`, as a `<meta http-equiv>` so it applies in dev and prod (#9's Caddy adds the matching header):
  `default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src https://raw.githubusercontent.com https://strudel.cc; media-src https: blob: data:; worker-src blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`.
  `'unsafe-eval'` is required because Strudel evaluates code with `Function`. It is safe only because the document is opaque-origin. Check the sample hosts against Strudel's default sample map during implementation and list the final set in `player-sandbox.md`.
- Parent CSP (meta in `index.html`): `default-src 'self'; script-src 'self'; frame-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'`. #8 will add `https://api.anthropic.com` to `connect-src`.

### 6. Tests

- Component tests (Vitest + `@testing-library/react` + `jsdom`) for idle, uploading, each running stage, success → editor populated, every failure code, network backoff, `pattern_failed`, and the operator-token dialog (first 401, retry, second 401).
- Filename test: upload `My Artist - Secret Track.wav` with a mocked `fetch`. Assert that the name appears in no request body or header, no rendered text after submit, and no `localStorage` key.
- Protocol tests: the parent ignores messages from other sources, other origins, or with a bad schema. `sendToPlayer` only accepts typed messages.
- **Sandbox isolation (Playwright, Chromium):** `apps/web/e2e/sandbox.spec.ts` serves the built app with `vite preview`, seeds `localStorage` in the parent, and evaluates patterns that try `parent.localStorage`, `top.document.cookie`, `window.parent.document.body`, and `localStorage` in the iframe. Each must throw or be blocked, and the parent's value must not reach the player's outgoing messages. This is a deliberate change to stack.md's "Playwright: release verification only": the boundary needs a real browser. Update the stack.md row in this PR.
- CI: add `pnpm --filter @streusel/web exec playwright install --with-deps chromium` and `pnpm --filter @streusel/web test:e2e` to the `typescript` job.
- Commands: `pnpm --filter @streusel/web test`, `pnpm --filter @streusel/web test:e2e`, `pnpm --filter @streusel/web typecheck`, `pnpm lint`.
- **Manual (hosted instance, after #9 deploys):** upload a synthesized fixture → stages show → code appears → Play makes sound. Record the result in the PR or the release notes.

### 7. Docs

- New `docs/system-docs/engineering/player-sandbox.md`: the iframe attributes, message protocol, both CSPs, sample hosts, audio-start finding, and the "parent never evaluates" lint rule.
- Update `configuration-and-secrets.md` (`VITE_API_BASE`, the browser storage keys `streusel.operatorToken`), `stack.md` (Playwright row), and the product doc's status line.

## Files likely to change

`apps/web/**` (most new), `apps/web/package.json`, `pnpm-lock.yaml`, `eslint.config.js`, `.github/workflows/ci.yml`, `docs/system-docs/engineering/{player-sandbox.md,stack.md}`, `docs/system-docs/security/configuration-and-secrets.md`.

## Contracts that must not change

- The jobs API and its shared types. The client only consumes them.
- No audio retention: the client keeps no copy, history, or filename.
- Sandbox: `allow-scripts` only, opaque origin, typed messages, strict CSP. The parent never evaluates pattern code.

## Success criteria

Product doc acceptance criteria 1–7: the component tests cover all states, the filename test passes, export works, the Playwright isolation test passes in CI, the sandbox attribute test passes, and the hosted manual check is recorded once #9 has deployed.

## Database migration

None.

## Logging and alerting

Client only. There is no server logging change. Per stack.md § Error tracker, an error boundary and failed API calls log to the browser console: the client error code, the HTTP status, and the job ID only. Never the filename, file size, operator token, pattern code, or player error text. The player logs nothing to the console. It reports errors to the parent through the `error` message, and the parent shows the message only in the UI.

## Branches and PRs

| Purpose | Branch | PR target | Status |
|---|---|---|---|
| Task brief (this doc) | `docs/7-web-app-task-brief` | `develop` | Open, awaiting approval |
| Implementation | `new-feature/7-web-app` (re-cut from `develop` after #6 merges; the product-brief branch of this name is already merged) | `develop`, `Closes #7` | Not started |
