---
title: Don't distribute Demucs weights; operators fetch them in an explicit setup step
type: technical-improvement
issue: 76
status: proposed
---

# Task brief: Model weights setup

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Model weights setup](../../docs/product-docs/features/model-weights-setup/README.md). The plan meets acceptance criteria 1–10.
- Issue: [#76](https://github.com/wygarner/streusel/issues/76) (`technical-improvement`, open)
- Product and plan PR: [#77](https://github.com/wygarner/streusel/pull/77) into `develop`. It links #76 without closing it.
- **Blocks:**
  - [#66 PR 2](../structured-imports/task-brief.md), which rebases onto this but keeps the required `htdemucs` model after its six-stem benchmark hit the stop rule;
  - the first public release.
- System contracts:
  - [architecture.md](../../docs/system-docs/engineering/architecture.md): conversion pipeline, no audio retention, observability, containment switches;
  - [stack.md](../../docs/system-docs/engineering/stack.md): conversion models (corrected here), distribution, releases;
  - [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md): API and worker variables, `HF_HUB_OFFLINE`, `CONVERSION_ENABLED`;
  - [job-queue.md](../../docs/system-docs/engineering/job-queue.md): claiming, leases, upload deletion;
  - [release-strategy.md](../../docs/system-docs/operations/release-strategy.md): release verification and smoke;
  - [third-party-content.md](../../docs/third-party-content.md).
- Package contracts:
  - `packages/shared/src/api.ts`, `jobs.ts`, `scripts/gen-schema.mjs`;
  - `apps/api/src/jobs/routes.ts`, `config.ts`;
  - `workers/convert/src/streusel_convert/{ml,worker,__main__,config}.py`;
  - `workers/convert/Dockerfile`, `docker-compose.yml`, `deploy/smoke.sh`, `.github/workflows/release.yml`.

## Findings that shape the plan

- Demucs 4.1.0's own `ROOT_URL` is Meta's CDN, `https://dl.fbaipublicfiles.com/demucs/`. Both checkpoints are served there:
  - `hybrid_transformer/955717e8-8726e21a.th` (`htdemucs`, 84,141,911 bytes);
  - `hybrid_transformer/5c90dfd2-34c22ccb.th` (`htdemucs_6s`, 54,996,327 bytes).

  The model YAMLs (`htdemucs.yaml`: `models: ['955717e8']`) ship inside the `demucs` package, which is MIT code, not weights.
- Today `python -m streusel_convert warmup` runs in the runtime image stage, so every published worker image carries the weights. The test stage inherits them.
- Imports only learns that conversion is off when `POST /jobs` returns `503 conversion_disabled`. There's no status route, so an up-front "not set up" state needs one, like `GET /ai/status`.
- `deploy/smoke.sh` converts a synthesized fixture end to end, so release verification needs the weights on the verifying machine.

## Engineering decisions

| # | Decision | Reason |
|---|---|---|
| E1 | **One source of truth for the required weights:** `REQUIRED_SEPARATION_MODEL` in `packages/shared/src/models.ts` holds `{ name, files: [{ path, url, sha256, bytes }] }`. Today that's `htdemucs` with one file. `pnpm schema` also writes it to `packages/shared/schema/separation-model.json`, which the worker image copies, as with the result schema. A drift test keeps the two equal. | The API (readiness), the worker (fetch and load) and the docs agree on exactly which file, from which URL, with which hash. |
| E2 | **A `models` volume.** A new named volume is mounted at `/models` in `worker` (read-write, for the fetch command) and in `api` (read-only, for readiness). Both get `MODELS_DIR=/models`. The native default is `./models` (git-ignored) for both. The weights live at `MODELS_DIR/demucs/<file>`, with `MODELS_DIR/manifest.json` written last. | Persistence across restarts, `down`/`up` and upgrades (AC 4). The API needs only to read the manifest. |
| E3 | **The fetch command:** `python -m streusel_convert fetch-models [--accept-terms]`, run as `docker compose run --rm worker fetch-models`, or `uv run python -m streusel_convert fetch-models` natively. It works through these steps in order:<br>1. Prints the notice (text in `streusel_convert/terms.py`: the product doc's points, the links and the size).<br>2. Without `--accept-terms`, requires an interactive `yes` on a TTY. With no TTY and no flag, it exits non-zero having downloaded nothing.<br>3. Streams each file from its pinned URL to `<file>.part` (timeout 60 s per read, size capped at `bytes`).<br>4. Verifies the size and SHA-256, then renames atomically.<br>5. Copies the model YAML from the installed `demucs` package.<br>6. Removes files no longer required.<br>7. Writes `manifest.json` atomically, with `{ name, files: [{ path, sha256 }] }`.<br>A second run with a valid manifest and files prints "already set up". Exit codes: 0 ready, 2 declined, 3 network, 4 verification. | AC 2, 3 and 6. The pinned hash, not the URL, decides what's trusted. Atomic writes mean a partial download is never mistaken for a ready model. |
| E4 | **The worker loads only local weights.** It builds `Separator(model=name, repo=MODELS_DIR/demucs)`, a local repo, so Demucs never reaches the network. `HF_HUB_OFFLINE=1` stays. **Readiness:** the manifest matches `REQUIRED_SEPARATION_MODEL` and every file exists with the expected size; SHA-256 is checked once per process start and whenever the manifest changes (mtime). The worker **doesn't claim jobs while not ready**. It logs the state once per change and re-checks every `POLL_SECONDS`. Runtime code never writes to `MODELS_DIR`. | AC 7 and 8, and the unchanged queue contract. Not claiming means a job can't fail half-way for lack of a model. |
| E5 | **API readiness and refusal.** A new `GET /jobs/status` returns `ConversionStatusResponse = { state: 'ready' \| 'disabled' \| 'not_set_up' }`, from the shared schema:<br>- `disabled` when `CONVERSION_ENABLED=false`;<br>- `not_set_up` unless `MODELS_DIR/manifest.json` parses and matches `REQUIRED_SEPARATION_MODEL` (name and file hashes);<br>- otherwise `ready`. It's cached by manifest mtime.<br>`POST /jobs` returns `503 conversion_not_set_up` (a new `ApiErrorCode`) **before reading the body** in that state, just like `conversion_disabled`. The API doesn't hash weight files; that's the worker's job (E4). `/health` is unchanged and stays `ok`. | AC 5: no audio is accepted before setup, and Streusel stays healthy. Reading a small manifest keeps the API cheap and decoupled from the weights. |
| E6 | **The web app.** Imports calls `GET /api/jobs/status` when shown and after a failed upload:<br>- `not_set_up` shows an alert with the setup command (`FETCH_MODELS_COMMAND` from shared), the one-line reason and a "Check again" button, and the file picker is disabled;<br>- `disabled` shows the existing message, with the picker disabled;<br>- `ready` behaves as today.<br>`FAILURE_MESSAGES` gains `conversion_not_set_up`. | AC 5. The same pattern as Chat's AI status (#57). |
| E7 | **No weights in published images.** `warmup` stops loading Demucs, since Basic Pitch's model ships inside its package. The runtime stage contains no `.th` files and no Demucs Hugging Face cache. **Test stage:** `RUN python -m streusel_convert fetch-models --accept-terms` with `MODELS_DIR=/models` inside the **test stage only**, which is never pushed (operator decision: test-only downloads are allowed). A new script, `deploy/check-no-weights.sh <image>`, fails if an image contains `*.th`, `*.ckpt` or a `models--adefossez*` directory. It runs locally against the release image and as a step in `release.yml` before push. | AC 1 and 10, plus the operator's test-download decision. |
| E8 | **Compose and release verification.** `docker-compose.yml` adds the `models` volume to `api` (`:ro`) and `worker`. `deploy/smoke.sh` first checks `GET /api/jobs/status`. On `not_set_up` it fails with "run `docker compose run --rm worker fetch-models` first", because the operator's own verification uses their own download. `release-strategy.md` adds the step to the release checklist and the upgrade notes. | AC 10, and release notes that say conversion is off until setup. |
| E9 | **Rollout:** two PRs (below). PR 1 adds the contract, the command, readiness and the API/web state, while the image still contains weights. PR 2 removes the weights from the image and adds the checks and docs. | Each merge is releasable. Removing the weights before the command exists would leave operators with no way to convert. |

## Ordered subtasks (narrow → wide)

### PR 1: setup command, readiness, status (`technical-improvement/76-fetch-models`)

1. **Shared** (`packages/shared`):
   - `models.ts` with `REQUIRED_SEPARATION_MODEL`, `FETCH_MODELS_COMMAND` and `ConversionStatusResponse`;
   - `api.ts` gets `conversion_not_set_up`;
   - `gen-schema.mjs` writes `schema/separation-model.json`;
   - tests.
2. **API** (`apps/api`):
   - `config.ts` gets `MODELS_DIR`;
   - `jobs/readiness.ts`, which reads the manifest with an mtime cache;
   - `jobs/routes.ts` adds `GET /jobs/status` and the `POST /jobs` refusal before the body;
   - tests with a temporary `MODELS_DIR`: missing, malformed, wrong model, wrong hash, valid; the order against `conversion_disabled`; no body read.
3. **Worker** (`workers/convert`):
   - `terms.py`;
   - `models.py`, with the required-model loader (from the schema JSON), fetch, verify, manifest and readiness;
   - `__main__.py` adds the `fetch-models` subcommand;
   - `config.py` gets `MODELS_DIR`;
   - `ml.py` loads from the local repo and `warmup` no longer loads Demucs;
   - `worker.py` doesn't claim while not ready and logs state changes.
   - Tests (no real weights; a local `http.server` serves a small fake file whose SHA-256 is pinned through a test manifest):
     - consent: TTY yes/no, no TTY without the flag, the flag;
     - verification failure keeps nothing;
     - atomicity: `.part` left behind and no manifest after a failure;
     - idempotence;
     - stale files removed;
     - readiness states;
     - the worker doesn't claim while not ready (`db` marker).
4. **Web** (`apps/web`):
   - `api/jobs.ts` gets `getConversionStatus`;
   - `features/convert/ConvertPanel.tsx` and `useConversion.ts` handle the not-set-up and disabled states, with Check again;
   - `messages.ts`;
   - tests: the three states, the picker disabled, no upload request before setup.
5. **Compose and smoke:**
   - the `models` volume;
   - `MODELS_DIR` for the API and worker;
   - `smoke.sh` checks the status first;
   - `.gitignore` adds `models/`.
6. **Docs:**
   - `configuration-and-secrets.md` (`MODELS_DIR`, the new state and error code);
   - `architecture.md` (the pipeline note, the containment table);
   - `developer-setup.md` (the native `fetch-models` step).

### PR 2: no weights in images (`technical-improvement/76-no-weights-in-images`)

1. `Dockerfile`:
   - the runtime stage drops the Demucs warmup (Basic Pitch only);
   - the test stage runs `fetch-models --accept-terms`.
2. `deploy/check-no-weights.sh` and a `release.yml` step before push (it runs on the built release image); a local command is documented.
3. Docs:
   - the README quick start with the setup step;
   - `release-strategy.md` (verification step, upgrade note, release notes text);
   - `stack.md` (conversion models row: weights fetched by the operator, research-only terms, the "MIT" correction; distribution row);
   - `third-party-content.md` (model weights: "not redistributed");
   - the product doc status.

   **Closes #76.**

## Preserved contracts and privacy promises

- **Upload deletion and queue:**
  - the worker still deletes the upload in `finally` and both sweeps run;
  - not claiming while not ready changes neither leases nor retries;
  - with no audio accepted before setup, no upload can wait for a model.
- **`ConversionResult`, job states and `JOB_ERROR_CODES`** are unchanged. `conversion_not_set_up` is an API-only code, like `bad_request`, so the `jobs.error` CHECK constraint is untouched.
- `CONVERSION_ENABLED` keeps its meaning and its precedence: `disabled` wins over `not_set_up`.
- `/health` contracts are unchanged, and healthy without weights.
- No runtime network for models: the running worker loads only local files, and `HF_HUB_OFFLINE=1` stays.
- The sandbox, the AI path and the key boundary are untouched.

## Success criteria

- Product acceptance criteria 1–10 are met.
- `deploy/check-no-weights.sh` passes on the PR 2 release image and fails on today's image (proving it detects weights).
- A clean clone shows "not set up" on Imports. After `fetch-models`, `pnpm smoke` converts end to end.

## Test plan and commands

GitHub Actions is unavailable because of billing, so **each PR must include local output** from these commands.

```sh
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm exec prettier --check .
pnpm --filter @streusel/shared test && pnpm schema && git diff --exit-code packages/shared/schema
pnpm --filter @streusel/api test                       # status route, refusal before body
pnpm --filter @streusel/web test                       # Imports states
pnpm --filter @streusel/web test:e2e                   # no regressions; Imports not-set-up via the fake API
cd workers/convert && uv run ruff check . && uv run ruff format --check . && uv run pytest   # fetch, verify, readiness, no-claim (db)
docker build -f workers/convert/Dockerfile --target test -t streusel-worker-test . && docker run --rm streusel-worker-test   # PR 2: real weights, test stage only
docker build -f workers/convert/Dockerfile -t streusel-worker:check . && deploy/check-no-weights.sh streusel-worker:check     # PR 2
# Clean-clone check (PR 2): stack up → Imports "not set up" → fetch-models → pnpm smoke
```

## Database migration plan

**No migration.** No table, column or constraint changes. `conversion_not_set_up` is an API response code, not a job error. The weights state lives in the `models` volume, not Postgres.

## Logging and alerting

| Event | Where handled | User sees | Safe log fields |
|---|---|---|---|
| Fetch declined, or no TTY without the flag | `models.py` | Exit 2, "Nothing downloaded." | `{ event: 'fetch_declined' }` |
| Download failure (network, HTTP status, timeout, oversize) | `models.py` | Exit 3, plain message | `{ event: 'fetch_failed', reason: 'network' \| 'http' \| 'timeout' \| 'too_large', status? }`. Never the local path; the URL is a public constant |
| Verification failure | `models.py` | Exit 4, "The download didn't match …"; the file is deleted | `{ event: 'verify_failed', file: '<checkpoint name>' }` |
| Fetch succeeded or already set up | `models.py` | Exit 0 | `{ event: 'models_ready', model: 'htdemucs' }` |
| Worker: weights missing, invalid or outdated | `worker.py` readiness loop | Imports shows "not set up" (via the API) | `{ event: 'models_not_ready', state: 'missing' \| 'invalid' \| 'outdated' }`, once per change |
| Worker: weights ready | `worker.py` | none | `{ event: 'models_ready', model }`, once per change |
| API: upload refused | `jobs/routes.ts` | `503 conversion_not_set_up` | The existing request log line (route, status) |

No audio, filenames or paths outside `MODELS_DIR`'s basename are logged. Alerting: none (stack.md).

## Branches and PRs

| # | Branch | Into | Scope | Issue linkage | Status |
|---|---|---|---|---|---|
| Product + plan | `technical-improvement/76-model-weights-product-brief` | `develop` | Product doc, product brief, this task brief | PR [#77](https://github.com/wygarner/streusel/pull/77), `Refs #76` | awaiting human approval |
| 1 | `technical-improvement/76-fetch-models` | `develop` | Shared contract, API status and refusal, worker fetch/verify/readiness, web state, compose, smoke | `Refs #76` | not started |
| 2 | `technical-improvement/76-no-weights-in-images` | `develop` | Image without weights, test-stage fetch, `check-no-weights`, release step, docs | `Closes #76`; after PR 1 | not started |

**#66 PR 2** (`enhancement/66-worker-structure`) rebases onto this plan and keeps `REQUIRED_SEPARATION_MODEL` at `htdemucs`; its attempted six-stem model exceeded the approved CPU stop rule and moved to investigation #81. The generic "outdated weights" path remains covered by tests. Don't use closing keywords in PR 1, even negated ones.

## Risks and review focus

- **A Meta URL disappears:** new setups fail clearly (exit 3) and there's no mirror. The fix is a reviewed change to the pinned URL.
- **Weights corrupted after setup:** the API trusts the manifest, but the worker verifies and won't claim, so a job would stay queued. This is rare (disk corruption after a verified write). The worker logs `models_not_ready: invalid`; review whether Imports should also surface it, which would be a follow-up, not in scope.
- **Demucs `repo=` loading** must be proved with the real weights in the test stage (PR 2) before merge.
- **Upgrade friction:** the release notes and Imports copy must make the one-time step obvious.
- **TTY in `docker compose run`:** it allocates one by default. Scripted installs use `--accept-terms`. Review the prompt in both modes.
