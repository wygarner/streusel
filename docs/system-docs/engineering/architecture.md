# Architecture Principles

> **Status:** Not yet implemented. These are the day-one decisions from the bootstrap guide (§2). Nothing below is built yet.
> **Source of truth:** this file, until code exists. Stack choices live in [stack.md](stack.md).

> **Approved charter change, not yet implemented:** [Issue #57](https://github.com/wygarner/streusel/issues/57) changes Streusel to a strictly localhost-only, open-source application with one operator-managed server-side Anthropic key, no accounts or authentication, and transient AI traffic through the local API. This supersedes the hosted/ngrok and browser-held-key direction below. Engineering must reconcile this document, [stack.md](stack.md), configuration/privacy docs, and deployment artifacts as part of #57; until then, the remaining sections describe the current implementation.

## What Streusel is

Streusel turns audio into [Strudel](https://strudel.cc) patterns and helps people write new ones with AI. It has two features:

1. **Audio to Strudel.** A user uploads an audio file they have the rights to. A worker splits it into stems, transcribes each stem to notes, and returns Strudel code. The audio is deleted as soon as the job finishes.
2. **AI-assisted track creation.** The user describes what they want and the model writes Strudel code. Calls go from the user's browser to the model provider with the user's own API key.

## Deployments

The same code ships in two shapes:

| Shape | Who runs it | Users | Repo |
|---|---|---|---|
| **Hosted private instance** | Wyatt | **Wyatt only.** Enforced at the tunnel by ngrok OAuth restricted to Wyatt's Google account | `wygarner/streusel` (private, this repo) |
| **Self-hosted** | Anyone | Whoever the operator lets in | A public repo copied from this one later, with Wyatt's hosting config removed and a self-hosting setup guide added (see [stack.md](stack.md) § Public repo) |

Running the hosted instance is what proves the self-hosted package works. Nothing in the code may depend on the hosted instance existing.

## Principles

| Concern | Decision | Why |
|---|---|---|
| **API contract** | REST + JSON. A small API: create a conversion job, poll its status, fetch its result, and report health. The request and response types live in the shared contracts package, and the API validates input against them. | Few endpoints, mostly job polling. GraphQL would add weight without benefit. |
| **Auth** | **No accounts.** Two layers. (1) The hosted instance: ngrok's OAuth action, with a deny rule for any email other than Wyatt's, so unauthenticated traffic never reaches the Mac. (2) An app-level **operator gate** in the code for every deployment: an optional `OPERATOR_TOKEN` checked by the API. Self-hosters without an edge gate rely on it. In-app accounts are *not yet designed*. Add them only if the public version needs per-user limits or saved patterns. | One user. The tunnel exposes a personal machine to the internet, so it is gated at the edge. Accounts would bring back §2 and §7 work (isolation, audit, offboarding) for no benefit. |
| **Tenant isolation** | **Not applicable.** There are no tenants and every user admitted by the operator gate has the same trust level. The server keeps job records plus the operator's saved track files. Revisit this if accounts are added. | The bootstrap guide requires the reason to be written down. This is it. |
| **Authorization** | Anyone past the operator gate can do everything. | Single trust level. |
| **Realtime** | **None.** The client polls job status. No broker. | Conversion takes minutes and polling every few seconds is enough. Collaboration is out of scope. |
| **Background work** | Conversion always runs on a **job queue + worker**, never in a request. The worker runs on a GPU if present and falls back to the CPU. | Stem separation takes too long for an HTTP request. |
| **No audio retention** | Uploads go to temporary storage that only the API (write) and worker (read, delete) can reach. The worker deletes the file in a `finally` block on success and on failure. Two independent sweeps (API and worker) delete anything older than 1 hour. Uploads are written as `.part` and renamed when complete, so the worker never reads a partial file. Saved tracks contain generated Strudel code, never audio. | A core promise. Streusel never stores or serves copyrighted audio. |
| **Saved tracks** | The API stores plain `.js` files under `TRACKS_DIR/library`, `TRACKS_DIR/imports` and `TRACKS_DIR/patterns`. Library files come from explicit saves; successful conversions are auto-saved to read-only Imports. Patterns are user-saved snippets from the Create workspace (#46): write-once (create, rename, delete; never overwritten), listed with a short text preview, and never mixed with tracks. The API alone mounts the folder. Track and pattern names, code, previews and paths are never logged. | Files remain readable and editable on the operator's machine while the API enforces validation, no-clobber writes and the immutability of imports and patterns. |
| **Observability** | Structured JSON logs to stdout from the API and worker, with a `/health` endpoint on each. Shipping to a backend is optional and set by env vars. **Never log audio, filenames, or user-entered prompts.** Log only job ID, byte size, duration, format, stage and status. No telemetry is sent to the project by default. | Filenames usually contain artist and track names. Self-hosters own their data. |
| **Containment (config switches)** | Operator settings, all env vars: `CONVERSION_ENABLED`, `MAX_UPLOAD_MB`, `MAX_AUDIO_SECONDS`, `ACCEPTED_FORMATS`, `RATE_LIMIT_PER_IP`, `WORKER_DEVICE` (`auto`/`cuda`/`cpu`). The AI feature has no server switch because it never touches the server. | Lets an operator cut cost or stop abuse without a deploy. |
| **AI features** | **One operator-managed key on the local API (#57).** The key is the API's `ANTHROPIC_API_KEY`; the browser never holds it and never calls the provider. The web sends a bounded envelope to `POST /api/ai/messages` (`apps/web/src/api/ai.ts`), and the API adds the repository's fixed model, prompt and limits, calls Anthropic and streams NDJSON back. Prompts live in the repo (`packages/prompts`). The AI is a chat in Create's side panel (#46): each turn sends the conversation so far and the editor's current file through the local API to the provider; the conversation is kept only in the open app's memory and the API keeps nothing after the request. A changed file streams into the editor as one undo step without playing. An eval harness runs in CI as a non-blocking check. It verifies that output parses and evaluates headlessly, produces events over N cycles, and meets the prompt's constraints (tempo, length, instruments). | The key stays with the operator's local server and never reaches browser code or logs; clients can't choose the model, prompt or limits, so the operator controls cost. Strudel code can be checked without audio, so evals are cheap. |
| **Running untrusted code** | Every pattern runs in a **sandboxed iframe on an opaque origin** (`sandbox="allow-scripts"`, no `allow-same-origin`), with a strict CSP. Patterns include AI output, converted output and pasted code. The editor sends code by `postMessage`, and audio plays inside the iframe. | Strudel works by evaluating JavaScript. The sandbox keeps that code away from the stored API key and the app's origin. |
| **Sharing** | Private by default. There is no public link in v1. Export means copying the code or downloading it as a file. | A pattern converted from someone else's track is a derivative work, so sharing is the user's explicit choice. |
| **Prototypes** | One component library for the app UI (see [stack.md](stack.md)). | So prototypes and production look the same. |

## Conversion pipeline

```
browser ──upload──▶ API ──▶ temp storage (STORAGE_DIR/uploads, ≤1h)
                     │
                     └─enqueue job──▶ queue ──▶ worker
                                                 1. stem separation (drums, bass, vocals, other)
                                                 2. audio → note events per stem
                                                 3. delete the upload (always)
                                                 4. write note events + tempo to the job record
browser ◀──poll── API ◀──────────────────────────┘
   │
   └─ note events → Strudel code (shared TS package, runs in the browser and in CI)
```

The worker returns **note events, not code**. Generating Strudel code from note events is plain TypeScript (`packages/pattern-gen`). That keeps it unit-testable, lets eval fixtures reuse it, and means the Python worker never needs to know Strudel syntax. Drums map to `s("bd sd …")` patterns. Pitched stems map to `note(…)` patterns. Output format, tempo rules and the headless evaluator's trust boundary: [packages/pattern-gen/README.md](../../../packages/pattern-gen/README.md).

## Out of scope for v1

- Accounts and public share links
- Live collaboration
- Spotify or any streaming-service integration (dropped: the API gives no audio, the analysis endpoints are closed to new apps, and its policy bans feeding its content to AI)
- A server-held AI key or AI proxy
