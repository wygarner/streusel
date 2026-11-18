# 0.1.1 internal notes

Read with the [0.1.0 internal notes](../0.1.0/internal-release-notes.md): first-deploy setup, migrations and known limitations are unchanged.

## Changes since the 0.1.0 tag
- Worker image installs `gcc libc6-dev pkg-config libopus-dev` on arm64 so uv can build `sphn` from source (#27, PR #28). amd64 images are unchanged. The arm64 worker image is larger by the toolchain.
- New CI job `worker-image-arm64` builds the worker runtime image natively on `ubuntu-24.04-arm` (also runs inside `release.yml`).
- Operational scripts in the root `package.json` and the expanded runbook (PR #26).

## Deploy
- Hosted setup done on the Mac mini except the agents: `pnpm hosted:setup`.
- `pnpm release:tag 0.1.1`, wait for `release.yml`, then `git pull && pnpm hosted:deploy 0.1.1`.
- Still first-run: `release.yml`'s manifest step and `deploy.sh` against published images.
