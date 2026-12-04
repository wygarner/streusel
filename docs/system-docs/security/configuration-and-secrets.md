# Configuration and Secrets

> **Source of truth:** `apps/api/src/config.ts`, `docker-compose.yml`, `.env.example`, `packages/shared/src/settings.ts`, `apps/api/.env.example`, `apps/web/.env.example`.

All configuration is environment variables. A restart picks up a change. Nothing secret is committed: an operator's secrets live only in their git-ignored `.env` files. Streusel is localhost-only and has no authentication (#57; [architecture.md § Deployment](../engineering/architecture.md#deployment)). Privacy requirements for Create AI: [Server-managed Create AI](../../product-docs/features/server-managed-create-ai/README.md).

## API

| Variable | Default | Secret | Purpose |
|---|---|---|---|
| `HOST` | `127.0.0.1` | | Bind address. Loopback by default: there is no authentication (#57). Compose sets `0.0.0.0` for the API inside its private network, where it has no published port. Never bind a reachable interface |
| `PORT` | `3000` | | Listen port |
| `LOG_LEVEL` | `info` | | pino level |
| `RELEASE` | `dev` | | Deployed commit SHA. `/health` reports it, and release verification (`EXPECT_RELEASE=<sha> pnpm smoke`) checks it |
| `DATABASE_URL` | `postgres://streusel:streusel@localhost:54320/streusel` (dev compose) | **Yes** in any shared environment | Postgres connection |
| `STORAGE_DIR` | `./data` | | Directory shared with the worker. Uploads live under `uploads/` for at most an hour |
| `TRACKS_DIR` | `./tracks` | | Library, Imports and Patterns `.js` files (`library/`, `imports/`, `patterns/`). Track and pattern names, previews and paths are user content and must never be logged |
| `MODELS_DIR` | `./models` | | Operator-fetched conversion models and their verified manifest (#76). The API reads only `manifest.json`; before it matches the required model, `GET /jobs/status` reports `not_set_up` and uploads are refused before their body is read |
| `TRUST_PROXY` | `false` | | Set `true` behind the reverse proxy so rate limits use the real client IP |
| `ANTHROPIC_API_KEY` | unset | **Yes** | Server-only key for Create AI (#57). Unset or empty means AI isn't configured: `GET /ai/status` reports `{ configured: false }`, `POST /ai/messages` returns 503 `ai_not_configured`, and `/health` stays `ok`. Read only by `apps/api/src/ai/provider.ts`; never logged, returned, or passed to the web or worker. Compose passes it from `.env` to the API only. The web has no key of its own: Chat shows setup guidance when this is unset |

## Worker

Shared with the API: `DATABASE_URL`, `STORAGE_DIR`, `MODELS_DIR`, `RELEASE`, `LOG_LEVEL`, `MAX_AUDIO_SECONDS`, `WORKER_DEVICE`.

| Variable | Default | Purpose |
|---|---|---|
| `LEASE_SECONDS` | `120` | Job lease. The worker heartbeats every third of it |
| `POLL_SECONDS` | `2` | Sleep between claims when the queue is empty |
| `CONVERSION_RESULT_SCHEMA` | repo path; `/app/contract/…` in the image | JSON Schema for results |
| `SEPARATION_MODEL_SCHEMA` | repo path; `/app/contract/…` in the image | Required model name, official URL, size and SHA-256 |
| `MODELS_DIR` | `./models`; `/models` in Compose | Verified operator-fetched Demucs weights. The worker hashes them before claiming jobs and never writes here while running |
| `HF_HUB_OFFLINE` | `1` in the image | A running worker makes no network calls for models. Demucs loads only verified files from `MODELS_DIR`; Basic Pitch ships in its package |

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

There is no authentication setting. `OPERATOR_TOKEN` was removed in #57: if it is still set, the API ignores it and logs one startup warning (`{ feature: 'auth', setting: 'OPERATOR_TOKEN', outcome: 'ignored' }`, never the value).

## Compose stack (`.env` next to `docker-compose.yml`)

Compose passes the operator settings below through to the API and worker, and builds `DATABASE_URL` from the password.

| Variable | Default | Secret | Purpose |
|---|---|---|---|
| `POSTGRES_PASSWORD` | none (required) | **Yes** | Postgres password. URL-safe characters only, because it goes into `DATABASE_URL` |
| `STREUSEL_TAG` | `local` | | Image tag to run: `local` builds from the checkout, a version (e.g. `0.2.0`) runs the published release images |
| `STREUSEL_PORT` | `8080` | | Port of the web entry point, published on `127.0.0.1` only |
| `RELEASE` | `dev` | | Build arg for local `docker compose build`. Release images get the commit SHA from `release.yml` |
| `TRACKS_HOST_DIR` | `./tracks` | | Host folder bind-mounted read/write into the API at `/tracks` |
| `ANTHROPIC_API_KEY` | empty | **Yes** | Passed to the API only (see [API](#api)). Empty means Create AI isn't configured. `docker compose config` prints it, so don't share that output |

Images: API and worker run as uid 10001 and share the `uploads` volume at `/data`. The API image sets `STORAGE_DIR=/data`, `TRACKS_DIR=/tracks` and `TRUST_PROXY=true` (it always sits behind Caddy); Compose sets its `HOST=0.0.0.0`. Only the API mounts the tracks folder. The API and worker also share the persistent `models` volume at `/models`: read-only in the API and read-write in the worker only for the explicit `fetch-models` command. A normal worker process only reads it.

## Web (bundled into the client, so public values only)

| Variable | Default | Purpose |
|---|---|---|
| `VITE_SOURCE_URL` | `https://github.com/wygarner/streusel` | AGPL source link. Forks must change it |
| `VITE_API_BASE` | `/api` | Where the app calls the API. Caddy and `vite dev` proxy `/api/*` to it |

## Browser storage (the app's own origin; never readable by the player sandbox)

| Key | Holds | Set when |
|---|---|---|
| `streusel.navCollapsed` | `'1'` (side nav collapsed) or `'0'` (expanded). A UI preference, not secret | The user toggles the side nav (#37). Ignored at phone width. Create collapses the nav without writing this (#46) |
| `streusel.createPanelSize` | Create's side panel width, a percentage clamped to 20–50. A UI preference, not secret | The user finishes resizing the panel (#46) |
| `streusel.createPanelOpen` | `'1'` (Create's side panel shown) or `'0'` (hidden). A UI preference, not secret | The user hides or shows the panel (#46). Ignored at phone width, where the panel is a sheet |
| `streusel.keysOpen` | `'1'` (Create's Keys drawer shown) or `'0'` (hidden). A UI preference, not secret | The user toggles the drawer (#100) |
| `streusel.keysHeight` | The Keys drawer's height in px, clamped to 200–520. A UI preference, not secret | The user finishes resizing the drawer on a desktop-width screen (#100). Phone width uses a fixed sheet height and stores nothing |
| `streusel.keysSettings` | JSON: the eligible Keys sound (`{ group, name }` from the catalog, including exactly `dirt-samples/jvbass` as the curated sample exception), root, scale, chord mode, triads or 7ths, octave, and the grid new clips start with and metronome on/off (off by default since #119; a stored `true` is kept). One key at a time on/off (#125, off by default; missing in older stored values, so it reads as off). The tempo isn't stored: it follows the file's `setcpm`. Each field is validated on read and replaced by its default if invalid; another Dirt name is invalid. A `bars` field left by an older build is ignored. UI preferences, never notes, clips or code | The user changes one of those settings (#100, #113, #119, #125) |
| `streusel.hoverDocs` | `'1'` (Create's editor hover docs on) or `'0'` (off). Missing or any other value reads as on. A UI preference, not secret: no names, code or hover history | The user toggles **Hover docs** in Create's toolbar (#178) |

Nothing else is stored in browser storage: no filenames, upload history, track files or current-track content, AI prompts, completions, teaching examples or example edits. Create's URL may contain a client-derived `l_…` or `i_…` SHA-256 token for the open saved item. That token can remain in browser history, but contains no track name or code, is never logged by feature code, and is navigation state rather than storage, sharing or authorization. Unsaved code remains only in the open app's memory. AI Chat's conversation, lookups, activity lines, citations, examples and user edits to examples stay in React memory; they are forgotten by Clear, New/Open or reload. Edited example state reaches Anthropic only when the user sends a follow-up. Nor does Keys capture (#119): the last 30 seconds of note events and the open clip live only in the open app's memory, are dropped when the drawer closes, and reach the server only as code the user explicitly saves with Save as pattern.

Retired (#57): `streusel.anthropicKey` (the browser-held Anthropic key) and `streusel.operatorToken` (the removed operator token). The app never reads them and removes both at startup (`RETIRED_KEYS`/`removeRetired` in `lib/storage.ts`), so a secret from an older version doesn't linger. That cleanup is the only place the names appear in the bundle.

## Secrets on the operator's machine

| Secret | Where it lives | Rotation |
|---|---|---|
| Postgres password | `.env` next to `docker-compose.yml` (git-ignored) | Change it in `.env` and in Postgres, then restart |
| Anthropic API key | `.env` next to `docker-compose.yml` (Compose; git-ignored), or the shell environment of a natively run API (`apps/api/.env.example` lists the variables; nothing loads a `.env` file natively) | Create a new key in the Anthropic console, replace it, restart. Revoke the old one |
| GHCR pull token (`read:packages` only), while release images are private | Docker's credential store (`docker login ghcr.io`) | Regenerate in GitHub settings, then `docker login` again |

The AI provider key never reaches the browser: it is held by the local API process and sent only to Anthropic (architecture.md § AI features).

## CI secrets

| Secret | Used by | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | `prompt-eval` job only (`packages/prompts`) | A separate key with a low spend limit. Never used at runtime. The job is skipped when it isn't set |
