# 0.2.0 internal notes

## Changes to operations since 0.1.2
- Localhost-only (#57): no hosted instance, tunnel, login or operator token.
- Worker images contain no Demucs weights (#76). `release.yml` checks this for both architectures before pushing.
- `ci-ok` is required on `develop` and `production` (#146). Actions are pinned (#148).
- The GHCR packages stay private, because the `v0.1.x` worker versions contain weights (#149).

## Migration
- `0002_job_imported_at`: adds a nullable `jobs.imported_at`. It runs in `migrate` before `api` and `worker` start.

## Rehearsal (2026-11-30)
In a throwaway project, with 0.1.2's API and database and `develop` at `4d31244`: upgrade and smoke passed; 0.1.2 failed at `migrate` on the upgraded database, as predicted; the documented rollback and going forward again passed. Details on #149.

## Watch for
- Four pinned Actions run for the first time in this release's `release.yml`: `download-artifact`, `upload-artifact`, `build-push-action` and `login-action`.
- #135 (flaky e2e) can fail CI. Rerun the failed job; don't skip it.
- If `release.yml` fails, nothing is released. Fix it on `develop` and use a new patch version; don't move the tag.
