# Release Strategy

> **Source of truth:** `.github/workflows/release.yml`, `deploy/hosted/deploy.sh`, `docker-compose.yml`. Decisions: [stack.md § Deploys, Branch model](../engineering/stack.md).

A release is **done** only when CI on the tagged commit is green, its images are published, and `deploy/hosted/deploy.sh` has verified that every component is healthy and reports that commit. A tag or a set of images on its own is not a release.

## Versioning

Semver, `X.Y.Z`, tag `vX.Y.Z`. Major: breaking changes for self-hosters (config, data, or a required migration step). Minor: new features. Patch: fixes only. The first release is `0.1.0`.

## Flow

1. **Scope.** Collect the issues merged to `develop` since the last tag. CI on `develop` must be green.
2. **Release PR.** Open a PR from `develop` into `production` titled `[Release] X.Y.Z`. Add `releases/X.Y.Z/` to it (scope, user notes, internal notes, `released: false`). Merge after approval, **as a merge commit, never squashed**.
3. **Tag.** Tag the production merge commit: `git tag -a vX.Y.Z -m "X.Y.Z" origin/production && git push origin vX.Y.Z`.
4. **Build.** `release.yml` checks that the tag is on `production`, runs the full CI suite on that commit (including `compose-e2e`), builds native `linux/amd64` and `linux/arm64` images, and pushes `ghcr.io/wygarner/streusel-{web,api,worker}:X.Y.Z` and `:sha-<commit>`. If any step fails, nothing is tagged on GHCR.
5. **Deploy** (on the Mac): `git fetch --tags && deploy/hosted/deploy.sh X.Y.Z`. The script pulls the images, runs migrations before the new code takes traffic, starts the stack, and fails unless web, API and worker all report `status: ok` and the tag's commit.
6. **Check.** Through the ngrok URL, convert a short track and play it. Look at the logs for errors (`docker compose logs --since 10m`).
7. **Sign off.** In a follow-up PR into `production` (merge commit), set `releases/X.Y.Z/metadata.md` to `released: true` and fill in `release-date`.

## Rollback

```sh
deploy/hosted/deploy.sh "$(cat deploy/hosted/.deployed.previous)"
```

`deploy.sh` records the last verified version in `deploy/hosted/.deployed` and the one before it in `.deployed.previous`. Rollback is just a deploy of the previous tag, with the same verification. It does **not** undo migrations, which is why the migration rule below exists.

## Migration rule

Every migration must work with the image released before it, because rollback leaves the schema at its newer version.

- Add before you remove. Add a column or table in release N. Stop reading the old one in N. Drop it in N+1 at the earliest.
- Never rename a column or table the previous release reads. Add the new one, backfill it, and drop the old one later.
- New columns are nullable or have a default.
- Migrations run from the `migrate` one-off (`node dist/migrate-cli.js`) before `api` and `worker` restart. A failing migration stops the deploy before anything restarts.

## Backups and restore

`local.streusel.backup` (launchd) writes `BACKUP_DIR/streusel-YYYY-MM-DD.sql.gz` nightly and keeps 14 days. `BACKUP_DIR` should be a folder Time Machine covers. The dumps hold job metadata and note events only, never audio or filenames. To restore:

```sh
C="docker compose --env-file deploy/hosted/.env"
$C stop api worker
gunzip -c "$BACKUP_DIR/streusel-YYYY-MM-DD.sql.gz" | $C exec -T postgres psql -U streusel -d streusel -v ON_ERROR_STOP=1 --single-transaction
$C start api worker
```

Restore into a fresh database volume (`$C down`, then remove the `streusel_pgdata` volume, then `$C up -d postgres`) when the existing schema is in the way.

## Hosted instance setup (once)

1. Colima running at login (`brew services start colima`).
2. `docker login ghcr.io` with a classic token that has only `read:packages` (the images are private while the repo is).
3. `cp deploy/hosted/.env.example deploy/hosted/.env` and fill it in.
4. `cp deploy/hosted/ngrok-policy.yml.example deploy/hosted/ngrok-policy.yml` and set your Google address. `ngrok config add-authtoken <token>`.
5. `deploy/hosted/install-launchd.sh` loads the ngrok tunnel and the nightly backup.
6. Run the first deploy: `deploy/hosted/deploy.sh 0.1.0`.

## Verification checklist for the first hosted release (`0.1.0`)

Record each result in the release notes.

- [ ] Tunnel request-body limit: upload a file of exactly `MAX_UPLOAD_MB` and one just over it through the ngrok URL. Record the outcome in [stack.md § Public URL / tunnel](../engineering/stack.md).
- [ ] OAuth: a private window gets the Google sign-in. The allowed account gets in. A second Google account gets 403.
- [ ] Clean clone: `git clone`, `cp .env.example .env`, `docker compose up --build`, then `deploy/smoke.sh http://127.0.0.1:8080` passes.
- [ ] `deploy.sh 0.1.0` reports all three components verified.
