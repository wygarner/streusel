# Worker tests

| Marker | Needs | Run with |
|---|---|---|
| none | nothing | `uv run pytest` |
| `db` | Postgres at `DATABASE_URL`, migrated by the API | `docker compose -f deploy/compose.dev.yml up -d && pnpm --filter @streusel/api migrate`, then `uv run pytest` |
| `ml` | The ML extra (Linux only) | `docker build -f workers/convert/Dockerfile --target test -t streusel-worker-test .` from the repo root, then `docker run --rm streusel-worker-test` |

Test audio is synthesized in `fixtures.py`. Never add commercial recordings.
