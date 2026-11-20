# Release Strategy

> **Source of truth:** `.github/workflows/release.yml`, `deploy/release-tag.sh`, `deploy/hosted/deploy.sh`, `docker-compose.yml`, the `scripts` in the root `package.json`. Decisions: [stack.md § Deploys, Branch model](../engineering/stack.md).

A release is **done** only when CI on the tagged commit is green, its images are published, and the deploy has verified that every component is healthy and reports that commit. A tag or a set of images on its own is not a release.

Every command below is a script in the root `package.json`. Run them from the repo root.

| Script | Runs | Where |
|---|---|---|
| `pnpm release:tag <version>` | `deploy/release-tag.sh`: tags `origin/production` as `v<version>`, which starts `release.yml` | Anywhere with push access |
| `pnpm hosted:setup` | `deploy/hosted/install-launchd.sh`: loads the ngrok tunnel and nightly backup agents | Mac mini, once |
| `pnpm hosted:deploy <version>` | `deploy/hosted/deploy.sh`: pull, migrate, start, verify | Mac mini |
| `pnpm hosted:rollback` | `deploy.sh --rollback`: redeploys the previously verified version | Mac mini |
| `pnpm hosted:smoke [url]` | `deploy/smoke.sh` against the hosted stack: health plus a synthesized conversion | Mac mini |
| `pnpm hosted:status` / `hosted:logs` | `docker compose ps` / `logs -f` for the hosted stack | Mac mini |
| `pnpm hosted:backup` | `deploy/hosted/backup.sh`: database and saved-track archives now (launchd also runs it nightly) | Mac mini |

## Versioning

Semver, `X.Y.Z`, tag `vX.Y.Z`. Major: breaking changes for self-hosters (config, data, or a required migration step). Minor: new features. Patch: fixes only. The first release is `0.1.0`.

## Flow

1. **Scope.** Collect the issues merged to `develop` since the last tag. CI on `develop` must be green.
2. **Release PR.** Branch `releases/X.Y.Z` from `develop`. Add `releases/X.Y.Z/` (`metadata.md` with `released: false`, `issues.md`, `user-release-notes.md`, `internal-release-notes.md`). Open `[Release] X.Y.Z` into `production`. Merge after approval, **as a merge commit, never squashed**.
3. **Tag.** `pnpm release:tag X.Y.Z`. It refuses unless `releases/X.Y.Z/` is on `origin/production` and the tag is new.
4. **Build.** `release.yml` checks that the tag is on `production`, runs the full CI suite on that commit (including `compose-e2e`), builds native `linux/amd64` and `linux/arm64` images, and pushes `ghcr.io/wygarner/streusel-{web,api,worker}:X.Y.Z` and `:sha-<commit>`. If any step fails, nothing is published under the version tag. Follow it with `gh run watch $(gh run list --workflow release.yml --limit 1 --json databaseId --jq '.[0].databaseId')`.
5. **Deploy** (on the Mac mini): `git pull && pnpm hosted:deploy X.Y.Z`. The script pulls the images, runs migrations before the new code takes traffic, starts the stack, and fails unless web, API and worker all report `status: ok` and the tag's commit. Success ends with `deploy: vX.Y.Z live and verified`.
6. **Check.** `pnpm hosted:smoke`, then through the ngrok URL convert a short track and play it. Look for errors with `pnpm hosted:logs`.
7. **Sign off.** In a follow-up PR into `production` (merge commit), set `releases/X.Y.Z/metadata.md` to `released: true` and fill in `release-date`.

## Rollback

```sh
pnpm hosted:rollback
```

`deploy.sh` records the last verified version in `deploy/hosted/.deployed` and the one before it in `.deployed.previous`. Rollback is a deploy of that previous version, with the same verification. It does **not** undo migrations, which is why the migration rule below exists. The first release has nothing to roll back to: if it fails verification, stop the stack (`docker compose --env-file deploy/hosted/.env down`) and fix forward.

## Migration rule

Every migration must work with the image released before it, because rollback leaves the schema at its newer version.

- Add before you remove. Add a column or table in release N. Stop reading the old one in N. Drop it in N+1 at the earliest.
- Never rename a column or table the previous release reads. Add the new one, backfill it, and drop the old one later.
- New columns are nullable or have a default.
- Migrations run from the `migrate` one-off (`node dist/migrate-cli.js`) before `api` and `worker` restart. A failing migration stops the deploy before anything restarts.

## Backups and restore

The `local.streusel.backup` launchd agent runs `backup.sh` nightly at 03:30. It writes `BACKUP_DIR/streusel-YYYY-MM-DD.sql.gz` and `streusel-tracks-YYYY-MM-DD.tar.gz`, and keeps 14 days. `BACKUP_DIR` should be a folder Time Machine covers. The database dump holds job metadata and note events; the track archive holds names and Strudel code. Neither contains audio. `pnpm hosted:backup` takes both now. To restore the database:

```sh
C="docker compose --env-file deploy/hosted/.env"
$C stop api worker
gunzip -c "$BACKUP_DIR/streusel-YYYY-MM-DD.sql.gz" | $C exec -T postgres psql -U streusel -d streusel -v ON_ERROR_STOP=1 --single-transaction
$C start api worker
```

Restore into a fresh database volume (`$C down`, then remove the `streusel_pgdata` volume, then `$C up -d postgres`) when the existing schema is in the way.

Restore tracks while the API is stopped by extracting the tracks archive beside `TRACKS_HOST_DIR`, then start the API and verify `/health`. Preserve the archive's `library/`, `imports/` and `patterns/` structure and ensure uid 10001 can write all three folders.

## Hosted instance setup (once, on the Mac mini)

You need Homebrew, Node 24 with pnpm (`corepack enable`), and a clone of this repo that can reach GitHub (`deploy.sh` reads the tag from `origin`).

1. **Docker at login.** `brew install colima docker docker-compose`, then `brew services start colima`.
2. **Access to the private images.** In GitHub, go to Settings → Developer settings → Personal access tokens (classic) and create a token with only `read:packages`. Then:
   ```sh
   echo "<token>" | docker login ghcr.io -u wygarner --password-stdin
   ```
3. **Instance settings.** `cp deploy/hosted/.env.example deploy/hosted/.env`, then fill in:
   - `POSTGRES_PASSWORD`: `openssl rand -hex 24` (URL-safe characters only)
   - `NGROK_DOMAIN`: your free static dev domain, from the ngrok dashboard (Universal Gateway → Domains)
   - `BACKUP_DIR`: a folder Time Machine covers, e.g. `~/Backups/streusel` (use the full path)
4. **ngrok.**
   ```sh
   brew install ngrok
   ngrok config add-authtoken <authtoken from the ngrok dashboard>
   cp deploy/hosted/ngrok-policy.yml.example deploy/hosted/ngrok-policy.yml
   ```
   In `ngrok-policy.yml`, replace `you@example.com` with the Google address that may sign in. The file is git-ignored.
5. **Tunnel and backups.** `pnpm hosted:setup` loads the ngrok tunnel (starts at login and restarts if it exits) and the nightly backup. Logs go to `~/Library/Logs/streusel-ngrok.log` and `~/Library/Logs/streusel-backup.log`.
6. **First deploy.** Once `release.yml` has published the version: `git pull && pnpm hosted:deploy 0.1.0`.

## Verification checklist for the first hosted release (`0.1.0`)

Record each result in the sign-off PR before setting `released: true`.

- [ ] `pnpm hosted:deploy 0.1.0` ends with `deploy: v0.1.0 live and verified`.
- [ ] `pnpm hosted:smoke` passes.
- [ ] Save a Library track on the hosted Mac, restart the API, and confirm the track remains readable.
- [ ] `pnpm hosted:backup` creates the saved-track archive and it contains the Library track without any audio.
- [ ] **Patterns folder (#46):** after the first deploy that includes patterns, `TRACKS_HOST_DIR/patterns/` exists and is writable by uid 10001 (`pnpm hosted:smoke` covers the pattern round-trip), and the next backup archive includes it.
- [ ] **Tunnel body limit:** through the ngrok URL, upload a file of exactly `MAX_UPLOAD_MB` (50 MB) and one just over it. Expected: the first is accepted and the second gets the "too large" message. Record the result in [stack.md § Public URL / tunnel](../engineering/stack.md).
- [ ] **OAuth:** a private window gets the Google sign-in. The allowed account gets in. A second Google account gets 403.
- [ ] **Playback:** convert a short track, press Play, and hear it, in Chrome and in Safari. If Safari shows "Click to start audio" inside the player, note it in [player-sandbox.md § Starting audio](../engineering/player-sandbox.md).
- [ ] **Clean clone:** `git clone` into a new folder, `cp .env.example .env` (set the password), `pnpm stack:up`, then `pnpm smoke`.
