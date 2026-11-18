# 0.1.2 internal notes

## Changes since 0.1.1
- `apps/web`: `pnpm build` runs the app build, then `vite build --mode player`, which inlines the whole player bundle into `player.html`. The player loads nothing from our server after its page. Player CSP allows the inline script by sha256 hash; `'self'` dropped (#30, PR #32).
- `deploy/Caddyfile`: no CORS header on `/assets/*` any more.
- New e2e test refuses every same-origin request from the player frame; the player must still become ready.

## Hosted
- The ngrok policy must be the fully-gated one from `deploy/hosted/ngrok-policy.yml.example` (no `/assets/` exemption). Restart the tunnel after changing it.
- Only the web image changed in substance; deploy all three as usual: `pnpm hosted:deploy 0.1.2`. Migrations: none new.

## 0.1.1
Deployed and verified on the hosted instance (`deploy.sh` health + SHA), but playback failed there, so it was never marked released. The first-release checklist carries over to 0.1.2.
