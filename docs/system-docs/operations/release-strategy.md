# Release Strategy

> **Source of truth:** `.github/workflows/release.yml`, `deploy/release-tag.sh`, `deploy/smoke.sh`, `docker-compose.yml`, the `scripts` in the root `package.json`. Decisions: [stack.md § Releases and upgrades, Branch model](../engineering/stack.md).

Streusel is localhost-only (#57): there is no hosted instance to deploy to. A release is a tagged commit whose images have been verified. Operators run those images, or build the same commit, on their own machines ([Getting a version](#getting-a-version)).

A release is **done** only when CI on the tagged commit is green, its images are published, and the published images have been run and verified: every component healthy and reporting that commit. A tag or a set of images on its own is not a release.

Every command below is a script in the root `package.json` or a plain `docker compose` command. Run them from the repo root.

| Command | Runs |
|---|---|
| `pnpm release:tag <version>` | `deploy/release-tag.sh`: tags `origin/production` as `v<version>`, which starts `release.yml` |
| `STREUSEL_TAG=<version> docker compose pull` / `up -d --wait --no-build` | Runs the published images for that version (private: needs access, see [Getting a version](#getting-a-version)). `migrate` runs before `api` and `worker` start |
| `STREUSEL_TAG=<version> docker compose run --rm worker fetch-models` | Shows the Demucs terms, asks for confirmation, then downloads and verifies the model required by that version into the persistent local volume |
| `EXPECT_RELEASE=<sha> pnpm smoke` | `deploy/smoke.sh`: web, API and worker `/health` must report `ok` and that commit; then the AI status boolean, a track and pattern round-trip, and a synthesized conversion with the uploads volume left empty |
| `deploy/check-no-weights.sh <worker-image>` | Fails if an image contains a Demucs `*.th`/`*.ckpt` file or Hugging Face Demucs cache. Release CI runs it before pushing the worker image |
| `pnpm stack:logs` | Follow the logs |

## Versioning

Semver, `X.Y.Z`, tag `vX.Y.Z`. Major: breaking changes for self-hosters (config, data, or a required migration step). Minor: new features. Patch: fixes only. **Before 1.0.0, a minor version may also contain breaking changes for self-hosters**, which its release notes list. The first release is `0.1.0`.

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

## Getting a version

The container images on GHCR are **private** (#149): a package's visibility covers all its versions, and the `v0.1.x` worker images contain Demucs weights. There are two ways to run a release. Both report the release commit, so from 0.2.0 `EXPECT_RELEASE` works with either (0.1.x smoke ignores it).

| Who | How, with the tag checked out |
|---|---|
| Anyone | **Build it:** leave `STREUSEL_TAG=local`, then `RELEASE=$(git rev-parse HEAD) pnpm stack:up` |
| People given access to the images | **Pull it:** `docker login ghcr.io` with a `read:packages` token, then `STREUSEL_TAG=X.Y.Z docker compose pull` and `STREUSEL_TAG=X.Y.Z docker compose up -d --wait --no-build` |

After either, the first time and whenever the model changes: `docker compose run --rm worker fetch-models` (with the same `STREUSEL_TAG`). If the existing checkpoint is still current, it exits immediately. Otherwise it shows the notice and asks before downloading.

## Upgrading (operators)

1. **Back up first:** dump the database ([Backups and restore](#backups-and-restore)), see `PostgreSQL database dump complete`, and note the file name. If the new version adds a migration, that dump is the only way back.
2. Check out the new tag, and apply any `.env` change from its release notes.
3. Build or pull it ([Getting a version](#getting-a-version)). `migrate` runs before `api` and `worker` start.
4. Run `fetch-models`, and optionally `EXPECT_RELEASE=$(git rev-parse HEAD) pnpm smoke`.

Release notes for the first version containing #76 must say: **After upgrading, audio conversion is off until you run `docker compose run --rm worker fetch-models` once.** Release notes also call out any `.env` change and whether the version adds a migration.

**Upgrading across #57 (localhost-only):** `OPERATOR_TOKEN` and the hosted scripts are gone; the API ignores a leftover `OPERATOR_TOKEN` and logs a warning. Add `ANTHROPIC_API_KEY` to `.env` to use Chat. Never put a tunnel or public proxy in front of Streusel: it has no authentication.

## Rollback

Roll back the whole release (checkout, images and `.env`) together. In particular, don't run a pre-#57 configuration with a post-#57 release or the other way round.

First see whether the newer version added a migration: `git diff --stat v<previous> v<current> -- apps/api/src/migrations`.

**No new migration:** check out the previous tag, restore its `.env`, build or pull it ([Getting a version](#getting-a-version)), run `fetch-models`, then `EXPECT_RELEASE=<previous sha> pnpm smoke`.

**New migration:** the previous version won't start on the upgraded database. Its `migrate` step fails because it doesn't have the newer migration, so `api` and `worker` never start. Restore the dump taken before the upgrade:

1. Dump the current database too, in case you need to go forward again ([Backups and restore](#backups-and-restore)). Each dump gets its own file name, so this doesn't replace the pre-upgrade dump.
2. Check the pre-upgrade dump. **Stop if this doesn't print `PostgreSQL database dump complete`:** the next step deletes the database.
   ```sh
   DUMP=~/streusel-backups/streusel-YYYYMMDD-HHMMSS.sql.gz   # the one taken before the upgrade
   gunzip -c "$DUMP" | tail -n 5 | grep 'PostgreSQL database dump complete'
   ```
3. Run `docker compose down`, check out the previous tag, and restore its `.env`.
4. Replace the database with the pre-upgrade dump:
   ```sh
   docker volume rm streusel_pgdata
   docker compose up -d --wait postgres
   (set -o pipefail; gunzip -c "$DUMP" | docker compose exec -T postgres psql -q -U streusel -d streusel -v ON_ERROR_STOP=1 --single-transaction > /dev/null) && echo restored
   ```
5. Once it prints `restored`, build or pull the previous version ([Getting a version](#getting-a-version)), run `fetch-models` if that version has it, and run smoke.

Conversion jobs created since the upgrade are lost. Saved tracks and patterns are files outside the database and aren't touched.

**Don't roll back to 0.1.x** unless you have to: it predates localhost-only operation (#57), and its worker images contain Demucs weights (#76).

## Migration rule

Every migration must keep the schema compatible with the code released before it, so that old and new processes can overlap during an upgrade. This alone doesn't make rollback work: see [Rollback](#rollback).

- Add before you remove. Add a column or table in release N. Stop reading the old one in N. Drop it in N+1 at the earliest.
- Never rename a column or table the previous release reads. Add the new one, backfill it, and drop the old one later.
- New columns are nullable or have a default.
- Migrations run from the `migrate` one-off (`node dist/migrate-cli.js`) before `api` and `worker` restart. A failing migration stops the upgrade before anything restarts (`api` and `worker` depend on `migrate` completing).

## Backups and restore

Streusel runs no backup job: backups are the operator's responsibility. Two things hold state; neither contains audio.

- **Database** (`streusel_pgdata` volume: job metadata and note events). Dumps go outside the checkout, so they can't be committed or sent to an image build:
  ```sh
  (
    set -o pipefail; umask 077; mkdir -p ~/streusel-backups
    f=~/streusel-backups/streusel-$(date +%Y%m%d-%H%M%S).sql.gz
    docker compose exec -T postgres pg_dump -U streusel streusel | gzip > "$f" &&
      gunzip -c "$f" | tail -n 5 | grep 'PostgreSQL database dump complete' && echo "$f"
  )
  ```
  The dump is good only if this prints `PostgreSQL database dump complete` and the file name.
- **Saved tracks and patterns**: the `TRACKS_HOST_DIR` folder (`./tracks` by default). Copy or archive it like any other folder.

To restore the database into the version that is checked out, check the dump and replace the database as in steps 2 and 4 of [Rollback](#rollback), with `docker compose down` before step 4. Then start everything again (`docker compose up -d --wait`, adding `--no-build` if you run pulled images).

Restore tracks while the API is stopped by putting the folder back at `TRACKS_HOST_DIR`, then start the API and check `/health`. Keep the `library/`, `imports/` and `patterns/` structure and make sure uid 10001 can write all three folders.

## Release verification checklist

Record each result in the sign-off PR before setting `released: true`.

- [ ] `release.yml` is green for the tag, and `ghcr.io/wygarner/streusel-{web,api,worker}:X.Y.Z` exist for `linux/amd64` and `linux/arm64`.
- [ ] All `streusel-*` packages are private, before the tag and after the images are pushed, and an anonymous pull of the new version is refused.
- [ ] `deploy/check-no-weights.sh` passed for both published worker architectures before push.
- [ ] The operator fetch command completed (or reported that the required verified model was already set up).
- [ ] `EXPECT_RELEASE=<sha> pnpm smoke` passes against the published images.
- [ ] `docker compose ps` shows only `web` with a published port, on `127.0.0.1`.
- [ ] Save a Library track, restart the API, and confirm the track remains readable.
- [ ] **Playback:** convert a short track, press Play, and hear it, in Chrome and in Safari. If Safari shows "Click to start audio" inside the player, note it in [player-sandbox.md § Starting audio](../engineering/player-sandbox.md).
- [ ] **Clean clone:** `git clone` over HTTPS, signed out, into a new folder, check out the tag, `cp .env.example .env` (set the password), `pnpm stack:up`, run `docker compose run --rm worker fetch-models`, then `pnpm smoke`.
