---
title: Deployable self-hosted stack and hosted release path
type: technical-improvement
issue: 9
status: awaiting-plan-approval
---

# Task brief: Deployable self-hosted stack and hosted release path

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Deployment and release](../../docs/product-docs/features/deployment-and-release/README.md)
- Issue: [#9](https://github.com/wygarner/streusel/issues/9)
- Contracts: [stack.md § Deploys, Hosting, Public URL / tunnel, Image architecture, Backup](../../docs/system-docs/engineering/stack.md), [architecture.md § No audio retention, § Auth](../../docs/system-docs/engineering/architecture.md), [job-queue.md § Upload deletion](../../docs/system-docs/engineering/job-queue.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)

## Summary

Package web, API, and worker as images. Add a root `docker-compose.yml` that runs the whole stack from a clean clone. Publish multi-arch images to GHCR from a version tag, gated on green CI. Deploy the hosted instance on the Mac mini with a pull-only `deploy.sh` that migrates, starts, and verifies every component's release SHA. Add ngrok OAuth and nightly `pg_dump`. No application behaviour changes.

## Subtasks (narrow → wide)

### 1. API image (`apps/api/Dockerfile`)

- Multi-stage: `node:24-slim` + corepack pnpm → `pnpm install --frozen-lockfile` → `pnpm --filter @streusel/api... build` → `pnpm deploy --filter @streusel/api --prod /out`. The runtime stage is `node:24-slim`, non-root uid 10001, `WORKDIR /app`, copies `/out`.
- `ARG RELEASE=dev` → `ENV RELEASE`, `STORAGE_DIR=/data`, `TRUST_PROXY=true`. `CMD ["node","dist/index.js"]`. The migration one-off runs `node dist/migrate-cli.js` from the same image.
- `HEALTHCHECK` with `node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"`.

### 2. Web image (`apps/web/Dockerfile`, `deploy/Caddyfile`)

- Build stage: pnpm build of `@streusel/web`. Runtime: `caddy:2-alpine` (pin the exact version) serving `/srv` (the Vite `dist`).
- Caddyfile:
  - `handle_path /api/*` → `reverse_proxy api:3000` (prefix stripped, same as #7's Vite proxy).
  - `request_body` `max_size` = `{$MAX_UPLOAD_MB}MB` + 1MB of multipart overhead, so oversize uploads are rejected at the edge and the API still returns `too_large` for anything inside the limit.
  - `trusted_proxies static private_ranges`, so the ngrok agent's `X-Forwarded-For` reaches the API's rate limiter.
  - `/health` → `respond` `{"status":"ok","service":"web","release":"{$RELEASE}"}` with `Content-Type: application/json`.
  - Headers: the CSP from `player-sandbox.md` on `/player.html` and the parent CSP on everything else (matching #7's meta tags), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
  - **No `log` directive**, so there is no access log (headers can hold `x-operator-token`).
- `ARG RELEASE` → `ENV RELEASE`. `HEALTHCHECK` uses `wget -qO- http://127.0.0.1/health`.
- If #7 hasn't merged when this is implemented, the image serves today's placeholder app. The Caddy CSP for `/player.html` is still added and gets checked again when #7 lands.

### 3. Worker images

- CPU: the existing `workers/convert/Dockerfile` is unchanged apart from a `HEALTHCHECK CMD ["python","-m","streusel_convert","health"]`.
- CUDA: `workers/convert/Dockerfile.cuda`, a stub that fails the build with a clear "not yet supported" message. It is documented and **not** built by `release.yml` (issue says "later; stubbed").

### 4. Compose (`docker-compose.yml` at the repo root, `.env.example`)

- Services and images: `ghcr.io/wygarner/streusel-{web,api,worker}:${STREUSEL_TAG:-local}`, each with a `build:` section, so `docker compose up --build` works from a clean clone:
  - `postgres`: `postgres:16-alpine`, volume `pgdata`, `pg_isready` healthcheck, no published port.
  - `migrate`: api image, `command: ["node","dist/migrate-cli.js"]`, `restart: "no"`, depends on postgres `service_healthy`.
  - `api`: depends on migrate `service_completed_successfully`. Volume `uploads:/data`. Env from `.env`.
  - `worker`: depends on migrate `service_completed_successfully`. Volume `uploads:/data`.
  - `web`: depends on api `service_healthy`. Port `127.0.0.1:${STREUSEL_PORT:-8080}:80`, loopback only, so the LAN doesn't get an unauthenticated port.
- **Only `api` and `worker` mount `uploads`.** `web` and `postgres` get no mount (acceptance criterion 5).
- `.env.example`: `POSTGRES_PASSWORD` (required, no default: compose fails with a clear `${POSTGRES_PASSWORD:?…}` message), `STREUSEL_TAG`, `STREUSEL_PORT`, and the operator settings from `configuration-and-secrets.md` with their defaults. `DATABASE_URL` is assembled in compose from `POSTGRES_PASSWORD`. `.env` is already git-ignored. Check that the root `.gitignore` covers it.
- Remove `deploy/compose.dev.yml`'s "issue #9" placeholder comment. Keep the file for TS/Python dev against a local Postgres.

### 5. Smoke test (`deploy/smoke.sh`)

- `deploy/smoke.sh <base-url>`:
  1. `GET /health` and `/api/health` are `ok`
  2. Generate a 20-second synthesized WAV with the worker image's ffmpeg (`docker compose run --rm --entrypoint ffmpeg worker -f lavfi -i "sine=frequency=110:duration=20" …`) into a temp file outside the repo
  3. `POST /api/jobs`
  4. Poll until `succeeded` (10-minute timeout)
  5. Assert `result.notes` is non-empty and `/api/jobs/:id` reports no `upload_key`. The upload has gone from the `uploads` volume (`docker compose exec api ls /data/uploads` is empty)
  6. Delete the temp WAV.
- Sends `x-operator-token` when `OPERATOR_TOKEN` is set in the environment. Prints only job ID, status, and timings.

### 6. CI changes (`.github/workflows/ci.yml`)

- Add a `workflow_call` trigger so `release.yml` can reuse the full suite on the tag commit.
- New `compose-e2e` job, run when `deploy/**`, any `Dockerfile`, `docker-compose.yml`, or `.env.example` changes, and on `workflow_call`: `docker compose up -d --build --wait` with a throwaway `POSTGRES_PASSWORD` → `deploy/smoke.sh http://127.0.0.1:8080` → `docker compose config --format json | jq` assertion that `uploads` is mounted only by `api` and `worker` → `docker compose down -v`.

### 7. Release workflow (`.github/workflows/release.yml`)

- Trigger: push of tag `v*.*.*`.
- Job `gate`: fail unless the tagged commit is an ancestor of `origin/production` (`git merge-base --is-ancestor`).
- Job `ci`: `uses: ./.github/workflows/ci.yml` (the full suite including `compose-e2e`), `needs: gate`.
- Job `build` (`needs: ci`), matrix `{image: web|api|worker} × {arch: amd64 on ubuntu-latest, arm64 on ubuntu-24.04-arm}`: native `docker buildx build` with `--build-arg RELEASE=${{ github.sha }}`, OCI labels (`org.opencontainers.image.revision`, `.version`, `.source`), and push by digest.
- Job `manifest`: `docker buildx imagetools create` for `ghcr.io/wygarner/streusel-<image>:<version>` and `:sha-<full sha>`. No `latest`.
- `permissions: contents: read, packages: write`.
- **Risk:** GitHub-hosted arm64 runners may not be available to this private repo on its plan. If they aren't, the fallback is QEMU on `ubuntu-latest` for arm64. Web and API are fine under QEMU. The worker's model warm-up under emulation may be very slow; if it exceeds the job timeout, ship worker arm64 in a follow-up and say so in the release notes. Do not drop arm64 silently.

### 8. Hosted deploy (`deploy/hosted/`)

- `compose.hosted.yml`: an override with `pull_policy: always`, no `build:`, `restart: unless-stopped`, and the env file `deploy/hosted/.env` (git-ignored; holds `POSTGRES_PASSWORD`, `STREUSEL_PORT`, `NGROK_DOMAIN`, `BACKUP_DIR`).
- `deploy.sh <version>` (`set -euo pipefail`):
  1. Resolve the expected SHA with `git ls-remote --tags origin "refs/tags/v<version>^{}"`, falling back to the non-peeled tag. Fail if it is missing.
  2. `STREUSEL_TAG=<version> docker compose -f docker-compose.yml -f deploy/hosted/compose.hosted.yml pull`
  3. `… run --rm migrate` (migrations run before the new api/worker take traffic)
  4. `… up -d --wait --remove-orphans`
  5. Verify that `web /health`, `api /health` (through `http://127.0.0.1:$STREUSEL_PORT/api/health`), and `worker health` (`compose exec worker python -m streusel_convert health`) each report `status: ok` and `release == expected SHA`. On any mismatch, exit non-zero and print which component failed (no automatic rollback).
  6. On success, write the version to `deploy/hosted/.deployed` (git-ignored) and keep the previous one in `.deployed.previous`.
- Rollback: `deploy.sh "$(cat deploy/hosted/.deployed.previous)"`. Because of the migration rule below, this is safe.
- `ngrok-policy.yml.example`: an `on_http_request` rule with the `oauth` action (provider `google`), then `deny` (403) when `actions.ngrok.oauth.identity.email` is not the allowed address. The example uses `you@example.com`. The real file is already in `.dockerignore`. Add it to `.gitignore` too.
- `launchd/solutions.streusel.ngrok.plist.template` and `launchd/solutions.streusel.backup.plist.template`, plus `install-launchd.sh`, which fills in paths and the domain from `deploy/hosted/.env` into `~/Library/LaunchAgents/` and runs `launchctl bootstrap`. ngrok: `ngrok http 127.0.0.1:$STREUSEL_PORT --url $NGROK_DOMAIN --traffic-policy-file deploy/hosted/ngrok-policy.yml`, `KeepAlive` true. Backup: daily at 03:30.
- `backup.sh`: `docker compose exec -T postgres pg_dump -U streusel streusel | gzip > "$BACKUP_DIR/streusel-$(date +%F).sql.gz"`. Prune files older than 14 days. Exit non-zero on failure (launchd logs to `~/Library/Logs/streusel-backup.log`). The dumps contain job metadata and note events only; there is no audio and no filename column.
- Colima: document `brew services start colima` so Docker is up at login.

### 9. Manual verification on the Mac (Wyatt; record results in the PR)

- **Tunnel body limit:** upload a `MAX_UPLOAD_MB`-sized (50 MB) and a just-over file through the ngrok URL. Record the measured behaviour in stack.md § Public URL / tunnel, replacing "**Verify:**". If ngrok's limit is lower, record the number and recommend a `MAX_UPLOAD_MB` for the hosted `.env`. Changing the default is a product call.
- **OAuth:** the ngrok URL in a private window asks for Google sign-in. The allowed account gets in. A second Google account gets 403.
- **Clean clone:** `git clone` → `cp .env.example .env` (set the password) → `docker compose up --build` → `deploy/smoke.sh http://127.0.0.1:8080` passes.

### 10. Docs

- New `docs/system-docs/engineering/developer-setup.md`: prerequisites (Node 24, pnpm, uv, Docker/Colima), dev Postgres, running each package, running the full stack, and targeted test commands.
- New `docs/system-docs/operations/release-strategy.md`: semver policy; flow `develop` → release PR into `production` (merge commit, never squash) → tag `vX.Y.Z` on the production merge commit → `release.yml` green → `deploy.sh X.Y.Z` → verified → `releases/X.Y.Z/` notes marked released. Also covers rollback, the **migration rule** (every migration must work with the previous image: expand, then contract over two releases; never drop or rename a column the prior release reads), backup restore steps, and the tunnel body-limit result.
- Update `configuration-and-secrets.md` (compose `.env` variables, `STREUSEL_TAG`, `STREUSEL_PORT`, the GHCR pull token on the Mac as a hosted secret, `NGROK_DOMAIN`, `BACKUP_DIR`), `stack.md` (the tunnel limit, Dockerfile locations), and `README.md` (replace "Nothing runnable yet" with a quick start).

## Files likely to change

`apps/api/Dockerfile`, `apps/web/Dockerfile`, `deploy/Caddyfile`, `deploy/smoke.sh`, `deploy/hosted/**`, `workers/convert/Dockerfile{,.cuda}`, `docker-compose.yml`, `.env.example`, `.gitignore`, `.github/workflows/{ci.yml,release.yml}`, `docs/system-docs/{engineering/developer-setup.md,engineering/stack.md,operations/release-strategy.md,security/configuration-and-secrets.md}`, `README.md`.

## Contracts that must not change

- API, worker, and job contracts and every health response shape (`HealthResponse`).
- No audio retention: only api and worker mount `uploads`. No upload is ever copied into an image, backup, CI artifact, or log. The `.part` → rename flow and both sweeps are unchanged.
- The operator gate still works: compose passes `OPERATOR_TOKEN` through, and `smoke.sh` supports it.
- No secrets in the repo or images. `.dockerignore` already excludes `.env*` and the ngrok policy.

## Success criteria

Product doc acceptance criteria 1–7, checked by the `compose-e2e` job, `release.yml` producing both architectures with version and SHA tags, `deploy.sh` verification output, and the manual OAuth, tunnel-limit, and clean-clone checks recorded in the PR. The first `0.1.0` release itself is a separate **Release** phase run after this merges (see the sequencing note below).

## Database migration

None in this task. It wires up the existing `migrate-cli` as a one-off that runs before traffic. `release-strategy.md` records the backward-compatibility rule for future migrations.

## Logging and alerting

- No new application log statements.
- `deploy.sh`, `smoke.sh`, and `backup.sh` print only the version, SHA, component name, status, job ID, and timings. They never print `.env` contents, tokens, the policy file, or the database URL. `set -x` is forbidden in these scripts.
- Caddy has access logging off. ngrok's own request inspection stays on the Mac.
- Failures: `deploy.sh` exits non-zero naming the component. `backup.sh` exits non-zero into the launchd log. No alerting (stack.md § Alert routing: none for now).

## Sequencing note

This task can be built and merged before #7. The `0.1.0` release should be cut only after #6 and #7 have merged, so that "proves the complete stack" includes the real web app and the hosted manual playback check from #7.

## Branches and PRs

| Purpose | Branch | PR target | Status |
|---|---|---|---|
| Task brief (this doc) | `docs/9-deployment-release-task-brief` | `develop` | Open, awaiting approval |
| Implementation | `technical-improvement/9-deployment-release` (re-cut from `develop`; the product-brief branch of this name is already merged) | `develop`, `Closes #9` | Not started |
