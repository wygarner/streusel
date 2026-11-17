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
| **Component library** | **Open.** Recommend shadcn/ui on Radix + Tailwind. | Accessible primitives that we own in the repo. No runtime dependency on a vendor theme. |
| **API style and server framework** | REST + JSON on Fastify. Input is validated with zod schemas from `packages/shared`. | A small API (jobs + health). Fastify has built-in streaming multipart and JSON-schema support. |
| **Database, ORM / query layer, migration tool** | Postgres 16, accessed with Kysely. Migrations are Kysely migration files, run as a pre-release step. Postgres holds job records and generated note events and code, but no audio. | One stateful service for self-hosters. Postgres also serves as the queue (next row). |
| **Tenant isolation mechanism** | **Not applicable.** There are no tenants or accounts; see [architecture.md](architecture.md). | Recorded as the guide requires. |
| **Identity provider** | None. The hosted private instance uses an **operator gate**: an `OPERATOR_TOKEN` checked by the API and entered once in the client, or the host's access control in front of the app. | No accounts in v1. |
| **Cache / broker / job queue** | A queue table in Postgres. The worker claims jobs with `SELECT … FOR UPDATE SKIP LOCKED`. No Redis, no broker. | Works the same from TS (enqueue) and Python (dequeue). One fewer service to run. The queue only has to carry minutes-long jobs at low volume. |
| **Temporary upload storage** | S3-compatible object storage with a 1-day lifecycle rule as the last backstop. MinIO in `docker compose`, a bucket on the hosted instance. The worker deletes each object after its job, and a sweep deletes anything older than 1 hour. | The API and worker may run on different hosts. The lifecycle rule enforces no-retention even if both the worker and the sweep fail. |
| **Conversion models** | Stem separation: Demucs (`htdemucs`, MIT). Transcription: Basic Pitch (Spotify, Apache-2.0) on the pitched stems, plus onset detection for drums mapped to General-MIDI-style kit hits. Model weights are cached in the worker image. | Permissive licenses, both run on CPU, and both are well known. **Verify:** CPU time for a 4-minute track and the quality of drum transcription before committing. |
| **AI provider access** | The user's own key, called straight from the browser. The first provider is Anthropic (direct browser access needs the `anthropic-dangerous-direct-browser-access` header). The key is kept in the top-level app's `localStorage` and is never available to the pattern sandbox. | No server cost and no server-side key. Add providers that allow browser CORS. |
| **Test frameworks** | Vitest (unit, component; TS). pytest (worker). Playwright (end-to-end, release verification only). | One framework per language (§1). |
| **Lint and format** | ESLint + Prettier (TS). Ruff (Python). | Standard for each language. |
| **Log, metric and trace backend; retention and access** | JSON to stdout (pino in TS, structlog in Python). Hosted instance: ship to Grafana Cloud through env vars, with 14-day retention and Wyatt as the only reader. Self-hosters: stdout only unless they configure shipping. | Grafana Cloud is already in use. Nothing is sent home by default. |
| **Error tracker (server and client)** | **Open.** Recommend error counters + logs only for v1, plus an opt-in Sentry DSN env var for operators. Turn off default PII collection and never attach request bodies. | A tracker matters once nobody is watching. Self-hosters must opt in. |
| **Alert routing, uptime checks, who is on call** | Hosted instance only: an uptime check on the API and worker `/health` endpoints, a budget alert on the host account, and email to Wyatt. No on-call rota. | One operator. Self-hosters get docs, not alerts. |
| **Backup, off-account export, RPO and RTO** | Hosted instance: the provider's daily Postgres backup. RPO 24 h, RTO 4 h. No off-account export. Audio is never stored, so there is nothing to back up there. | The only state is regenerable job output. Revisit this if server-side saved patterns are added. |
| **Config switch mechanism** | Env vars only. List: [architecture.md § Containment](architecture.md#principles). A restart picks up a change. | Self-hosters can't be asked to run a flag service. |
| **Issue tracking** | GitHub Issues with the labels `new-feature`, `enhancement`, `technical-improvement` and `bug-fix`. PRs link issues with `Closes #N`. No Jira. | Open-source contributors expect Issues. The guide's Jira workflows (§11) are replaced by a lighter Issues workflow (to be written in `development-workflow.md`). |
| **Branch model** | `production` (releases), `develop` (default, integration), task branches PR into `develop`. **Open:** whether to add the guide's daily-branch layer once CI exists. | No CI yet, so there's no CI cost to batch. |
| **Distribution** | Container images per release (web, API, worker CPU, worker CUDA) on GHCR, tagged by version and commit SHA, plus a `docker-compose.yml` for one-command self-hosting. | Self-hosting is a product goal, not an afterthought. |
| **Hosting per component** | **Open:** the hosted private instance. Proposal: web as a static build on a static or edge host; API and Postgres on one container platform; worker CPU-first on the same platform, moving to a GPU host only if CPU conversion time is unacceptable; object storage from the same provider. | Decide once the CPU timing from the conversion-models row is measured. |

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
├── deploy/               # Dockerfiles, docker-compose.yml, hosted-instance config
├── docs/system-docs/
├── tasks/
├── releases/
└── .github/
```

## Open decisions

1. Component library: shadcn/ui, or something else?
2. Error tracker: logs + counters only, or Sentry from the start?
3. Hosting for the private instance. Blocked on measuring CPU conversion time.
4. Daily-branch layer: adopt it when CI lands, or keep task PRs → `develop`?
5. Public cut: a new repo created from a cleaned snapshot, or flip this repo's visibility? The second only works if this repo's history never holds hosted-instance secrets or private config, so keep `deploy/hosted/` free of secrets from day one.
