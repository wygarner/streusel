# Architecture Principles

> **Status:** Implemented. Stack choices live in [stack.md](stack.md).
> **Source of truth:** this file for principles; the code for behavior.

## What Streusel is

Streusel turns audio into [Strudel](https://strudel.cc) patterns and helps people write new ones with AI. It has two features:

1. **Audio to Strudel.** A user uploads an audio file they have the rights to. A worker splits it into stems, transcribes each stem to notes, and returns Strudel code. The audio is deleted as soon as the job finishes.
2. **AI-assisted track creation.** The user describes what they want and the model writes Strudel code. The browser sends each turn to the local Streusel API, which calls the model provider with the operator's key (#57).

## Deployment

Streusel is open source and **strictly localhost-only** (#57). Each operator runs their own fork on their own machine, with the same `docker-compose.yml` (or the packages natively for development). There is no hosted, shared, tunnelled or network-accessible deployment, and nothing in the code may assume one.

| Boundary | How it is enforced |
|---|---|
| Compose | The web entry point is the only published port, bound to `127.0.0.1:${STREUSEL_PORT}`. The API, worker and Postgres publish nothing; the API binds `0.0.0.0` only inside Compose's private network |
| Native development | The API binds `127.0.0.1` by default (`HOST`), Vite binds `localhost`, and the dev Postgres publishes `127.0.0.1:54320` only |

There is no authentication, so this boundary is also the privacy and spend boundary: exposing Streusel beyond the machine (a tunnel, a public proxy, another bind address) would give anyone who reaches it the operator's tracks and their Anthropic credits. Docs must never instruct operators to do that.

## Principles

| Concern | Decision | Why |
|---|---|---|
| **API contract** | REST + JSON. A small API: create a conversion job, poll its status, fetch its result, and report health. The request and response types live in the shared contracts package, and the API validates input against them. | Few endpoints, mostly job polling. GraphQL would add weight without benefit. |
| **Auth** | **None** (#57): no accounts, users, login or tokens. The only boundary is localhost (see [Deployment](#deployment)). | One operator on their own machine. Accounts would bring back §2 and §7 work (isolation, audit, offboarding) for no benefit. |
| **Tenant isolation** | **Not applicable.** There are no tenants; whoever uses the operator's machine has the operator's trust level. The server keeps job records plus the operator's saved track files. Revisit this if accounts are added. | The bootstrap guide requires the reason to be written down. This is it. |
| **Authorization** | Anyone who can reach the loopback port can do everything. | Single trust level, on one machine. |
| **Realtime** | **None.** The client polls job status. No broker. | Conversion takes minutes and polling every few seconds is enough. Collaboration is out of scope. |
| **Background work** | Conversion always runs on a **job queue + worker**, never in a request. The worker runs on a GPU if present and falls back to the CPU. | Stem separation takes too long for an HTTP request. |
| **No audio retention** | Uploads go to temporary storage that only the API (write) and worker (read, delete) can reach. The worker deletes the file in a `finally` block on success and on failure. Two independent sweeps (API and worker) delete anything older than 1 hour. Uploads are written as `.part` and renamed when complete, so the worker never reads a partial file. Saved tracks contain generated Strudel code, never audio. | A core promise. Streusel never stores or serves copyrighted audio. |
| **Saved tracks** | The API stores plain `.js` files under `TRACKS_DIR/library`, `TRACKS_DIR/imports` and `TRACKS_DIR/patterns`. Library files come from explicit saves; successful conversions are auto-saved to read-only Imports. Patterns are user-saved snippets from the Create workspace (#46): write-once (create, rename, delete; never overwritten), listed with a short text preview, and never mixed with tracks. The API alone mounts the folder. Create represents an open Library track or Import with a client-derived, opaque SHA-256 token in the URL; names and code never enter browser history, and the token is navigation state rather than a sharing or authorization capability. Unsaved editor changes use one dirty-state source for Open, New, app navigation and the browser's native exit warning. Track and pattern names, code, previews, paths and URL tokens are never logged. | Files remain readable and editable on the operator's machine while the API enforces validation, no-clobber writes and the immutability of imports and patterns. The URL adds no server identifier, metadata file or browser-storage key. |
| **Observability** | Structured JSON logs to stdout from the API and worker, with a `/health` endpoint on each. Streusel ships logs nowhere and has no setting for it; an operator can collect container output with their own tools. **Never log audio, filenames, or user-entered prompts.** Log only job ID, byte size, duration, format, stage and status. No telemetry is sent to the project by default. | Filenames usually contain artist and track names. Self-hosters own their data. |
| **Containment (config switches)** | Operator settings, all env vars: `CONVERSION_ENABLED`, `MAX_UPLOAD_MB`, `MAX_AUDIO_SECONDS`, `ACCEPTED_FORMATS`, `RATE_LIMIT_PER_IP`, `WORKER_DEVICE` (`auto`/`cuda`/`cpu`). Conversion also refuses audio until the required model manifest exists in `MODELS_DIR` (#76). Create AI is off whenever `ANTHROPIC_API_KEY` is unset (Chat shows setup guidance). | Lets an operator cut cost or stop abuse without a deploy. |
| **AI features** | **One operator-managed key on the local API (#57).** The key is the API's `ANTHROPIC_API_KEY`; the browser never holds it and never calls the provider. The web sends a bounded envelope to `POST /api/ai/messages` (`apps/web/src/api/ai.ts`), and the API adds the repository's fixed model, v10 prompt and limits, calls Anthropic and streams NDJSON back. Prompts live in `packages/prompts`. AI Chat is an **educational playground**: every latest turn sends the complete current file as read-only context and teaches music theory and Strudel from that track. It has no editor handle and cannot edit the file, move editor state, add undo history or start current-track playback. Replies are prose plus up to four bounded `<example>` blocks parsed as untrusted text. Examples are editable in memory and playable only in a dedicated opaque-origin player; they have no Copy, Insert or Apply action. Edited example state may accompany a later user-initiated turn as escaped data. Conversation, examples and edits live only in the open app's memory, and the API retains nothing after a request. Reply text uses a fixed safe subset (`ChatText.tsx`: paragraphs, inline code, fenced code, and bare or descriptive `http(s)` links) as React text, never HTML. The agent retains up to 8 **read-only** lookups through `runAgentTurn`: trusted sound catalogue, saved Tracks/Patterns/Imports, bundled Strudel docs, and approved songs from a pinned commit. Lookups never write, open, play or store user content. | The key stays with the operator's local server and never reaches browser code, examples or logs. Clients cannot choose the model, prompt or limits. The editor is structurally isolated from AI output, while audible examples remain inside the same reviewed sandbox boundary as every other pattern. |
| **Running untrusted code** | Every pattern runs in a **sandboxed iframe on an opaque origin** (`sandbox="allow-scripts"`, no `allow-same-origin`), with a strict CSP. Patterns include converted or pasted code, lane-card auditions, and generated or user-edited teaching examples. The parent sends code by typed `postMessage`; it never imports an evaluator. Current-track playback, previews/Keys and AI examples use separate player instances and coordinate Stop so only the intended source sounds. Strudel visuals draw inside the current-track frame. Editor hover docs, headings, definitions, minimap, lane cards and playlist UI read syntax trees and text only. | Strudel works by evaluating JavaScript. The sandbox keeps that code away from the app's origin, storage, local API and provider key. |
| **Sharing** | Private by default. There is no public link in v1. Export means copying the code or downloading it as a file. | A pattern converted from someone else's track is a derivative work, so sharing is the user's explicit choice. |
| **Prototypes** | One component library for the app UI (see [stack.md](stack.md)). | So prototypes and production look the same. |

## Conversion pipeline

```
browser ──upload──▶ API ──▶ temp storage (STORAGE_DIR/uploads, ≤1h)
                     │
                     └─enqueue job──▶ queue ──▶ worker
                                                 1. stem separation (drums, bass, vocals, other;
                                                    vocals are never transcribed, #66)
                                                 2. audio → note events per stem, plus song structure:
                                                    first downbeat and repeat groups (#66)
                                                 3. delete the upload (always)
                                                 4. write note events, tempo and structure to the job record
browser ◀──poll── API ◀──────────────────────────┘
   │
   └─ note events + structure → sectioned Strudel code
      (shared TS package, runs in the browser and in CI)
```

The worker returns **note events and structural timing, not code**. Generating Strudel code, naming chords, assigning neutral section letters and splitting guitar roles (for stored or future results that carry guitar notes; the current worker doesn't emit them) are plain TypeScript (`packages/pattern-gen`). That keeps the musical rendering unit-testable, lets eval fixtures reuse it, and means the Python worker never needs to know Strudel syntax. Output format, fallbacks, tempo rules and the headless evaluator's trust boundary: [packages/pattern-gen/README.md](../../../packages/pattern-gen/README.md).

## Out of scope for v1

- Accounts and public share links
- Live collaboration
- Spotify or any streaming-service integration (dropped: the API gives no audio, the analysis endpoints are closed to new apps, and its policy bans feeding its content to AI)
- Hosted, shared or network-accessible deployments, and the authentication they would need
