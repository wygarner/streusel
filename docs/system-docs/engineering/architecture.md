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
| **AI features** | **One operator-managed key on the local API (#57).** The key is the API's `ANTHROPIC_API_KEY`; the browser never holds it and never calls the provider. The web sends a bounded envelope to `POST /api/ai/messages` (`apps/web/src/api/ai.ts`), and the API adds the repository's fixed model, prompt and limits, calls Anthropic and streams NDJSON back. Prompts live in the repo (`packages/prompts`). The AI is a chat in Create's side panel (#46): each turn sends the conversation so far and the editor's current file through the local API to the provider; the conversation is kept only in the open app's memory and the API keeps nothing after the request. A change arrives as targeted edits, applied all or none (a whole file only when it is new or fully reworked, #171), and lands in the editor as one undo step without playing. Edits that don't match the file are sent back to the model once for correction. Each applied edit is **marked in the editor** (#180: a CodeMirror state field in `apps/web/src/features/editor/change-marks.ts`, set in the same transaction as the change, with a change bar panel and jump chips in the chat). Marks are in-memory editor state only: never in history, the unsaved state, browser storage or logs, and any later edit that touches a mark removes it. Reply text is rendered by a fixed safe subset (`ChatText.tsx`: paragraphs, inline code, fenced code, plain http(s) links) as React text, never HTML. The chat is an **agent** (#54, prompt v9 with the code standard, #68, targeted edits, #171, Strudel-syntax explanations with labelled edits, #180, stricter explanation rules, #192, and the playlist layout contract, #221): within a turn it can make up to 8 **read-only** lookups through the shared loop in `packages/prompts` (`runAgentTurn`), with executors in `apps/web/src/features/ai/agent/`. It can look up the sound catalogue (from the preview-only player only), the user's saved tracks, patterns and imports (the same `GET /tracks` requests the panel makes, filtered in the browser), the bundled Strudel docs (`packages/strudel-docs`, loaded on first use), and example songs fetched from one pinned commit of eefano/strudel-songs-collection. What reaches Anthropic through the local API: the conversation text, the current file, and each lookup's result wrapped as data. Lookups never write, open, play or store anything, and activity lines are shown only. An eval harness runs in CI as a non-blocking check (once per run; a manual dispatch can repeat it with `eval_repeat`, #192). It verifies that output parses and evaluates headlessly, produces events over N cycles, and meets the prompt's constraints (tempo, length, instruments), including playlist structure and empty-lane playback (#221). | The key stays with the operator's local server and never reaches browser code or logs; clients can't choose the model, prompt or limits, so the operator controls cost. Strudel code can be checked without audio, so evals are cheap. |
| **Running untrusted code** | Every pattern runs in a **sandboxed iframe on an opaque origin** (`sandbox="allow-scripts"`, no `allow-same-origin`), with a strict CSP. Patterns include AI output, converted output and pasted code. The editor sends code by `postMessage`, and audio plays inside the iframe. Strudel visuals also draw inside it: Create shows the frame in the side panel or below the editor while one is active (#128). Slider drags send only numbers (#68). Editor hover docs (#178) find the hovered name in CodeMirror's syntax tree and look it up in the bundled reference: they read the code as text and never evaluate it. The same holds for the editor's `// MARK:` headings, pinned definition line and minimap (#197), to variable hover cards, go to definition and playlist lane jumps (#206), to playlist step cards (#213), and to the playlist section (#221: rows that scroll sideways, the bar header, bar copy and paste, Add lane), which read only the editor's text and syntax tree and show names and code as text. Copied bars are kept in the page's memory, never on the system clipboard. Editing in the lane card (#219) changes the editor's own text. Auditioning a clip from it sends an `evaluate` built only from the editor's text, when the user presses Play ([player-sandbox.md](player-sandbox.md)). Keys (#100) plays through the preview-only panel player and sends only a catalog sound name and numbers; a take's code is written inside the player. | Strudel works by evaluating JavaScript. The sandbox keeps that code away from the app's origin, its storage and the local API. (The AI key is never in the browser at all.) |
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
