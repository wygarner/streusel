---
title: Collapsible side navigation (Library, Imports, Create)
type: new-feature
issue: null
status: planned-awaiting-approval
---

# Task brief: Collapsible side navigation

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Side navigation](../../docs/product-docs/features/side-navigation/README.md)
- Issue: **none yet.** Open a `new-feature` issue before implementation starts, so the branch can carry its number and the implementation PR can say `Closes #N`. The `issue:` field here and in the product brief is updated when that happens.
- Contracts: [architecture.md](../../docs/system-docs/engineering/architecture.md) (§ Running untrusted code, § No audio retention, § Out of scope), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md), [configuration-and-secrets.md § Browser storage](../../docs/system-docs/security/configuration-and-secrets.md), [stack.md](../../docs/system-docs/engineering/stack.md) (React + Vite SPA, shadcn/ui), `deploy/Caddyfile`

## Summary

This task is web client only. It wraps the current app in an app shell with a collapsible side nav and three client-side routes: `/library`, `/imports` and `/create`. **Create** is the current `App` content, moved without behavior changes. **Library** and **Imports** are static empty states.

Nothing changes in the API, shared contracts, worker, queue, database, CSP or player protocol.

## Subtasks (narrow → wide)

There is no work in shared contracts (`packages/shared`), the API (`apps/api`), the worker (`workers/convert`), `pattern-gen` or `prompts`. Every subtask below is in `apps/web`. The work is small enough for **one implementation PR**. Each subtask is one reviewable commit.

### 1. Route and preference primitives (pure, unit-tested)

- `apps/web/src/lib/router.ts`: a minimal in-repo router for three static paths, built on `history.pushState`/`replaceState` and `popstate` and exposed as a `useRoute()` hook plus a `navigate(path)` function. **Recommendation: no router dependency.** There are no params, loaders or nesting, and one fewer dependency reaches the parent bundle that sits beside the AI key. Using `react-router` instead is acceptable if the implementer has a reason. Record the choice in the PR.
  - Route table: `/library`, `/imports`, `/create`. `/` renders Create and keeps the URL `/`.
  - **Engineering default (flagged):** any unknown path `replaceState`s to `/create`. The product doc does not cover unknown paths. If product wants a "not found" page instead, route that to `/product`. It does not block this work.
- `STORAGE_KEYS.navCollapsed = 'streusel.navCollapsed'` in `apps/web/src/lib/storage.ts`, with values `'1'` and `'0'`, read and written only through the existing `readStored` and `writeStored`, which never throw. When storage is unavailable, the preference lasts for the page only (the fallback the product brief allows).

### 2. App shell and side nav (desktop)

- `apps/web/src/App.tsx` becomes the shell. It keeps owning `code`, `useConversion` and the operator-token `dialog`, so editor text and a running conversion survive route changes without new state machinery. The existing `STARTER_CODE` export stays.
- New `apps/web/src/features/nav/SideNav.tsx`:
  - `<nav aria-label="Main">` holds an ordered list of real `<a href>` links, in the order Library, Imports, Create. Plain clicks call `navigate()`. Clicks with a modifier key or the middle button fall through to the browser.
  - The active link gets `aria-current="page"` plus an active visual style.
  - The collapse toggle is a `<button>` with `aria-expanded` and `aria-controls`.
  - When collapsed, labels are visually hidden but stay the accessible name. The label also shows on hover and on `:focus-visible`: either add `@radix-ui/react-tooltip` as the shadcn tooltip, or use a CSS-only label. Implementer's choice.
  - Icons: add `lucide-react` (shadcn's default icon set). Icons are `aria-hidden`.
- The AGPL source link moves into the shell, so it renders on every route. Keep the `sourceUrl` prop.
- Set `document.title` for each page (`Library · Streusel`, and so on). On a route change, move focus to the page's `<h1>` so screen-reader users hear that the page changed. There is no focus move on the first load.

### 3. Pages

- `apps/web/src/pages/CreatePage.tsx`: the current `ConvertPanel` + `PatternPanel` + `AiPanel` composition, with the same props it receives from the shell.
  - **Create stays mounted and is hidden with `hidden` when another route is active.** This keeps the player iframe, its loaded samples, and any AI stream that's in flight, and it means route changes never re-create the iframe.
  - **Leaving `/create` sends the player `stop`** through the existing `usePlayer().stop`, so no audio plays with no controls on screen. The product brief allows playback to stop. The parent sends nothing new: it only calls the existing `stop` message.
  - The iframe's attributes and the protocol are unchanged.
- `apps/web/src/pages/LibraryPage.tsx` and `ImportsPage.tsx` are static empty states built from the existing `card` and `button` components, each with a "Go to Create" link. They **must not call the API** and **must not read** conversion state, editor code or storage. They take no props from the shell.
  - Copy meets the content rules in the product doc § Library / § Imports. Product reviews the wording in the implementation PR.

### 4. Narrow screens

- Below Tailwind's `md` breakpoint, the nav is replaced by a menu button in a top bar. The button opens the nav as a drawer built on the existing `@radix-ui/react-dialog`: focus is trapped, Escape closes it, and it closes when the user navigates.
- On narrow screens the stored collapsed preference is ignored, and the drawer is closed on load.
- No horizontal page scroll at 360 px wide.

### 5. Docs

- `configuration-and-secrets.md` § Browser storage: add the row `streusel.navCollapsed`, holding `'1'`/`'0'`, non-secret, the UI preference for the side nav. Reword "Nothing else is stored" so it still holds: no filenames, upload history, patterns, prompts or completions.
- `player-sandbox.md`: one line under The boundary noting that the player frame stays mounted across routes and receives `stop` when the user leaves Create.
- Product doc status line: "Implemented (PR #…)".

## Files likely to change

`apps/web/src/App.tsx`, `apps/web/src/App.test.tsx`, `apps/web/src/lib/storage.ts`, new `apps/web/src/lib/router.ts` (+ test), new `apps/web/src/features/nav/**`, new `apps/web/src/pages/**`, possibly `apps/web/src/components/ui/{tooltip,sheet}.tsx`, `apps/web/package.json` + `pnpm-lock.yaml` (`lucide-react`, and optionally `@radix-ui/react-tooltip`), new `apps/web/e2e/nav.spec.ts`, `docs/system-docs/security/configuration-and-secrets.md`, `docs/system-docs/engineering/player-sandbox.md`, and the product doc status.

**Not changed:** `deploy/Caddyfile`. It already has `try_files {path} /index.html`, so deep links and reloads on `/library` work. `vite preview` uses SPA fallback by default, and e2e verifies it. Also unchanged: `apps/web/src/csp.ts`, `vite.config.ts`, `src/protocol/**`, `src/player/**`, `packages/**`, `apps/api/**`, `workers/**`.

## Contracts and behavior that must be preserved

- **The sandbox.** The iframe stays `sandbox="allow-scripts"` with no `allow-same-origin` on every route, after any number of navigations. The parent still sends only `evaluate` and `stop` through `sendToPlayer()`. No route state, storage values or keys are posted to the player.
- **No new evaluator in the parent.** The `no-restricted-imports` rule and the e2e bundle check must stay green. `lucide-react` and Radix packages are not on the banned list and are fine.
- **No audio retention and no filenames.** Imports shows no jobs, filenames or history. Nothing about a conversion is written to storage. Routes carry no job IDs and no data.
- **AI key isolation.** `streusel.anthropicKey` is still read only by `features/ai/keyStore.ts`. The nav and pages never touch it.
- **API contracts.** No new requests. Library and Imports issue zero `fetch` calls.
- **Current behavior on Create.** Every existing test in `convert.test.tsx`, `pattern-failure.test.tsx`, `pattern-panel.test.tsx`, `ai.test.tsx`, `App.test.tsx`, `e2e/sandbox.spec.ts` and `e2e/ai.spec.ts` passes. Edits limited to the render wrapper or route setup are fine. Assertions must not be weakened.
- **Containment switches.** None are added or changed.

## Success criteria

Product doc acceptance criteria 1–9, each shown by a test below. The empty-state wording gets a product sign-off in the implementation PR.

## Test plan

**Vitest** (`apps/web`, jsdom):

- `router.test.ts`: the path → route mapping, `/` → Create, unknown → `replaceState` to `/create`, `navigate()` pushes, and `popstate` updates the route.
- `side-nav.test.tsx`:
  - three links in order, and `aria-current="page"` follows the route.
  - The toggle flips `aria-expanded`, and collapsed links keep their accessible names.
  - The preference is written to and read back from `streusel.navCollapsed`.
  - With a `localStorage` that throws, the toggle still works.
  - Modifier-key clicks are not intercepted.
- `App.test.tsx` (extended):
  - Editor text survives Create → Library → Create.
  - A running conversion keeps polling while on Library and reaches `ready`, using fake timers and `test/fake-api.ts`.
  - Leaving Create sends exactly one `stop` to the player.
  - Library and Imports render with **zero** fake-API calls.
  - After converting a file named `My Artist - Secret Track.wav` and navigating to Imports, the name appears nowhere in the DOM or storage.
  - The AGPL link is present on all three routes.
  - Focus moves to the page `<h1>` when the route changes.

**Playwright** (`apps/web/e2e/nav.spec.ts`, Chromium, against `vite preview`):

- `page.goto('/library')` and a reload render Library: the SPA fallback works.
- Back and Forward move between pages.
- The collapsed state survives a reload.
- At a 360×740 viewport, `document.documentElement.scrollWidth <= clientWidth`. The drawer opens and closes with Escape.
- After Create → Library → Create, the iframe `sandbox` attribute is still exactly `allow-scripts` and the player reports ready.
- The existing `sandbox.spec.ts` is unchanged and green.
- Optional, run before release: the same spec with `E2E_BASE_URL=http://127.0.0.1:8080` against the compose stack, to cover Caddy's `try_files`.

**Commands:**

```
pnpm --filter @streusel/web typecheck
pnpm --filter @streusel/web test
pnpm --filter @streusel/web test:e2e
pnpm lint
```

No Python is touched, so no `uv` checks are needed. The CI `typescript` job already runs these commands.

## Database migration

None. There are no schema or data changes.

## Logging and alerting

This is client only, with no server logging or alerting changes. The only new failure path is a storage read or write. It is handled inside `readStored`/`writeStored`: swallowed silently, with a page-only fallback, and **not logged**. The nav adds no console logging. The existing error boundary still catches render errors, and per stack.md § Error tracker it may log only the client error code, never route data, storage values, editor code or filenames.

## Engineering decisions recorded here

- An in-repo router, with no router dependency (react-router is acceptable if justified in the PR).
- Paths: `/library`, `/imports`, `/create`. `/` renders Create.
- Create stays mounted and hidden off-route. Leaving Create sends `stop`.
- The narrow-screen drawer is built on the existing Radix dialog.
- `lucide-react` for icons.

## Flagged for `/product` (non-blocking)

- Unknown paths redirect to Create. Product decides if a "not found" page is wanted instead.

## Branches and PRs

| Purpose | Branch | PR target | Status |
|---|---|---|---|
| Product brief, feature doc and this task brief | `docs/collapsible-side-nav-product-brief` | `develop` (no `Closes`) | Open: [#36](https://github.com/wygarner/streusel/pull/36), awaiting human approval |
| Implementation (one PR, five commits) | `new-feature/<N>-collapsible-side-nav`, cut from `develop` **after #36 merges** (`<N>` = the new issue number) | `develop`, `Closes #<N>` | Not started |
