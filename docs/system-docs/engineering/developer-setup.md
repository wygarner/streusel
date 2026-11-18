# Developer Setup

> **Source of truth:** `package.json`, `.nvmrc`, `.python-version`, `docker-compose.yml`, `deploy/compose.dev.yml`, `.github/workflows/ci.yml`.

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node | 24 (`.nvmrc`) | |
| pnpm | `packageManager` in `package.json` | `corepack enable` installs it |
| uv | current | Python worker. Python 3.12 is fetched by uv (`.python-version`) |
| Docker | Compose v2.24+ | macOS: Colima or Docker Desktop. Colima: `brew install colima docker docker-compose`, then `brew services start colima` so it starts at login |

The ML side of the worker (Demucs, Basic Pitch) runs only on Linux, inside the worker image. You can develop the rest of the worker natively on macOS.

## Run the whole stack (what self-hosters run)

```sh
cp .env.example .env              # set POSTGRES_PASSWORD (e.g. `openssl rand -hex 24`)
docker compose up --build         # first build of the worker image takes a while (~3 GB, models baked in)
open http://127.0.0.1:8080
deploy/smoke.sh http://127.0.0.1:8080   # converts a synthesized fixture end to end
```

`RELEASE=$(git rev-parse HEAD) docker compose up --build` makes every `/health` report your commit. `docker compose down -v` deletes the database and uploads volumes.

Services: `web` (Caddy: static app, `/api/*` → API, the only published port, on loopback), `api`, `worker`, `postgres`, and `migrate` (runs once before `api` and `worker` start). Only `api` and `worker` mount the `uploads` volume.

## Develop a package

```sh
pnpm install
docker compose -f deploy/compose.dev.yml up -d     # Postgres on 127.0.0.1:54320
pnpm build                                         # shared packages first
pnpm --filter @streusel/api migrate
pnpm --filter @streusel/api start                  # runs dist/: rebuild after changes
pnpm --filter @streusel/web dev                    # Vite; proxies /api to :3000 once #7 lands
```

Worker (queue, storage and contract code; the ML code runs in the image):

```sh
cd workers/convert && uv sync && uv run pytest -q
```

## Tests

Run only what you touched. CI runs the full suites.

```sh
pnpm --filter <package> test                       # e.g. @streusel/pattern-gen
pnpm --filter @streusel/api test:int               # needs the dev Postgres
cd workers/convert && uv run pytest -q tests/test_storage.py
pnpm lint && pnpm typecheck
```

## Patched dependencies

`patches/` holds `pnpm patch` fixes that `pnpm install` applies. Each patch is explained in the README of the package that needs it.
