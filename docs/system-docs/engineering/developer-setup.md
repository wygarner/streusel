# Developer Setup

> **Source of truth:** the `scripts` in the root `package.json`, `.nvmrc`, `.python-version`, `docker-compose.yml`, `deploy/compose.dev.yml`, `.github/workflows/ci.yml`.

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node | 24 (`.nvmrc`) | |
| pnpm | `packageManager` in `package.json` | `corepack enable` installs it |
| uv | current | Python worker. Python 3.12 is fetched by uv (`.python-version`) |
| Docker | Compose v2.24+ | macOS: OrbStack, Colima or Docker Desktop. OrbStack: `brew install --cask orbstack`, then `orbctl start`. Colima: `brew install colima docker docker-compose`, then `brew services start colima` so it starts at login |

The ML side of the worker (Demucs, Basic Pitch) runs only on Linux, inside the worker image. You can develop the rest of the worker natively on macOS.

## Run the whole stack (what self-hosters run)

```sh
cp .env.example .env              # set POSTGRES_PASSWORD (e.g. `openssl rand -hex 24`); ANTHROPIC_API_KEY for AI
orbctl start                      # OrbStack only: start Docker if it is not running (Colima: `colima start`)
pnpm stack:up                     # build and start everything; the first worker build takes a while (~3 GB)
docker compose run --rm worker fetch-models  # review the Demucs terms, then download and verify once
open http://127.0.0.1:8080
pnpm smoke                        # converts a synthesized fixture end to end
pnpm stack:logs                   # follow the logs
pnpm stack:down
```

If `pnpm stack:up` fails with `Cannot connect to the Docker daemon`, Docker is not running. With OrbStack, run `orbctl start` (or `open -a OrbStack`), check that `orbctl status` prints `Running`, and retry. With Colima, run `colima start`. With Docker Desktop, open the app.

`RELEASE=$(git rev-parse HEAD) pnpm stack:up` makes every `/health` report your commit. The fetched model persists in the named `models` volume across ordinary `down`/`up`. `docker compose down -v` deletes that volume along with the database and uploads, but not the bind-mounted `tracks/` folder.

Streusel is localhost-only and has no authentication (#57): never publish another port or put a tunnel or proxy in front of it.

Services: `web` (Caddy: static app, `/api/*` → API, the only published port, on loopback), `api`, `worker`, `postgres`, `migrate`, and the one-shot `tracks-init` and `models-init`. Only `api` and `worker` mount the `uploads` volume. Only `api` mounts `tracks/`; `tracks-init` creates `library/`, `imports/` and `patterns/` with ownership for uid 10001. `models-init` makes the persistent model volume writable by the worker's same uid. Files use mode `0644` and folders `0755`, so the host user can read them in Finder or an editor.

`TRACKS_HOST_DIR` can point compose at another host folder. Native API development uses the repo-root `tracks/` through `apps/api/.env.example`. To reset saved tracks and patterns intentionally, stop the API and run `rm -rf tracks`; the next startup recreates the section folders.

## Develop a package

Web app only (UI, editor, player and AI; conversion needs the API, see below):

```sh
pnpm install
pnpm dev:web                                       # builds the web app's workspace deps, then Vite on :5173
```

Everything:

```sh
pnpm install
pnpm dev:db                                        # Postgres on 127.0.0.1:54320
pnpm build                                         # shared packages first
pnpm migrate
export ANTHROPIC_API_KEY=…                          # optional, for AI; the API reads only its environment
pnpm --filter @streusel/api start                  # runs dist/ on 127.0.0.1:3000: rebuild after changes
pnpm --filter @streusel/web dev                    # Vite on :5173; proxies /api to :3000
```

Worker (queue, storage and contract code; the ML code runs in the image):

```sh
cd workers/convert && uv sync && uv run pytest -q
```

For native conversion work, set `MODELS_DIR=../../models` and run `uv run python -m streusel_convert fetch-models` from `workers/convert` first. Scripted setups must pass `--accept-terms`; without a TTY or that flag, nothing downloads.

## Tests

Run only what you touched. CI runs the full suites.

```sh
pnpm --filter <package> test                       # e.g. @streusel/pattern-gen
pnpm --filter @streusel/api test:int               # needs the dev Postgres
pnpm test:e2e                                      # builds the web app, then Playwright (Chromium)
pnpm prompts:eval --dry-run                        # AI eval harness on the fixtures' reference outputs
cd workers/convert && uv run pytest -q tests/test_storage.py
pnpm lint && pnpm typecheck
```

`pnpm schema` regenerates the worker's result schema from the shared types (CI fails on drift). First Playwright run: `pnpm --filter @streusel/web exec playwright install chromium`.

## Releasing

`pnpm release:tag` and release verification (`EXPECT_RELEASE=<sha> pnpm smoke`): see [release-strategy.md](../operations/release-strategy.md).

## Patched dependencies

`patches/` holds `pnpm patch` fixes that `pnpm install` applies. Each patch is explained in the README of the package that needs it.
