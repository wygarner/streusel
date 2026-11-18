# 0.1.0 internal notes

## Deploy
- First deploy on the Mac mini: run the one-time "Hosted instance setup" in `docs/system-docs/operations/release-strategy.md` (Colima at login, `docker login ghcr.io` with a `read:packages` token, `deploy/hosted/.env`, `ngrok-policy.yml`, `install-launchd.sh`).
- Then `git fetch --tags && deploy/hosted/deploy.sh 0.1.0`.
- Images: `ghcr.io/wygarner/streusel-{web,api,worker}:0.1.0` and `:sha-<commit>`, `linux/amd64` + `linux/arm64`.

## Migrations
- `0001_jobs` (creates `jobs`). Runs in the `migrate` one-off before `api`/`worker` start. Fresh database: nothing to roll back to.

## First real runs of new automation
- `release.yml` has never run. Watch for: arm64 runner availability on this private repo (`ubuntu-24.04-arm`); worker image build time; GHCR push permissions.
- `deploy.sh` has never run against published images.

## Known limitations
- Drum transcription thresholds were tuned on synthesized audio only (stack.md § Conversion models).
- The ngrok request-body limit vs `MAX_UPLOAD_MB` (50) is unmeasured. Record it before marking released.
- Player audio start verified in Chromium only; check Safari on the hosted instance.
- `prompt-eval` skips until the `ANTHROPIC_API_KEY` repo secret exists.
- `worker-cuda` image is a stub and not built.

## Rollback
- No previous release: if 0.1.0 fails verification, stop the stack (`docker compose --env-file deploy/hosted/.env down`) and fix forward.
