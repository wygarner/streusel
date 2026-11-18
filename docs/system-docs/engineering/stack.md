# Stack Decision Record

> **Status:** Proposed. Nothing is built yet. Rows marked **Open** need a decision before the first implementation task.
> Every later doc, agent prompt and CI job refers to this file. When a decision changes, update this file in the same PR.
> Architecture principles: [architecture.md](architecture.md).

| Area | Decision | Why |
|---|---|---|
| **License** | AGPL-3.0 (in `LICENSE`). The app links to its source. | Strudel (`@strudel/*`, `superdough`) is AGPL-3.0-or-later and Streusel bundles it. The hosted private instance still offers source to anyone it serves. |
| **Languages and runtime versions** | TypeScript on Node 24 LTS for the web client, API and shared packages. Python 3.12 for the conversion worker. Pinned at the root (`.nvmrc`/`package.json#engines`, `.python-version`). | The ML tooling for stem separation and transcription is Python. Everything else is TS, so Strudel code generation can be shared with the browser. |
| **Package manager / workspace tool** | pnpm workspaces for TS (one `pnpm-lock.yaml`). uv for the worker (one `uv.lock`). | Strudel itself uses pnpm, so contributors from that community already know it. CI and every image install with the same lockfiles (§4 build gotchas). |
| **Client framework and build tool** | React + Vite single-page app. Editor: `@strudel/codemirror`. Playback: `@strudel/core`, `@strudel/mini`, `@strudel/transpiler`, `@strudel/webaudio` (`superdough`). | Strudel's packages are framework-agnostic ES modules. Vite builds a static bundle that any host or container can serve. |
| **Component library** | shadcn/ui on Radix + Tailwind. | Accessible primitives that we own in the repo. No runtime dependency on a vendor theme. |
| **API style and server framework** | REST + JSON on Fastify. Input is validated with zod schemas from `packages/shared`. | A small API (jobs + health). Fastify has built-in streaming multipart and JSON-schema support. |
| **Database, ORM / query layer, migration tool** | Postgres 16, accessed with Kysely. Migrations are Kysely migration files, run as a pre-release step. Postgres holds job records and generated note events and code, but no audio. | One stateful service for self-hosters. Postgres also serves as the queue (next row). |
| **Tenant isolation mechanism** | **Not applicable.** There are no tenants or accounts; see [architecture.md](architecture.md). | Recorded as the guide requires. |
| **Identity provider** | None in the app. The hosted instance relies on ngrok OAuth (Google), limited to Wyatt's email at the tunnel. The code supports an optional `OPERATOR_TOKEN` for self-hosters without an edge gate. | No accounts in v1. One user. |
| **Cache / broker / job queue** | A queue table in Postgres. The worker claims jobs with `SELECT … FOR UPDATE SKIP LOCKED`. No Redis, no broker. | Works the same from TS (enqueue) and Python (dequeue). One fewer service to run. The queue only has to carry minutes-long jobs at low volume. |
| **Temporary upload storage** | A directory shared by the API and worker (`STORAGE_DIR`, a compose volume). The API writes `uploads/{jobId}.part` and renames it when complete. The worker deletes the file in `finally`. **Two independent sweeps**, in the API and the worker, delete anything under `uploads/` older than 1 hour. No object storage. Changed 2026-11-17: MinIO, the original choice, no longer publishes Docker images. Uploads sit behind an `UploadStorage` interface (`apps/api/src/jobs/storage.ts`) so an S3 backend can be added if the API and worker ever run on different hosts. | Every planned deployment runs the API and worker on one host. One fewer service for self-hosters. The two sweeps replace the bucket lifecycle rule as the backstop. |
| **Conversion models** | Stem separation: Demucs 4.1.0 (`htdemucs`, MIT) on PyTorch 2.15 CPU. Pitched stems: Basic Pitch 0.4.0 (Apache-2.0) on its **ONNX** backend. TensorFlow is excluded with a uv override, because basic-pitch pins TF <2.15.1, which has no Python 3.12 build. Drums: librosa onsets, classified by the energy each hit *adds* (spectrum after the onset minus before): kick = loud low end, snare = 150–1000 Hz body, otherwise hi-hat. Tempo: librosa beat tracking. Stems below −38 dBFS are skipped, and notes below 0.35 amplitude or 60 ms are dropped. Model weights are baked into the worker image, and the runtime is offline (`HF_HUB_OFFLINE=1`). The ML stack is Linux-only; PyTorch has no Intel-Mac builds. | Permissive licenses, CPU-capable. **Measured 2026-11-17** on the Mac mini (Colima, 6 CPUs). Benchmark: 149 s for 4 minutes. Worker end to end through the API on a synthesized 4-minute 120 BPM track: **151 s**; tempo 120.19; drums 239/240 kicks, 242/240 snares, 478/480 hats; bass 473/480 notes, all but one at the right pitch. Worker image 3.2 GB. **Not yet checked:** real recordings. All thresholds were tuned on synthesized audio only. |
| **AI provider access** | The user's own key, called straight from the browser. The first provider is Anthropic (direct browser access needs the `anthropic-dangerous-direct-browser-access` header). The key is kept in the top-level app's `localStorage` and is never available to the pattern sandbox. | No server cost and no server-side key. Add providers that allow browser CORS. |
| **Test frameworks** | Vitest (unit, component; TS). pytest (worker). Playwright (end-to-end: the player-sandbox isolation test on every web PR, and release verification). | One framework per language (§1). |
| **Lint and format** | ESLint + Prettier (TS). Ruff (Python). | Standard for each language. |
| **Log, metric and trace backend; retention and access** | JSON to stdout (pino in TS, structlog in Python). Hosted instance: ship to Grafana Cloud through env vars, with 14-day retention and Wyatt as the only reader. Self-hosters: stdout only unless they configure shipping. | Grafana Cloud is already in use. Nothing is sent home by default. |
| **Error tracker (server and client)** | None. Server: error counters plus logs. Last-resort handlers log the stack and increment a counter labelled by error type and normalized route. Client: the error boundary and failed API calls are logged to the console and shown to the user. | One operator who reads the logs. No third party receives data. Revisit this if the hosted instance gets users other than Wyatt. |
| **Alert routing, uptime checks, who is on call** | None for now. The instance is expected to be down whenever the Mac sleeps, so an uptime alert would be noise. `/health` exists on the API and worker for manual checks and for the deploy verification step. No on-call rota. | One operator, running on a personal machine. Add an uptime check if the instance moves to always-on hosting. |
| **Backup, off-account export, RPO and RTO** | Hosted instance: a nightly `pg_dump` from the compose stack to a folder Time Machine covers. RPO 24 h, RTO "whenever Wyatt is at the Mac". No off-machine export. Audio is never stored, so there is nothing to back up there. | The only state is regenerable job output. Revisit this if server-side saved patterns are added. |
| **Deploys (hosted instance)** | A release is a version tag on `production`. `release.yml` runs the full CI suite on the tagged commit, then builds and pushes the images to GHCR. On the Mac, `pnpm hosted:deploy <version>` (`deploy/hosted/deploy.sh`) pulls the images, runs migrations in the one-off `migrate` container before traffic shifts, runs `up -d --wait`, then fails unless `/health` on web, API and worker each report the tag's commit SHA (the guide's deployed-commit check). Rollback is `pnpm hosted:rollback`. Procedure: [release-strategy.md](../operations/release-strategy.md). | Nothing gets built on the Mac. It runs the same images forkers pull. |
| **Config switch mechanism** | Env vars only. List: [architecture.md § Containment](architecture.md#principles). A restart picks up a change. | Self-hosters can't be asked to run a flag service. |
| **Issue tracking** | GitHub Issues with the labels `new-feature`, `enhancement`, `technical-improvement` and `bug-fix`. PRs link issues with `Closes #N`. No Jira. | Open-source contributors expect Issues. The guide's Jira workflows (§11) are replaced by a lighter Issues workflow (to be written in `development-workflow.md`). |
| **Branch model** | `production` (releases), `develop` (default, integration), task branches PR into `develop`. No daily-branch layer. CI runs on every PR into `develop`. | The guide allows dropping the daily layer when CI is cheap. A small repo with one main contributor doesn't need batching. |
| **Public repo** | A **copy**, not a visibility flip. At cut time, a new public repo is created from a snapshot of this one, then changed so forkers can set up their own infrastructure. The changes: remove `deploy/hosted/`, make every host-specific value an env var or a documented setup step, and write `docs/self-hosting.md`. The private repo stays the home of Wyatt's instance. | The copy starts with clean history, so nothing from the hosted instance leaks. Forkers get a setup path in place of Wyatt's config. |
| **Distribution** | Container images per release (web, API, worker CPU, worker CUDA) on GHCR, tagged by version and commit SHA, plus a `docker-compose.yml` for one-command self-hosting. | Self-hosting is a product goal, not an afterthought. |
| **Hosting per component** | Hosted private instance: **Wyatt's Mac mini** (2018, Intel i7-8700B, 6 cores, 32 GB, no usable GPU). It runs the same `docker-compose.yml` that self-hosters get: web, API, CPU worker and Postgres, with a shared uploads volume. The URL comes from **ngrok**: the free plan's one persistent dev domain, tunnelled to the web/API entry point. Docker runs in Colima (installed 2026-11-17; VM: 6 CPUs, 16 GB RAM, 60 GB disk). The worker uses `WORKER_DEVICE=cpu`. | Free, and it exercises the exact setup forkers will run. Trade-off: the instance is only up while the Mac is awake and online. |
| **Public URL / tunnel** | ngrok free plan. Limits from ngrok's docs (checked 2026-11-17): 1 GB outgoing bandwidth a month; an interstitial warning page before HTML traffic, which leaves a 7-day cookie once accepted; one dev domain that persists across agent restarts. Custom domains and removing the interstitial need a paid plan. **Access:** Wyatt only. A traffic policy puts the `oauth` action (Google) on the endpoint, followed by `deny` for any other email. ngrok's docs list OAuth on the free plan (up to 5 monthly active users), using ngrok's managed OAuth app. The policy file holds Wyatt's email, so it stays git-ignored on the Mac (`deploy/hosted/ngrok-policy.yml`, with a committed `.example`). `OPERATOR_TOKEN` stays off on the hosted instance. API calls from the app send `ngrok-skip-browser-warning` so polling is never served the interstitial. **Verify before 0.1.0 is called released:** ngrok's maximum request body size against `MAX_UPLOAD_MB` (checklist in [release-strategy.md](../operations/release-strategy.md)). Not yet measured. | Audio uploads are inbound and Strudel loads its samples from its own CDNs, so 1 GB outbound is mostly the app bundle and job results. That's enough for personal use. Upgrade if the interstitial or the cap gets in the way. |
| **Image architecture** | CI builds `linux/amd64` and `linux/arm64` images. | The hosted Mac is Intel (amd64). Forkers on Apple Silicon or ARM servers need arm64. |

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
├── deploy/               # Caddyfile, smoke.sh, compose.dev.yml, hosted/ (deploy.sh, launchd, ngrok policy example)
├── docker-compose.yml    # the whole stack; Dockerfiles sit next to each app (apps/*/Dockerfile, workers/convert/Dockerfile)
├── docs/system-docs/
├── tasks/
├── releases/
└── .github/
```

## Open decisions

None blocking. Still to verify: ngrok's maximum request body size, and drum transcription quality on real recordings.

Even though the public repo starts from a clean copy, keep secrets out of this repo too: hosted-instance secrets live in the host's secret store, never in `deploy/hosted/`.
