# Release Strategy

> **Source of truth:** `.github/workflows/release.yml`, `deploy/release-tag.sh`, `deploy/smoke.sh`, `docker-compose.yml`, the `scripts` in the root `package.json`. Decisions: [stack.md § Releases and upgrades, Branch model](../engineering/stack.md).

Streusel is localhost-only (#57): there is no hosted instance to deploy to. A release is a set of verified images that operators run on their own machines.

A release is **done** only when CI on the tagged commit is green, its images are published, and the published images have been run and verified: every component healthy and reporting that commit. A tag or a set of images on its own is not a release.

Every command below is a script in the root `package.json` or a plain `docker compose` command. Run them from the repo root.

| Command | Runs |
|---|---|
| `pnpm release:tag <version>` | `deploy/release-tag.sh`: tags `origin/production` as `v<version>`, which starts `release.yml` |
| `STREUSEL_TAG=<version> docker compose pull` / `up -d --wait --no-build` | Runs the published images for that version. `migrate` runs before `api` and `worker` start |
| `STREUSEL_TAG=<version> docker compose run --rm worker fetch-models` | Shows the Demucs terms, asks for confirmation, then downloads and verifies the model required by that version into the persistent local volume |
| `EXPECT_RELEASE=<sha> pnpm smoke` | `deploy/smoke.sh`: web, API and worker `/health` must report `ok` and that commit; then the AI status boolean, a track and pattern round-trip, and a synthesized conversion with the uploads volume left empty |
| `deploy/check-no-weights.sh <worker-image>` | Fails if an image contains a Demucs `*.th`/`*.ckpt` file or Hugging Face Demucs cache. Release CI runs it before pushing the worker image |
| `pnpm stack:logs` | Follow the logs |

## Versioning

Semver, `X.Y.Z`, tag `vX.Y.Z`. Major: breaking changes for self-hosters (config, data, or a required migration step). Minor: new features. Patch: fixes only. The first release is `0.1.0`.

## Flow

1. **Scope.** Collect the issues merged to `develop` since the last tag. CI on `develop` must be green.
2. **Release PR.** Branch `releases/X.Y.Z` from `develop`. Add `releases/X.Y.Z/` (`metadata.md` with `released: false`, `issues.md`, `user-release-notes.md`, `internal-release-notes.md`). Open `[Release] X.Y.Z` into `production`. Merge after approval, **as a merge commit, never squashed**.
3. **Tag.** `pnpm release:tag X.Y.Z`. It refuses unless `releases/X.Y.Z/` is on `origin/production` and the tag is new.
4. **Build.** `release.yml` checks that the tag is on `production`, runs the full CI suite on that commit (including `compose-e2e`), and builds native `linux/amd64` and `linux/arm64` images locally. Before any worker image is pushed, `deploy/check-no-weights.sh` proves it contains no Demucs weights. It then pushes the checked images as `ghcr.io/wygarner/streusel-{web,api,worker}:X.Y.Z` and `:sha-<commit>`. If any step fails, nothing is published under the version tag. Follow it with `gh run watch $(gh run list --workflow release.yml --limit 1 --json databaseId --jq '.[0].databaseId')`.
5. **Verify** the published images on a machine with the repo checked out at the tag and a `.env` (no AI key is needed):
   ```sh
   SHA=$(git rev-parse "vX.Y.Z^{commit}")
   export STREUSEL_TAG=X.Y.Z
   docker compose pull
   docker compose run --rm worker fetch-models
   docker compose up -d --wait --no-build
   EXPECT_RELEASE=$SHA pnpm smoke
   ```
   Smoke fails unless web, API and worker all report `status: ok` and `$SHA`. Then open `http://127.0.0.1:8080`, convert a short track and play it. Look for errors with `pnpm stack:logs`.
6. **Sign off.** In a follow-up PR into `production` (merge commit), record the verification and set `releases/X.Y.Z/metadata.md` to `released: true` with the `release-date`.

## Upgrading (operators)

Operators upgrade their own machine the same way: check out the tag, pull its images, run `STREUSEL_TAG=X.Y.Z docker compose run --rm worker fetch-models`, then start the stack with `STREUSEL_TAG=X.Y.Z docker compose up -d --wait --no-build`, optionally followed by `pnpm smoke`. If the existing checkpoint is still current, the fetch command exits immediately. If the release needs a different checkpoint, it shows the notice and asks before downloading it.

Release notes for the first version containing #76 must say: **After upgrading, audio conversion is off until you run `docker compose run --rm worker fetch-models` once.** Release notes also call out any `.env` change.

**Upgrading across #57 (localhost-only):** `OPERATOR_TOKEN` and the hosted scripts are gone; the API ignores a leftover `OPERATOR_TOKEN` and logs a warning. Add `ANTHROPIC_API_KEY` to `.env` to use Chat. Never put a tunnel or public proxy in front of Streusel: it has no authentication.

## Rollback

Run the previous version's images with that version's checkout and `.env`. First run `STREUSEL_TAG=<previous> docker compose run --rm worker fetch-models` in case that version requires a different checkpoint, then `STREUSEL_TAG=<previous> docker compose up -d --wait --no-build` and `EXPECT_RELEASE=<previous sha> pnpm smoke`. It does **not** undo migrations, which is why the migration rule below exists. Roll back the whole release (images, Compose file and `.env`) together: in particular, don't run a pre-#57 configuration with a post-#57 release or the other way round.

## Migration rule

Every migration must work with the image released before it, because rollback leaves the schema at its newer version.

- Add before you remove. Add a column or table in release N. Stop reading the old one in N. Drop it in N+1 at the earliest.
- Never rename a column or table the previous release reads. Add the new one, backfill it, and drop the old one later.
- New columns are nullable or have a default.
- Migrations run from the `migrate` one-off (`node dist/migrate-cli.js`) before `api` and `worker` restart. A failing migration stops the upgrade before anything restarts (`api` and `worker` depend on `migrate` completing).

## Backups and restore

Streusel runs no backup job: backups are the operator's responsibility. Two things hold state; neither contains audio.

- **Database** (`streusel_pgdata` volume: job metadata and note events):
  ```sh
  docker compose exec -T postgres pg_dump -U streusel streusel | gzip > streusel-$(date +%F).sql.gz
  ```
- **Saved tracks and patterns**: the `TRACKS_HOST_DIR` folder (`./tracks` by default). Copy or archive it like any other folder.

To restore the database:

```sh
docker compose stop api worker
gunzip -c streusel-YYYY-MM-DD.sql.gz | docker compose exec -T postgres psql -U streusel -d streusel -v ON_ERROR_STOP=1 --single-transaction
docker compose start api worker
```

Restore into a fresh database volume (`docker compose down`, then remove the `streusel_pgdata` volume, then `docker compose up -d postgres`) when the existing schema is in the way.

Restore tracks while the API is stopped by putting the folder back at `TRACKS_HOST_DIR`, then start the API and check `/health`. Keep the `library/`, `imports/` and `patterns/` structure and make sure uid 10001 can write all three folders.

## Release verification checklist

Record each result in the sign-off PR before setting `released: true`.

- [ ] `release.yml` is green for the tag, and `ghcr.io/wygarner/streusel-{web,api,worker}:X.Y.Z` exist for `linux/amd64` and `linux/arm64`.
- [ ] `deploy/check-no-weights.sh` passed for both published worker architectures before push.
- [ ] The operator fetch command completed (or reported that the required verified model was already set up).
- [ ] `EXPECT_RELEASE=<sha> pnpm smoke` passes against the published images.
- [ ] `docker compose ps` shows only `web` with a published port, on `127.0.0.1`.
- [ ] Save a Library track, restart the API, and confirm the track remains readable.
- [ ] **Playback:** convert a short track, press Play, and hear it, in Chrome and in Safari. If Safari shows "Click to start audio" inside the player, note it in [player-sandbox.md § Starting audio](../engineering/player-sandbox.md).
- [ ] **Clean clone:** `git clone` into a new folder, `cp .env.example .env` (set the password), `pnpm stack:up`, run `docker compose run --rm worker fetch-models`, then `pnpm smoke`.
