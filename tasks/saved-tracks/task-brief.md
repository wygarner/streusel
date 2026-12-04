---
title: Saved tracks as .js files in Library and Imports, with conversion on Imports
type: new-feature
issue: 40
status: approved
---

# Task brief: Saved tracks

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Saved tracks](../../docs/product-docs/features/saved-tracks/README.md)
- Issue: [#40](https://github.com/wygarner/streusel/issues/40) (`new-feature`)
- Contracts:
  - [architecture.md](../../docs/system-docs/engineering/architecture.md): § No audio retention, § Observability, § Running untrusted code, § Out of scope
  - [job-queue.md](../../docs/system-docs/engineering/job-queue.md)
  - [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md)
  - [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)
  - [stack.md](../../docs/system-docs/engineering/stack.md): Fastify, Kysely, compose, backups
  - [release-strategy.md](../../docs/system-docs/operations/release-strategy.md)

## Summary

The API gains a small **tracks** resource backed by plain `.js` files under a new `TRACKS_DIR` (`library/` and `imports/`). By default this is `tracks/` at the repo root, bind-mounted into the API container only. The web app moves the conversion flow from Create to Imports. When a conversion finishes, the browser generates the code (as it does today) and saves it as an import. Create gains Save and New and a current-track indicator. Library and Imports list tracks with Open, Rename and Delete.

Unchanged: the worker, the queue lifecycle, upload handling, the player, the CSP, and AI-key handling.

## Engineering decisions recorded here

| # | Decision | Why |
|---|---|---|
| E1 | **Files are the database.** A track is `TRACKS_DIR/<section>/<name>.js`. The display name is the file name without `.js`, last-saved time is the file's mtime, and there is no metadata table. | It matches the product's "plain files in the project". Rename means renaming the file, and there's no index that can drift from what's on disk. |
| E2 | **The browser saves imports.** On `succeeded`, the client runs `generatePattern` (unchanged) and then calls `POST /tracks/imports { jobId, name, code }`. The API accepts it only if that job is `succeeded` and not already imported. | The code is already generated in the browser and the API doesn't need `pattern-gen`. The client still holds the code for the "save failed → open or download" fallback. This matches the product assumption that a track is saved only if the app is open. |
| E3 | **Import idempotency** uses a new nullable `jobs.imported_at` column. The API writes the file first, then runs `UPDATE jobs SET imported_at = now() WHERE id = ? AND status = 'succeeded' AND imported_at IS NULL`. If that matches no row, the API deletes the file it just wrote and returns `409 already_imported`. | A retried POST or a second tab never creates a duplicate import. Writing before marking means a crash leaves at worst a duplicate, never a lost import. |
| E4 | **Names are never in logs.** Fastify's default request logging (which logs `req.url`) is turned off. An `onResponse` hook logs one access line with `method`, the **route pattern** (`request.routeOptions.url`, for example `/tracks/:section/:name`), `statusCode`, `responseTime` and `reqId`. Filesystem errors log `errCode` (for example `ENOSPC`) only, never `err` or `err.message`, because both contain the path. | Track names appear in URLs and paths, and may name songs. The same treatment as filenames under architecture.md § Observability. |
| E5 | **Names are validated in shared code.** `TrackName` (zod) applies NFC normalization and a trim, then requires 1 to 100 characters with no `/ \ : * ? " < > \|`, no control characters, no leading `.`, and no trailing `.` or space. Uniqueness is **case-insensitive** within a section. | Names become file names on macOS (case-insensitive, and `:` is special there) and on Linux. Validation on both ends prevents path traversal. |
| E6 | **Generated names avoid `:`.** The client builds them from local time, for example `Import 2026-11-18 14.32`. The server makes a generated name unique by adding ` (2)`, ` (3)` and so on. The suggested name for a copy of an import is `<import name> edit`. | `:` is not allowed by E5. The product doc gives `14:32` only as an example. |
| E7 | **No-clobber writes.** New files are written as `.<uuid>.tmp` in the section folder, then `link(tmp, final)`. `EEXIST` means `409 name_taken`. Overwrite uses `rename(tmp, final)`. Rename is check-then-`rename` under a per-section in-process mutex (one API process). Temp files are removed on failure, and any older than 1 hour are removed at startup. | A crash never leaves a half-written track, and no write silently replaces another track. |
| E8 | **Imports are read-only on the server.** There is no route that writes an import's content. `PUT` on `imports` returns `405 read_only`. Rename and Delete work in both sections. | The product decision is enforced on the server, not just hidden in the UI. |
| E9 | **Listing is strict.** Only regular files (`lstat`, so symlinks are skipped) named `<valid TrackName>.js` are listed. Temp files and hidden files are skipped. Reads use the same rule, so a symlink or bad name returns `404`. | Hand-dropped symlinks can't read outside `TRACKS_DIR`. See P2 for the product note about hand-dropped files. |
| E10 | **Limits are constants, not switches.** `MAX_TRACK_BYTES = 256 KiB` (route `bodyLimit`, giving `413 too_large`) and `MAX_TRACKS_PER_SECTION = 2000` (`507 tracks_full`). They live in `packages/shared`. | Pattern code is small, and this is single-user local storage. No new operator switch is needed. |
| E11 | **TRACKS_DIR is a required dependency.** API `/health` returns `503 unavailable` (the existing contract) when `TRACKS_DIR/{library,imports}` doesn't exist or isn't writable, as it does when the database is unreachable. | Deploy verification and the compose healthcheck catch a broken mount before users do. |
| E12 | **Compose mounts the project folder.** `${TRACKS_HOST_DIR:-./tracks}:/tracks` on the **api service only**, and the API image sets `TRACKS_DIR=/tracks`. A one-shot `tracks-init` service (root, `busybox`) runs `mkdir -p` and `chown 10001:10001` on the two section folders before `api` starts. `tracks/` goes into `.gitignore` **and** `.dockerignore`. | Tracks live in the project, survive upgrades, and never enter a commit or an image. The API image runs as uid 10001 (it shares the uploads volume with the worker), so the folder must be writable by that user. |
| E13 | **Routes carry no track identity.** Opening a track never puts its name in the browser URL or history. Track state lives in the shell, like editor code. | It follows the #37 rule that routes carry no data, and keeps names out of history. |
| E14 | **Two PRs**, API first and then web, each cut from `develop` after the previous one merges. | Each PR stays reviewable. The API can ship before the UI because nothing calls it yet. |

## API contract (new, in `packages/shared/src/tracks.ts`)

| Route | Body | Success | Errors |
|---|---|---|---|
| `GET /tracks/:section` | none | `200 { tracks: TrackSummary[] }`, newest first | `400 bad_request` (unknown section), `503 tracks_unavailable` |
| `GET /tracks/:section/:name` | none | `200 Track` | `404 not_found` |
| `POST /tracks/library` | `{ name, code }` | `201 TrackSummary` | `400 invalid_name`/`bad_request`, `409 name_taken`, `413 too_large`, `507 tracks_full` |
| `PUT /tracks/library/:name` | `{ code }` | `200 TrackSummary` (overwrite) | `404 not_found`, `413 too_large` |
| `PUT /tracks/imports/:name` | any | none | `405 read_only` |
| `POST /tracks/imports` | `{ jobId, name, code }` | `201 TrackSummary` (name may get a suffix, see E6) | `404 not_found` (no such job), `409 not_ready` (job not succeeded), `409 already_imported`, `400 invalid_name`, `413`, `507` |
| `PATCH /tracks/:section/:name` | `{ name }` | `200 TrackSummary` | `404`, `409 name_taken`, `400 invalid_name` |
| `DELETE /tracks/:section/:name` | none | `204` | `404 not_found` |

- `TrackSection = 'library' | 'imports'`, `TrackSummary = { section, name, savedAt (ISO) }`, `Track = TrackSummary & { code }`.
- New `API_ERROR_CODES`: `invalid_name`, `name_taken`, `read_only`, `not_ready`, `already_imported`, `tracks_full`, `tracks_unavailable`. `too_large` already exists.
- `:name` is URL-encoded by the client and validated with `TrackName` on the server before any filesystem call.
- All routes sit behind the existing operator gate. They are **not** rate-limited, since the instance is single-user and gated.

## Subtasks (narrow → wide)

### PR 1: contracts, API, storage, compose (`new-feature/40-saved-tracks-api`)

**1. Shared contracts** (`packages/shared`)
- New `src/tracks.ts`: `TrackSection`, `TrackName` (E5), `TrackSummary`, `Track`, request bodies (`CreateLibraryTrack`, `UpdateTrack`, `CreateImportTrack`, `RenameTrack`), `ListTracksResponse`, `MAX_TRACK_BYTES`, `MAX_TRACKS_PER_SECTION`. Export it from `index.ts`.
- Add the new codes to `API_ERROR_CODES` in `src/api.ts`.
- Unit tests for `TrackName`: traversal (`..`, `a/b`, `\`), control characters, `:`, leading `.`, a trailing space or dot, the length limits, NFC (a decomposed `é` equals the composed one), and `.js` handled correctly in a name like `beat.js`.
- Run `pnpm schema` if the generated JSON Schema covers `api.ts`, and commit any change. CI checks for drift.

**2. Migration** (`apps/api/src/migrations/0002_job_imported_at.ts`, registered in `migrations/index.ts`)
- `ALTER TABLE jobs ADD COLUMN imported_at timestamptz NULL`. It is additive and nullable with no default rewrite, so old code ignores it and a rollback leaves it in place harmlessly.
- `down`: drop the column. Kysely needs it, but it is never used in a rollback (see Migration plan).
- `db.ts` `JobRow`: add `imported_at: Date | null`. `repo.ts`: add `markImported(jobId): Promise<'ok' | 'not_found' | 'not_ready' | 'already'>` as the single conditional `UPDATE … RETURNING` from E3, plus a lookup that tells `not_found` apart from `not_ready`. `MemoryJobsRepo` in `test-helpers.ts` gets the same method.

**3. Track storage** (`apps/api/src/tracks/storage.ts`)
- A `TrackStorage` interface with an `FsTrackStorage(root)` implementation, following the `UploadStorage` pattern: `list`, `read`, `create` (no-clobber, case-insensitive check, count limit), `overwrite`, `rename`, `delete`, `ensureReady()` (mkdir and `access(W_OK)`), and `cleanTemp()`.
- Paths are built only from `TrackSection` plus a validated `TrackName` + `.js`. Assert that the resolved path's parent is exactly the section folder (defense in depth).
- Modes: folders `0o755`, files `0o644`, so the host user can read the files in Finder or an editor.

**4. Routes and server wiring** (`apps/api/src/tracks/routes.ts`, `server.ts`, `config.ts`, `index.ts`)
- `config.ts`: add `tracksDir` from `TRACKS_DIR` (default `./tracks`). `apps/api/.env.example`: `TRACKS_DIR=../../tracks`, so `pnpm --filter @streusel/api start` writes to the repo-root `tracks/`.
- `buildServer` deps gain `tracks: TrackStorage`. Register `trackRoutes` with `bodyLimit: MAX_TRACK_BYTES` (plus some room for the JSON wrapper).
- E4 logging change: `disableRequestLogging: true` plus the `onResponse` access line. Check that existing job logs keep `jobId` (they use `request.log.child`).
- `/health`: also call `tracks.ensureReady()` (E11). `index.ts`: call `ensureReady()` and `cleanTemp()` at startup. A failure logs `error` with `{ errCode }` and keeps the process running, so `/health` reports it.
- Map filesystem errors: `ENOSPC`, `EACCES`, `EROFS`, `EIO` → `503 tracks_unavailable`, logged at `error` with `{ action, section, errCode }`.

**5. Container, compose and hosted ops**
- `apps/api/Dockerfile`: `mkdir -p /tracks && chown api /tracks` and `ENV TRACKS_DIR=/tracks`.
- `docker-compose.yml`: add the `tracks-init` service and the bind mount on `api` only (E12). `api` depends on `tracks-init` with `service_completed_successfully`. The worker and web services do **not** mount it.
- `.gitignore` and `.dockerignore`: add `tracks/`.
- `deploy/hosted/backup.sh`: also run `tar czf "$BACKUP_DIR/streusel-tracks-$(date +%F).tar.gz" -C <repo> tracks`, through a `.partial` file and `mv`, with the same 14-day pruning. Log only the byte count.
- **Spike, must pass before PR 1 leaves draft:** run `pnpm stack:up` + `pnpm smoke` on (a) the CI Linux runner, (b) Colima on the hosted Mac, and (c) a clean clone. Each must show the API `/health` reporting `ok` and a create/read/delete round-trip that works, with the files readable by the host user. If `chown` from `tracks-init` misbehaves on Colima's mount, record the fallback that works (for example `chmod 0777` on the section folders only for Colima) in developer-setup.md and the PR.
- `deploy/smoke.sh`: add a track round-trip: create `smoke <timestamp>` in Library, read it, rename it, delete it, and verify the list no longer has it. It must clean up even on failure (`trap`).

**6. Docs in PR 1**
- `architecture.md`:
  - § Principles: add a **Saved tracks** row covering files under `TRACKS_DIR`, explicit user saves plus auto-saved conversions, imports read-only, and names never logged.
  - § Out of scope: remove "saved patterns on the server".
  - Tenant isolation stays "not applicable": the instance has one trust level.
- `stack.md`: describe the `TRACKS_DIR` bind mount in the Hosting row, add tracks to the Backup row, and add a repository-layout line for `tracks/`.
- `job-queue.md`: describe `imported_at` (column table) and say the API writes it.
- `configuration-and-secrets.md`: document `TRACKS_DIR` (API) and `TRACKS_HOST_DIR` (compose). Restate that track names are user content: not secret, but never logged.
- `developer-setup.md`: the `tracks/` folder, the permissions note, and the reset command (`rm -rf tracks`).
- `release-strategy.md` checklist: verify saving on the hosted Mac, and that the backup tarball appears.

### PR 2: web client (`new-feature/40-saved-tracks-web`, `Closes #40`)

**7. Tracks API client** (`apps/web/src/api/tracks.ts`)
- One typed function per route, using the existing `request()` (operator token, ngrok header, schema validation). Names are passed through `encodeURIComponent`. Errors surface as `ApiError` codes.

**8. Conversion moves to Imports and auto-saves**
- `useConversion`: replace `onSource(code)` with saving.
  - On `succeeded`: generate the code (unchanged, including `pattern_failed`), set stage `saving`, then call `createImportTrack({ jobId, name: generatedName(now), code })` through `withOperatorToken`.
  - New end states: `{ phase: 'saved', track: TrackSummary }` and `{ phase: 'save_failed', code, source }`. `source` stays in memory only. `already_imported` counts as saved and refreshes the list.
  - Network retry: use the existing backoff once, then `save_failed`.
- `ConvertPanel`: add a `saving` stage message and a `saved` state ("Saved to Imports as …", with Open in Create). The `save_failed` state offers **Open in Create**, **Download .js** (reuse PatternPanel's download helper; extract it to `lib/download.ts` if needed) and **Retry save**. Add the copy to `features/convert/messages.ts`.
- `CreatePage`: remove `ConvertPanel`. `ImportsPage`: render `ConvertPanel` above the list. The shell (`App.tsx`) still owns `useConversion`, so a conversion keeps going and still saves after the user navigates away (#37 behavior).
- Update the `STARTER_CODE` comment, which currently says "Convert a track above". Product reviews the wording.

**9. Current track in Create** (`features/tracks/useCurrentTrack.ts`, owned by `App.tsx`)
- State: `{ kind: 'new' } | { kind: 'import-copy', importName } | { kind: 'library', name, savedCode }`. Dirty means: `library` and `code !== savedCode`; `import-copy` always counts as unsaved; `new` counts as dirty when the code differs from the starter or blank code.
- In the Create header: the track name (or "Unsaved track" / "Copy of import …") and an unsaved marker that is visible and announced politely (`aria-live`).
- **Save** (in `PatternPanel`'s action row, next to Copy and Download):
  - `library` → `PUT` overwrite.
  - Otherwise → open the Save dialog (Radix `dialog`), with a name prefilled from E6, then `POST /tracks/library`. `name_taken` and `invalid_name` errors appear inline.
  - On success → `{ kind: 'library' }`.
  - `404` on an overwrite (deleted elsewhere) → show an error and switch to `new`, keeping the code.
- **New:** confirm if dirty, then reset to the starter code.
- Save never sends anything to the player.

**10. Library and Imports lists** (`features/tracks/TrackList.tsx`, `useTrackList.ts`; `pages/LibraryPage.tsx`, `pages/ImportsPage.tsx`)
- Fetch on page show and after any mutation or auto-save. Rows show the name as **text** and the last-saved time as a relative time inside `<time dateTime>`, sorted newest first. Imports saved this session get a "New" badge, from an in-memory set in the shell.
- Actions per row: **Open** (confirm if Create is dirty, then load the code and navigate to `/create`; Library → `library` state, Imports → `import-copy`), **Rename** (dialog with inline errors, and updates the current track if it's the one open), **Delete** (confirm dialog; if it's the current track, switch to `new` and keep the code).
- Empty states: rewrite them following the product doc, with Library linking to Create and Imports pointing to its conversion controls. Loading and error states: a `tracks_unavailable` message with Retry.
- **Never evaluate or preview code** from the lists. The lint rule and the sandbox e2e already enforce that no evaluator is in the parent.

**11. Docs in PR 2**
- `player-sandbox.md`: opened tracks reach the player only through `evaluate` when the user presses Play. Lists never send code.
- `configuration-and-secrets.md` § Browser storage: confirm that **no new keys** are added (tracks and current-track state are not in browser storage).
- Product doc status: "Implemented (PR #…)". Side-nav doc: replace the empty-state descriptions with a link to the saved-tracks doc.

## Files likely to change

**PR 1:**
- `packages/shared/src/{tracks.ts,api.ts,index.ts}` (+ tests, and the schema if it is generated)
- `apps/api/src/{config.ts,server.ts,index.ts,db.ts,test-helpers.ts}`, `apps/api/src/jobs/repo.ts`, `apps/api/src/migrations/{0002_job_imported_at.ts,index.ts}`, new `apps/api/src/tracks/{storage.ts,routes.ts}` (+ tests), `apps/api/.env.example`, `apps/api/Dockerfile`
- `docker-compose.yml`, `.gitignore`, `.dockerignore`, `deploy/smoke.sh`, `deploy/hosted/backup.sh`
- `docs/system-docs/{engineering/architecture.md,engineering/stack.md,engineering/job-queue.md,engineering/developer-setup.md,security/configuration-and-secrets.md,operations/release-strategy.md}`

**PR 2:**
- `apps/web/src/App.tsx`, `apps/web/src/api/tracks.ts`, `apps/web/src/features/convert/{useConversion.ts,ConvertPanel.tsx,messages.ts}`, `apps/web/src/features/editor/PatternPanel.tsx`, new `apps/web/src/features/tracks/**`, `apps/web/src/pages/{CreatePage,LibraryPage,ImportsPage}.tsx`, possibly `apps/web/src/lib/download.ts`
- Tests: `apps/web/test/fake-api.ts`, `apps/web/src/**/*.test.tsx`, new `apps/web/e2e/tracks.spec.ts`
- Docs: `docs/system-docs/engineering/player-sandbox.md`, `docs/system-docs/security/configuration-and-secrets.md`, `docs/product-docs/features/{saved-tracks,side-navigation}/README.md`

**Not changed:** `workers/convert/**`, `packages/pattern-gen/**`, `packages/prompts/**`, `apps/web/src/{player,protocol}/**`, `apps/web/src/csp.ts` (track calls are same-origin `/api`, already allowed by `connect-src 'self'`), `deploy/Caddyfile`, and the containment switches.

## Contracts and behavior that must be preserved

- **No audio retention.** Upload write, deletion and both sweeps are untouched. Tracks hold only code. No route, file or log holds an upload filename. `POST /jobs` still ignores `part.filename`. Generated names come from the clock, never from the file.
- **Queue lifecycle.** Claiming, leases, heartbeats and `upload_key` handling are unchanged. `imported_at` is written only by the API, only for `succeeded` rows, and never read by the worker. The worker's claim SQL is unaffected because the column is new.
- **Existing API contracts.** `POST /jobs`, `GET /jobs/:id` and `GET /health` keep their shapes. `/health` gains a reason to return 503, not a new shape.
- **The sandbox.** The iframe attributes, the player protocol and the CSPs are unchanged. Code from a file reaches the player only via `evaluate`, after the user presses Play. The parent never evaluates track code (lint rule + e2e bundle check).
- **AI key and operator token.** Nothing new reads `streusel.anthropicKey`. The token is sent only as the existing header. No new browser storage keys.
- **Create's behavior** apart from the conversion panel moving: editor, player, Copy and Download, and Write with AI are unchanged, and their tests still pass.

## Success criteria

Product doc acceptance criteria 1 to 14, each covered by a test below, plus:
- Track names, track code and track paths never appear in API log output (asserted).
- `pnpm smoke` passes on the compose stack in CI, including the track round-trip.
- PR 1's permissions spike is recorded for the CI runner, the hosted Mac (Colima) and a clean clone.

## Test plan

**Shared** (`pnpm --filter @streusel/shared test`): `TrackName` cases (subtask 1), and schema round-trips for every request and response.

**API unit** (`pnpm --filter @streusel/api test`, using `FsTrackStorage` on a temp dir and `MemoryJobsRepo`):
- Storage:
  - Create, then list newest first. A case-insensitive duplicate gives `name_taken`, and the original file is byte-identical afterwards.
  - Overwrite is atomic (no temp files left). Rename collides with `name_taken`. Delete, then `404`.
  - A symlink and a `bad:name.js` in the folder are not listed and give `404` on read.
  - Traversal names are rejected before any filesystem call (spy on `fs`).
  - The count limit gives `507`. A `.tmp` file older than 1 hour is removed by `cleanTemp`.
  - `ENOSPC` from a stubbed `fs` maps to `503 tracks_unavailable`.
- Routes:
  - Every row in the contract table, including `PUT /tracks/imports/:name` → `405 read_only` with the file unchanged.
  - Imports `POST`: an unknown job → `404`, a running job → `409 not_ready`, success → `201`, a second POST → `409 already_imported` with exactly one file.
  - A generated-name clash gets the ` (2)` suffix.
  - Body over `MAX_TRACK_BYTES` → `413`.
  - The operator token is required when set.
- **Log privacy:** run every route with the name `My Artist - Secret Song` and code containing `SECRET_CODE_MARKER`, then assert that `captureLogs()` output has neither string, nor `/tracks/library/My`, and does have the route pattern.
- **Health:** an unwritable `TRACKS_DIR` (chmod `0o500` on the temp dir; skip when running as root) → `503`.

**API integration** (`pnpm --filter @streusel/api migrate && pnpm --filter @streusel/api test:int`, Postgres): migration `0002` applies on a database with `0001` data, `markImported` is conditional and race-safe (two concurrent calls → exactly one `ok`), and existing `repo.int.test.ts` passes unchanged.

**Worker** (`cd workers/convert && uv run pytest -q`): unchanged code. Run it to confirm the claim and complete SQL still work against the migrated schema (`tests/test_worker.py` uses the migrated database).

**Web unit** (`pnpm --filter @streusel/web test`, extending `test/fake-api.ts` with an in-memory tracks backend):
- Conversion starts from Imports, and Create has no file input.
- Success → exactly one `POST /tracks/imports`, a "Saved to Imports" message, the track listed with a New badge, and the editor unchanged.
- The generated name never contains the uploaded `File` name (`My Artist - Secret Track.wav`).
- Navigating to Library mid-conversion → still saved.
- Save failure → Open in Create loads the code, Download offers the `.js`, Retry saves.
- `already_imported` is treated as saved.
- Save dialog: first save → Library, a second save → `PUT`, `name_taken` shown inline.
- Open an import → `import-copy`, then Save → `POST /tracks/library` and **no** `PUT /tracks/imports/*` call is ever made.
- Dirty-state confirmations for Open and New. Rename and delete of the current track.
- Lists render names as text: a name like `<img src=x>` is not turned into an element.
- No new `localStorage` keys after a full flow.
- Opening a track never sends `evaluate`.

**Web e2e** (`pnpm --filter @streusel/web test:e2e`, new `e2e/tracks.spec.ts`, with `/api/**` mocked through `page.route`, as the existing specs do):
- Convert on Imports → listed. Open in Create → Play → the player plays.
- Reload → the list is still there (mock state persists).
- 360 px viewport: no horizontal scroll on Library or Imports, and the dialogs fit.
- Keyboard-only: save, rename and delete flows.
- `sandbox.spec.ts` and `nav.spec.ts` are green. Update `nav.spec`'s empty-state expectations only as far as the new copy requires.

**Stack:** `pnpm stack:up && pnpm smoke` (CI `compose` job), then `docker compose restart api` and confirm a saved track survives. A full `docker compose down && up` (without `-v`) also keeps tracks, because they're on the bind mount.

**Commands:**

```
pnpm build && pnpm lint && pnpm typecheck
pnpm --filter @streusel/shared test
pnpm --filter @streusel/api test
pnpm --filter @streusel/api migrate && pnpm --filter @streusel/api test:int
pnpm --filter @streusel/web test
pnpm --filter @streusel/web test:e2e
cd workers/convert && uv run pytest -q
pnpm stack:up && pnpm smoke
```

## Database migration plan

- **`0002_job_imported_at`:** `ALTER TABLE jobs ADD COLUMN imported_at timestamptz NULL`. This is a metadata-only change in Postgres 16 with no table rewrite, and it is safe to run while the old API and worker are live.
- **Rollout order** (stack.md § Deploys): the `migrate` container runs it before traffic shifts. The old API never selects the column. The new worker image is unchanged.
- **Rollback:** `pnpm hosted:rollback` redeploys the previous images and **does not** run `down`. The column stays, unused and harmless. A later release can reuse it. Track files are untouched by a rollback.
- No backfill: existing jobs keep `imported_at = NULL`, and they never get an import, because the result is gone from browser memory.

## Logging and alerting

| Failure | Handled in | Log line (level) | Safe fields only |
|---|---|---|---|
| Track filesystem error (`ENOSPC`, `EACCES`, `EROFS`, `EIO`) | `tracks/routes.ts` error mapping → `503 tracks_unavailable` | `Track action failed` (error) | `reqId`, `action` (`list`/`read`/`create`/`overwrite`/`import`/`rename`/`delete`), `section`, `errCode` |
| Name clash, invalid name, read-only, not ready, already imported, too large, full | routes → 4xx | `Track action rejected` (info) | `reqId`, `action`, `section`, `error` (API code), `jobId` for imports |
| `TRACKS_DIR` not ready at startup or in health | `index.ts` / `/health` → 503 | `Tracks folder unavailable` (error at startup; warn in health) | `errCode` |
| Stale temp-file cleanup | `index.ts` startup | `Track temp cleanup` (info) | `removed` (count) |
| Successful mutation | routes | `Track saved`, `renamed` or `deleted` (info) | `reqId`, `action`, `section`, `bytes` (code size), `jobId` for imports |
| Access line for every request | `onResponse` hook (E4) | `request completed` (info) | `method`, route **pattern**, `statusCode`, `responseTime`, `reqId` |
| Client: auto-save failed | `useConversion` → `save_failed` state | `console.warn('[streusel] import save failed', { code, jobId })` | API error code and job ID only |
| Client: other track action failed | `useTrackList` / `useCurrentTrack` → inline error | `console.warn('[streusel] track action failed', { action, code })` | action and code only |

**Never logged:** track names, code, file paths, `err.message` or stack traces from `fs` calls (both include the path), request URLs, upload filenames.

**Alerting:** none (stack.md § Alert routing). The new signals are the `Track action failed` errors in Grafana Cloud logs and the API `/health` 503, which deploy verification and `pnpm hosted:status` already watch. If tracks show up in the hosted logs, add a saved Loki query for `msg="Track action failed"` to the release checklist.

## Notes for product (do not block planning; route to `/product` if they want changes)

- **P1:** generated names use `14.32` instead of `14:32` (`:` is not file-safe). Name uniqueness is case-insensitive. Names allow up to 100 characters with no `/ \ : * ? " < > |`.
- **P2:** because files are the database, a validly named `.js` file **dropped into `tracks/library` or `tracks/imports` by hand will appear in the list**. The product doc lists hand-dropped files as a non-goal, not as something to prevent. A file dropped into `imports/` appears as a (read-only) import. Product should confirm this is acceptable. If not, PR 2 needs a metadata index, which is a scope change.
- **P3:** two tabs saving the same Library track: last write wins. There's no prompt when closing or reloading the tab with unsaved changes, because the product doc doesn't ask for one.

## Branches and PRs

| Purpose | Branch | PR target | Status |
|---|---|---|---|
| Product brief, feature doc and this task brief | `docs/saved-tracks-product-brief` | `develop`, refs #40, no `Closes` | Merged ([#39](https://github.com/wygarner/streusel/pull/39)); plan approved 2026-11-18 |
| PR 1: contracts, migration, API, compose, ops, system docs (subtasks 1–6) | `new-feature/40-saved-tracks-api`, cut from `develop` **after #39 merges** | `develop`, refs #40 (does not close it) | Merged ([#43](https://github.com/wygarner/streusel/pull/43)) |
| PR 2: web client and remaining docs (subtasks 7–11) | `new-feature/40-saved-tracks-web`, cut from `develop` **after PR 1 merges** (not from the PR 1 branch) | `develop`, `Closes #40` | In review. #40 was closed by #39 by mistake and reopened 2026-11-20 |
