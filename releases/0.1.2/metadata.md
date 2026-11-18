---
version: 0.1.2
released: true
release-date: 2026-11-18
---

# Streusel 0.1.2

Fixes pattern playback on the hosted instance. 0.1.1 deployed and verified, but its player never loaded behind the hosted instance's ngrok Google sign-in (#30).

`released` turns `true` only after `pnpm hosted:deploy 0.1.2` verifies every component and the first-release checklist in `docs/system-docs/operations/release-strategy.md` is complete.

## Sign-off (2026-11-18)

Verified on the hosted instance (Mac mini):

- `pnpm hosted:deploy 0.1.2` completed; `deploy/hosted/.deployed` is `0.1.2` (rollback target `0.1.1`).
- Web, API and worker `/health`: `status: ok`, release `dafd915` (the `v0.1.2` commit).
- `pnpm hosted:smoke`: synthesized conversion succeeded in 15 s with note events; uploads volume empty afterwards.
- The player is served as one self-contained page; unauthenticated requests through the tunnel (including `/assets/*`) redirect to Google sign-in.
- Operator: app up and running through the tunnel, playback working.

Not yet checked, tracked in #34: Safari playback, a second Google account getting 403, and the ngrok request-body limit against `MAX_UPLOAD_MB`.
