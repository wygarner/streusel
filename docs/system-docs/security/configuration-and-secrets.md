# Configuration and Secrets

> **Source of truth:** `apps/api/src/config.ts`, `docker-compose.yml`, `.env.example`, `deploy/hosted/.env.example`, `packages/shared/src/settings.ts`, `apps/api/.env.example`, `apps/web/.env.example`.

> **Approved target change, not yet implemented:** [Issue #57](https://github.com/wygarner/streusel/issues/57) moves the Anthropic credential from browser storage to one operator-managed, server-only environment variable for strictly localhost operation. The browser key row and hosted/authentication configuration below describe the current implementation until #57 lands. The target privacy and secret-handling requirements are in [Server-managed Create AI](../../product-docs/features/server-managed-create-ai/README.md).

All configuration is environment variables. A restart picks up a change. Nothing secret is committed. Hosted-instance values live on the Mac, outside the repo.

## API

| Variable | Default | Secret | Purpose |
|---|---|---|---|
| `HOST` | `0.0.0.0` | | Bind address |
| `PORT` | `3000` | | Listen port |
| `LOG_LEVEL` | `info` | | pino level |
| `RELEASE` | `dev` | | Deployed commit SHA. `/health` reports it, and deploy verification checks it |
| `DATABASE_URL` | `postgres://streusel:streusel@localhost:54320/streusel` (dev compose) | **Yes** in any shared environment | Postgres connection |
| `STORAGE_DIR` | `./data` | | Directory shared with the worker. Uploads live under `uploads/` for at most an hour |
| `TRACKS_DIR` | `./tracks` | | Library, Imports and Patterns `.js` files (`library/`, `imports/`, `patterns/`). Track and pattern names, previews and paths are user content and must never be logged |
| `TRUST_PROXY` | `false` | | Set `true` behind the reverse proxy so rate limits use the real client IP |
| `ANTHROPIC_API_KEY` | unset | **Yes** | Server-only key for Create AI (#57). Unset or empty means AI isn't configured: `GET /ai/status` reports `{ configured: false }`, `POST /ai/messages` returns 503 `ai_not_configured`, and `/health` stays `ok`. Read only by `apps/api/src/ai/provider.ts`; never logged, returned, or passed to the web or worker. Compose doesn't pass it yet; #57 PR 3 adds that. Until #57 PR 2 ships, the web still uses the browser key below |

## Worker

Shared with the API: `DATABASE_URL`, `STORAGE_DIR`, `RELEASE`, `LOG_LEVEL`, `MAX_AUDIO_SECONDS`, `WORKER_DEVICE`.

| Variable | Default | Purpose |
|---|---|---|
| `LEASE_SECONDS` | `120` | Job lease. The worker heartbeats every third of it |
| `POLL_SECONDS` | `2` | Sleep between claims when the queue is empty |
| `CONVERSION_RESULT_SCHEMA` | repo path; `/app/contract/…` in the image | JSON Schema for results |
| `HF_HUB_OFFLINE` | `1` in the image | Models come from the image only. A running worker makes no network calls for models |

## Operator settings (config switches)

These are the containment switches from the bootstrap guide §5. Each one takes effect on restart.

| Variable | Default | What changing it does | Who changes it |
|---|---|---|---|
| `CONVERSION_ENABLED` | `true` | `false` makes `POST /jobs` return 503 `conversion_disabled` without reading the body. Existing jobs still finish | Operator |
| `MAX_UPLOAD_MB` | `50` | Uploads above this get 413 `too_large`. The partial file is deleted | Operator |
| `MAX_AUDIO_SECONDS` | `600` | The worker fails longer audio with `too_long` | Operator |
| `ACCEPTED_FORMATS` | `wav,mp3,flac,ogg` | Formats allowed, detected from the file's bytes, never its name | Operator |
| `RATE_LIMIT_PER_IP` | `10` | Uploads per IP per hour. More get 429 `rate_limited` | Operator |
| `WORKER_DEVICE` | `auto` | `auto` / `cuda` / `cpu` for the worker | Operator |
| `OPERATOR_TOKEN` | unset | When set (16+ chars), every route except `/health` requires the `x-operator-token` header. Leave it unset when an edge login protects the instance (the hosted instance uses ngrok OAuth) | Operator. **Secret** |

## Compose stack (`.env` next to `docker-compose.yml`; hosted: `deploy/hosted/.env`)

Compose passes the operator settings below through to the API and worker, and builds `DATABASE_URL` from the password.

| Variable | Default | Secret | Purpose |
|---|---|---|---|
| `POSTGRES_PASSWORD` | none (required) | **Yes** | Postgres password. URL-safe characters only, because it goes into `DATABASE_URL` |
| `STREUSEL_TAG` | `local` | | Image tag to run. `deploy.sh` sets the release version |
| `STREUSEL_PORT` | `8080` | | Loopback port of the web entry point |
| `RELEASE` | `dev` | | Build arg for local `docker compose build`. Release images get the commit SHA from `release.yml` |
| `NGROK_DOMAIN` | | | Hosted only: the ngrok dev domain (read by `install-launchd.sh`) |
| `BACKUP_DIR` | | | Hosted only: where `backup.sh` writes nightly dumps (a Time Machine-covered folder) |
| `TRACKS_HOST_DIR` | `./tracks` | | Host folder bind-mounted read/write into the API at `/tracks` |

Images: API and worker run as uid 10001 and share the `uploads` volume at `/data`. The API image sets `STORAGE_DIR=/data`, `TRACKS_DIR=/tracks` and `TRUST_PROXY=true` (it always sits behind Caddy). Only the API mounts the tracks folder.

## Web (bundled into the client, so public values only)

| Variable | Default | Purpose |
|---|---|---|
| `VITE_SOURCE_URL` | `https://github.com/wygarner/streusel` | AGPL source link. Forks must change it |
| `VITE_API_BASE` | `/api` | Where the app calls the API. Caddy and `vite dev` proxy `/api/*` to it |

## Browser storage (the app's own origin; never readable by the player sandbox)

| Key | Holds | Set when |
|---|---|---|
| `streusel.operatorToken` | The operator token (**secret**) | The API answered 401 and the user entered it. Cleared when the API rejects it |
| `streusel.anthropicKey` | The user's own Anthropic API key (**secret**) | The user saves it in *Write with AI*. Removed by *Clear key*. Read only by `features/ai/keyStore.ts` (eslint-enforced) and sent only to `api.anthropic.com` |
| `streusel.navCollapsed` | `'1'` (side nav collapsed) or `'0'` (expanded). A UI preference, not secret | The user toggles the side nav (#37). Ignored at phone width. Create collapses the nav without writing this (#46) |
| `streusel.createPanelSize` | Create's side panel width, a percentage clamped to 20–50. A UI preference, not secret | The user finishes resizing the panel (#46) |
| `streusel.createPanelOpen` | `'1'` (Create's side panel shown) or `'0'` (hidden). A UI preference, not secret | The user hides or shows the panel (#46). Ignored at phone width, where the panel is a sheet |

Nothing else is stored in the browser: no filenames, upload history, track files or current-track state, AI prompts, or completions.

## Secrets on the hosted instance

| Secret | Where it lives | Rotation |
|---|---|---|
| Postgres password | `deploy/hosted/.env` on the Mac (git-ignored) | Change it in `.env` and in Postgres, then restart |
| ngrok authtoken | The ngrok agent config on the Mac | Regenerate in the ngrok dashboard |
| ngrok policy (holds Wyatt's email) | `deploy/hosted/ngrok-policy.yml` (git-ignored) | Not a secret, but personal. Never commit it |
| GHCR pull token (`read:packages` only) | Docker's credential store on the Mac (`docker login ghcr.io`) | Regenerate in GitHub settings, then `docker login` again |

AI provider keys never reach the server. They stay in the user's browser (architecture.md § AI features).

## CI secrets

| Secret | Used by | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | `prompt-eval` job only (`packages/prompts`) | A separate key with a low spend limit. Never used at runtime. The job is skipped when it isn't set |
