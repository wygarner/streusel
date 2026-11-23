# Stack Decision Record

> **Status:** Proposed. Nothing is built yet. Rows marked **Open** need a decision before the first implementation task.
> Every later doc, agent prompt and CI job refers to this file. When a decision changes, update this file in the same PR.
> Architecture principles: [architecture.md](architecture.md).

| Area | Decision | Why |
|---|---|---|
| **License** | AGPL-3.0 (in `LICENSE`). The app links to its source. | Strudel (`@strudel/*`, `superdough`) is AGPL-3.0-or-later and Streusel bundles it. Every operator's fork must keep that link pointing at its own source. |
| **Languages and runtime versions** | TypeScript on Node 24 LTS for the web client, API and shared packages. Python 3.12 for the conversion worker. Pinned at the root (`.nvmrc`/`package.json#engines`, `.python-version`). | The ML tooling for stem separation and transcription is Python. Everything else is TS, so Strudel code generation can be shared with the browser. |
| **Package manager / workspace tool** | pnpm workspaces for TS (one `pnpm-lock.yaml`). uv for the worker (one `uv.lock`). | Strudel itself uses pnpm, so contributors from that community already know it. CI and every image install with the same lockfiles (§4 build gotchas). |
| **Client framework and build tool** | React + Vite single-page app. Editor: `@strudel/codemirror`. Playback: `@strudel/core`, `@strudel/mini`, `@strudel/transpiler`, `@strudel/webaudio` (`superdough`) and `@strudel/soundfonts` 1.3.0. | Strudel's packages are framework-agnostic ES modules. Vite builds a static bundle that any host or container can serve. |
| **Component library** | shadcn/ui on Radix + Tailwind. Create's resizable side panel uses `react-resizable-panels` (what shadcn's Resizable wraps) and its tabs use `@radix-ui/react-tabs` (#46). | Accessible primitives that we own in the repo. No runtime dependency on a vendor theme. The panels library provides the separator's keyboard resizing and ARIA, so there is no hand-written splitter. |
| **API style and server framework** | REST + JSON on Fastify. Input is validated with zod schemas from `packages/shared`. | A small API (jobs, tracks and health). Fastify has built-in streaming multipart and JSON-schema support. |
| **Database, ORM / query layer, migration tool** | Postgres 16, accessed with Kysely. Migrations are Kysely migration files, run as a pre-release step. Postgres holds job records and generated note events and code, but no audio. | One stateful service for self-hosters. Postgres also serves as the queue (next row). |
| **Tenant isolation mechanism** | **Not applicable.** There are no tenants or accounts; see [architecture.md](architecture.md). | Recorded as the guide requires. |
| **Identity provider** | None. No accounts, login or tokens (#57). Streusel is localhost-only: the boundary is the loopback bind (architecture.md § Deployment). | One operator on their own machine. |
| **Cache / broker / job queue** | A queue table in Postgres. The worker claims jobs with `SELECT … FOR UPDATE SKIP LOCKED`. No Redis, no broker. | Works the same from TS (enqueue) and Python (dequeue). One fewer service to run. The queue only has to carry minutes-long jobs at low volume. |
| **Temporary upload storage** | A directory shared by the API and worker (`STORAGE_DIR`, a compose volume). The API writes `uploads/{jobId}.part` and renames it when complete. The worker deletes the file in `finally`. **Two independent sweeps**, in the API and the worker, delete anything under `uploads/` older than 1 hour. No object storage. Changed 2026-11-17: MinIO, the original choice, no longer publishes Docker images. Uploads sit behind an `UploadStorage` interface (`apps/api/src/jobs/storage.ts`) so an S3 backend can be added if the API and worker ever run on different hosts. | Every planned deployment runs the API and worker on one host. One fewer service for self-hosters. The two sweeps replace the bucket lifecycle rule as the backstop. |
| **Conversion models** | Stem separation: Demucs 4.1.0 (`htdemucs`) on PyTorch 2.15 CPU. Demucs code is MIT, but its author says the pre-trained weights are not covered by MIT and are for research/scientific use only. Streusel never redistributes them: the operator explicitly fetches the pinned checkpoint from Meta into the persistent `models` volume, after seeing the notice and confirming; size and SHA-256 are verified. Published images contain no Demucs weights, and the running worker loads only this local repository with `HF_HUB_OFFLINE=1`. Pitched stems: Basic Pitch 0.4.0 (Apache-2.0) on its **ONNX** backend; its model ships in the package. TensorFlow is excluded with a uv override, because basic-pitch pins TF <2.15.1, which has no Python 3.12 build. Drums: librosa onsets, classified by the energy each hit *adds* (spectrum after the onset minus before): kick = loud low end, snare = 150–1000 Hz body, otherwise hi-hat. Tempo: librosa beat tracking. Stems below −38 dBFS are skipped, and notes below 0.35 amplitude or 60 ms are dropped. The ML stack is Linux-only; PyTorch has no Intel-Mac builds. | CPU-capable, with no project redistribution of the research-only checkpoint. **Measured 2026-11-17** on the Mac mini (Colima, 6 CPUs). Benchmark: 149 s for 4 minutes. Worker end to end through the API on a synthesized 4-minute 120 BPM track: **151 s**; tempo 120.19; drums 239/240 kicks, 242/240 snares, 478/480 hats; bass 473/480 notes, all but one at the right pitch. The pre-#76 worker image was 3.2 GB; remeasure after #76. **Not yet checked:** real recordings. All thresholds were tuned on synthesized audio only. |
| **AI provider access** | Through the local API only (#57): `ANTHROPIC_API_KEY` on the API, which is the only runtime importer of `@anthropic-ai/sdk` (`apps/api/src/ai/provider.ts`). The web calls `GET /api/ai/status` and `POST /api/ai/messages` (NDJSON stream) and has no provider SDK (eslint-enforced) or CSP allowance for the provider. The Create agent (#54) runs the tool loop from `@streusel/prompts` in the browser over that stream, with read-only tool executors. The system prompt and tools are cached (`cache_control: ephemeral`). Strudel docs and the songs index come from `@streusel/strudel-docs`, loaded on first use as its own chunk. | The key never reaches browser code; clients can't choose models, prompts or limits. |
| **Test frameworks** | Vitest (unit, component; TS). pytest (worker). Playwright (end-to-end: the player-sandbox isolation test on every web PR, and release verification). | One framework per language (§1). |
| **Lint and format** | ESLint + Prettier (TS). Ruff (Python). | Standard for each language. |
| **Log, metric and trace backend; retention and access** | JSON to stdout (pino in TS, structlog in Python), read with `pnpm stack:logs`. Nothing is shipped anywhere unless an operator configures it themselves. | Operators own their data. Nothing is sent home. |
| **Error tracker (server and client)** | None. Server: error counters plus logs. Last-resort handlers log the stack and increment a counter labelled by error type and normalized route. Client: the error boundary and failed API calls are logged to the console and shown to the user. | One operator who reads the logs. No third party receives data. |
| **Alert routing, uptime checks, who is on call** | None. Streusel runs on the operator's machine while they use it. `/health` exists on the web, API and worker for manual checks and release verification (`EXPECT_RELEASE=<sha> pnpm smoke`). No on-call rota. | A local, single-operator app: there is no service to page anyone about. |
| **Backup, off-account export, RPO and RTO** | The operator's responsibility; Streusel runs no backup job. What to back up (the `pgdata` volume via `pg_dump` and the `TRACKS_HOST_DIR` folder) and how to restore: [release-strategy.md § Backups and restore](../operations/release-strategy.md#backups-and-restore). Audio is never stored. | Job output is regenerable; saved tracks and patterns are user-authored files the operator can back up like any other folder. |
| **Releases and upgrades** | A release is a version tag on `production`. `release.yml` runs the full CI suite on the tagged commit, builds each image locally, checks the worker contains no Demucs weights, then pushes the checked images to GHCR. The release is verified by running the published images (`STREUSEL_TAG=<version>`), where Compose runs migrations in the one-off `migrate` container before `api` and `worker` start. The operator explicitly fetches the required weights, then runs `EXPECT_RELEASE=<sha> pnpm smoke`, which fails unless web, API and worker `/health` report the tag's commit (the guide's deployed-commit check). Operators upgrade the same way. Rollback is running the previous tag and fetching its required model if it differs. Procedure: [release-strategy.md](../operations/release-strategy.md). | Nothing is built on an operator's machine for a release: everyone runs the same verified images, while each operator obtains the unredistributed checkpoint directly from Meta. |
| **Config switch mechanism** | Env vars only. List: [architecture.md § Containment](architecture.md#principles). A restart picks up a change. | Self-hosters can't be asked to run a flag service. |
| **Issue tracking** | GitHub Issues with the labels `new-feature`, `enhancement`, `technical-improvement` and `bug-fix`. PRs link issues with `Closes #N`. No Jira. | Open-source contributors expect Issues. The guide's Jira workflows (§11) are replaced by a lighter Issues workflow (to be written in `development-workflow.md`). |
| **Branch model** | `production` (releases), `develop` (default, integration), task branches PR into `develop`. No daily-branch layer. CI runs on every PR into `develop`. | The guide allows dropping the daily layer when CI is cheap. A small repo with one main contributor doesn't need batching. |
| **Public repo** | A **copy**, not a visibility flip. At cut time, a new public repo is created from a snapshot of this one. Every machine-specific value is already an env var or a documented setup step. | The copy starts with clean history. |
| **Distribution** | Container images per release (web, API, worker CPU, worker CUDA) on GHCR, tagged by version and commit SHA, plus `docker-compose.yml` for self-hosting. Images and release artifacts contain no Demucs weights; operators fetch the verified checkpoint directly from Meta into a local persistent volume. | Self-hosting is a product goal, without redistributing research-only model weights. |
| **Hosting per component** | The operator's own machine, localhost only (#57). `docker-compose.yml` runs web (Caddy), API, CPU worker and Postgres, with a shared uploads volume. Only the web port is published, on `127.0.0.1:${STREUSEL_PORT}`. `${TRACKS_HOST_DIR:-./tracks}` is bind-mounted at `/tracks` on the API only; `tracks-init` prepares its three section folders (`library/`, `imports/`, `patterns/`) for uid 10001. On macOS Docker runs in Colima or Docker Desktop. The worker uses `WORKER_DEVICE=cpu` by default. | One command to run everything, with no host-side setup beyond Docker. |
| **Network boundary** | None beyond localhost. No tunnel, public URL, reverse proxy or LAN exposure is supported or documented: the app has no authentication, so exposing it would give anyone who reaches it the operator's tracks and Anthropic credits (#57). | The product is single-operator and local by design. |
| **Image architecture** | CI builds `linux/amd64` and `linux/arm64` images. | Operators run Streusel on both Intel and Apple Silicon/ARM machines. |

## Repository layout (planned)

```
streusel/
├── apps/
│   ├── web/              # React + Vite SPA, Strudel editor, sandbox iframe
│   └── api/              # Fastify REST API, job enqueue, upload handling
├── workers/
│   └── convert/          # Python: Demucs + Basic Pitch → note events
├── packages/
│   ├── shared/           # contracts: job states, note-event schema, API types (no runtime deps)
│   ├── pattern-gen/      # note events → Strudel code (pure TS)
│   └── prompts/          # AI prompts + eval harness
├── deploy/               # Caddyfile, smoke.sh, compose.dev.yml, release-tag.sh
├── docker-compose.yml    # the whole stack; Dockerfiles sit next to each app (apps/*/Dockerfile, workers/convert/Dockerfile)
├── docs/system-docs/
├── tasks/
├── releases/
├── tracks/              # git-ignored user tracks: library/, imports/ and patterns/
└── .github/
```

## Open decisions

None blocking. Still to verify: drum transcription quality on real recordings.

Keep secrets out of this repo: an operator's `POSTGRES_PASSWORD` and `ANTHROPIC_API_KEY` live in their git-ignored `.env` files only.
