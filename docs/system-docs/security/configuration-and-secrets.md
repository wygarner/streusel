# Configuration and Secrets

> **Source of truth:** `apps/api/src/config.ts`, `packages/shared/src/settings.ts`, `apps/api/.env.example`, `apps/web/.env.example`.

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
| `TRUST_PROXY` | `false` | | Set `true` behind the reverse proxy so rate limits use the real client IP |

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

## Web (bundled into the client, so public values only)

| Variable | Default | Purpose |
|---|---|---|
| `VITE_SOURCE_URL` | `https://github.com/wygarner/streusel` | AGPL source link. Forks must change it |

## Secrets on the hosted instance

| Secret | Where it lives | Rotation |
|---|---|---|
| Postgres password | The compose `.env` on the Mac (git-ignored) | Change it in `.env` and in Postgres, then restart |
| ngrok authtoken | The ngrok agent config on the Mac | Regenerate in the ngrok dashboard |
| ngrok policy (holds Wyatt's email) | `deploy/hosted/ngrok-policy.yml` (git-ignored) | Not a secret, but personal. Never commit it |

AI provider keys never reach the server. They stay in the user's browser (architecture.md § AI features).
