---
title: "Create: track URLs and unsaved-change warning"
type: enhancement
issue: null
status: ready-for-implementation
---

# Task brief: Create track URLs and unsaved-change warning

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable product doc:** [Create workspace § Track URLs and unsaved-change protection](../../docs/product-docs/features/create-workspace/README.md#track-urls-and-unsaved-change-protection), acceptance criteria 33–40
- **Issue:** none (`issue: null`); planning PR [#138](https://github.com/wygarner/streusel/pull/138) must not close implementation work
- **System contracts:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (localhost-only, saved tracks, logging, temporary audio, AI and sandbox boundaries), [stack.md](../../docs/system-docs/engineering/stack.md) (React/Vite SPA), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (routes never send data to the player), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) (no current-track browser storage)

## Handoff status

The operator requested the product-to-engineering handoff on 2026-11-30. This plan is implementation-ready, but implementation has not started. One web-only implementation PR should follow PR #138; it has no Issue-closing keyword unless an Issue is created first.

## Outcome and scope

Create URLs identify the current saved Library track or Import without exposing its name or code. A URL can be loaded directly or reloaded and resolves through the existing saved-track list/read API. The current dirty-state calculation controls one consistent warning for app navigation, Open, New, Back/Forward and browser-controlled exits.

No API, shared-contract, saved-file layout, database, player, AI, conversion, CI or deployment change is required. The enhancement adds no browser-storage key and no dependency.

## Engineering decisions

### E1. A content-free, client-derived track token

The API has no opaque track ID: a `TrackSummary` contains only `section`, `name` and `savedAt`, and saved files deliberately keep their readable names. Adding a persistent server ID would change the saved-track contract and disk format, which the product brief excludes. Use a deterministic client-derived token instead.

- The canonical URL is `/create?track=<token>`; `/create` remains the untitled/new URL.
- Only Library and Imports can be URL targets. Patterns are not tracks opened as documents.
- `<token>` is `l_` or `i_` followed by the unpadded base64url encoding of the full SHA-256 digest of `section + "\0" + name.normalize("NFC")`.
- Compute it with `window.crypto.subtle.digest`; do not add a hashing package or a secret. Put encoding, parsing and matching in a small `features/tracks/track-url.ts` module.
- The prefix selects the one existing list endpoint to query. Resolve a token by listing that section, deriving each summary's token, matching exactly, then reading the matched name through the existing `GET /tracks/:section/:name` call.
- The full 256-bit digest makes an accidental collision negligible. If no exact match exists, treat the target as unavailable; never choose a partial or first match.
- The token is an opaque navigation handle, not authentication or a public share capability. A person with local access can already list every track. Never log the token, name, code or requested URL from feature code.
- Rename changes the token. An old bookmark then shows the documented unavailable-track state. Overwrite keeps it because the name is unchanged. Delete also makes it unavailable. This is preferable to sidecar metadata, hidden file content or changing the readable `.js` filename contract.

### E2. Extend the existing router; do not add React Router

`lib/router.ts` is a small external-store router used by all navigation. Keep it, but make the location snapshot include `pathname + search` so a Create token change rerenders. `routeFromPath` continues to classify only the pathname.

Add the following router concepts:

- A parsed Create target: base Create, a syntactically valid track token, or an invalid track target. Query keys other than `track` do not become application state; canonical replacements remove them.
- `createPath(token?)`, used everywhere instead of hand-building a query string.
- One registered async navigation guard. It receives current and proposed location snapshots and is active only when Create is visible, the file is dirty, and the target would leave Create or select a different Create document.
- App `navigate()` checks the guard before `pushState`. While a decision is pending, later navigation attempts are ignored. Leave performs the captured transition once; Stay/dismissal performs none.
- `replace()` is guard-free and used only to canonicalize the URL after state has already changed (successful Save, New, rename/delete synchronization, unknown-route redirect). It preserves the current history length.

For same-document Back/Forward, tag every app-owned history entry with a namespaced monotonic index while preserving any existing `history.state` fields. On a blocked `popstate`:

1. Do not notify React of the target.
2. Traverse by the inverse index delta to restore the current entry, suppressing that restoration event.
3. Ask the guard after restoration, so Stay leaves both the URL and rendered state unchanged.
4. On Leave, replay the original delta once with the guard suppressed and notify subscribers only for that final target.

The initial entry is tagged with `replaceState`; every app `pushState` gets the next index. A traversal to another document is not a same-document `popstate` problem and is covered by `beforeunload`. Unit tests must exercise backward and forward cancellation, replay, repeated clicks while a dialog is open, and a cancelled transition followed by an unrelated navigation.

### E3. One warning source and browser-native exits

Keep `useTracks.isDirty` as the only dirty calculation and expose the existing discard confirmation for both replacement actions and the router guard.

- The dialog labels are **Stay** and **Leave without saving**. Closing it is Stay. The safe action keeps initial focus.
- Open and New call the same confirmation before replacing the editor. Do not layer a second router confirmation on Open: fetch and install the selected document first, then navigate to its already-current token with the guard bypassed through state synchronization.
- Internal navigation away from Create warns even though the mounted workspace would otherwise retain its state. Once the user leaves, the dirty in-memory editor remains as today until they explicitly replace it.
- Register `beforeunload` only while Create is active and dirty. Call `preventDefault()` and assign `event.returnValue = ''`; browser wording is intentionally uncontrolled. Remove the listener immediately when clean or inactive.
- Plain in-app links use the custom dialog. Same-tab external links and address-bar navigation use `beforeunload`. Modified links that open a new tab do not unload Create and therefore do not warn.
- Successful Library Save clears dirty state before its URL replacement. Failed Save does not. Import copies remain dirty by definition. A new track is clean only at the existing starter baseline; editing it marks it dirty, and restoring the exact starter clears it. This preserves current `isDirty` behavior and tests.

### E4. URL loading and state synchronization live with `useTracks`

Extend `CurrentTrack` with its derived token for `library` and `import-copy` variants, and add a URL-load state (`idle`, `loading`, `not-found`, `error`) plus Retry/Start-new actions.

- `App` passes the router's parsed Create target into `useTracks` and registers the dirty navigation guard.
- On initial direct load, reload or an accepted Back/Forward to a different token, invalidate the prior document as soon as the location is accepted, clear it to the starter baseline, bump `loadId`, then resolve and read the target. This prevents a discarded dirty file from causing another warning if resolution fails.
- Use a monotonically increasing request generation so a late list/read response cannot replace a newer URL target. No request body or response is logged.
- A valid Library target becomes `{ kind: 'library', name, savedCode, token }`. A valid Import becomes `{ kind: 'import-copy', importName, token }` and is dirty immediately. Both bump `loadId`, clear status and never call Play.
- No token match or a `not_found` read produces `not-found`. A list/read transport or server failure produces `error` with Retry. Neither state displays the token, guesses a track or evaluates code.
- `CreatePage` replaces the workspace with a focused, accessible unavailable/error state while URL resolution is pending or failed. **Start a new track** resets to the starter and replaces the URL with `/create`; Retry repeats the same safe lookup.
- Opening from Library, Imports or the Create panel fetches the track as today, derives its token, installs the document, then pushes its Create URL. It must not be fetched a second time when the URL observer sees the already-current token.
- Successful first Save derives the returned Library summary's token, changes `current`, then replaces the base/Import URL without bumping `loadId`, clearing chat, reloading or warning. Overwrite does not change the token.
- New resets the document and replaces the current URL with `/create`. Insert does not touch `current` or the URL.
- Rename derives and stores the new token for the open item. If Create is visible, replace its URL immediately; if another page is visible, the next navigation to Create canonicalizes to the current token. Delete of the open Library item or a failed overwrite changes it to `new` and canonicalizes Create to the base URL. Deleting an open Import copy keeps the unsaved copy but removes its saved token, so it becomes `new` and uses the base URL.
- When navigating to Create from another page while an in-memory saved document is current, `App` replaces a bare `/create` with that document's canonical URL. This retains the existing mounted-workspace behavior without putting state in storage.

### E5. Security and privacy boundaries remain unchanged

- URL query values never contain track names, code, upload filenames, prompts, chat or API keys. The source section prefix and SHA-256 digest are the only data added to browser history.
- Nothing is written to `localStorage` or `sessionStorage`; the token is navigation state only.
- Existing API routes still receive names because they already do. There is no new server request shape, API log field, shared schema or filesystem metadata.
- Opening, resolving, retrying or canonicalizing a URL never sends `evaluate`, `preview` or any other player message. Code still reaches the opaque-origin player only when Play is pressed.
- The local API remains the only process holding the AI-provider key. This work sends nothing to the AI route or provider.
- Conversion uploads, deletion in `finally`, both one-hour sweeps and every containment setting are untouched.

## Ordered implementation plan

1. **Token helper:** add `features/tracks/track-url.ts` and tests for parsing, stable hashing, section separation, base64url output, no plaintext, exact resolution and no-match behavior.
2. **Router core:** update `lib/router.ts` and `router.test.ts` for search-aware snapshots, Create target parsing/building, guarded push navigation, indexed Back/Forward restoration/replay, guard-free replacement and pending-transition suppression.
3. **Track state:** update `features/tracks/useTracks.tsx` to own canonical tokens, URL loading, stale-request protection, Retry/Start-new, and shared confirmation. Preserve the existing API calls and `isDirty` semantics.
4. **Shell and unavailable UI:** wire the parsed target and navigation guard in `App.tsx`; add the loading/not-found/error presentation to `CreatePage.tsx` or a small `features/tracks/TrackUrlState.tsx` component. Add/remove `beforeunload` from a focused hook such as `lib/useUnsavedChanges.ts`.
5. **Navigation consumers:** update any static Create navigation that can overwrite a canonical current-track URL. Keep real anchor `href`s and modifier-click behavior.
6. **Tests:** extend the web unit/integration and Playwright coverage below. Run the complete web suite because router changes affect every page.
7. **Implementation docs:** update `player-sandbox.md` to say routes may identify a saved item but never send route data to a player; update `configuration-and-secrets.md` to distinguish opaque URL navigation from browser storage; add the URL behavior to the architecture Saved tracks row. Mark the product brief status only in the implementation PR after its behavior ships.

## Likely files

| File | Planned change |
|---|---|
| `apps/web/src/features/tracks/track-url.ts` (new) | SHA-256 token, parser and list resolution |
| `apps/web/src/features/tracks/track-url.test.ts` (new) | Token privacy, stability and matching |
| `apps/web/src/lib/router.ts` | Search-aware location, Create targets, guard, indexed traversal |
| `apps/web/src/lib/router.test.ts` | Push/replace/Back/Forward guard behavior |
| `apps/web/src/lib/useUnsavedChanges.ts` (new, or equivalent) | Guard registration and `beforeunload` lifecycle |
| `apps/web/src/features/tracks/useTracks.tsx` | URL identity/load state, canonical synchronization, shared confirmation |
| `apps/web/src/pages/CreatePage.tsx` | Loading, unavailable and retry/start-new states |
| `apps/web/src/App.tsx` | Route target wiring and bare-Create canonicalization |
| `apps/web/src/features/nav/NavLinks.tsx` and tests | Dynamic canonical Create target if shell canonicalization alone is insufficient |
| `apps/web/src/features/tracks/tracks.test.tsx` | Direct loads, transitions, dirty behavior, privacy |
| `apps/web/e2e/nav.spec.ts`, `tracks.spec.ts` | Real history, dialogs, reload/deep link |
| system docs listed in step 7 | Record the shipped behavior |

**Must not change:** `packages/shared/**`, `apps/api/**`, `workers/**`, migrations, `apps/web/src/{player,protocol,csp.ts}/**`, AI request code, Docker/Compose, CI or deployment files.

## Failure behavior and logging

| Failure | User behavior | Logging |
|---|---|---|
| Invalid or unmatched token | Unavailable-track state; Start a new track | None; do not print token |
| Track deleted between list and read | Same unavailable state | Existing API failure may log safe action/section only; client logs only existing error category if needed |
| List/read network or server failure | Error state with Retry and Start a new track | Existing `logTrackFailure('url-open', code)` category only; never URL, token, name or code |
| SHA-256 unavailable | Error state; no insecure fallback | Safe fixed error category only |
| Cancelled app navigation | Stay on current URL with all state untouched | None |
| History restoration cannot be matched | Stay on the restored current entry; do not guess a delta | Fixed router category at most, with no URL |

There are no new server logs, metrics or alerts. Streusel remains a local single-operator app with no alert routing.

## Database, migration, rollout and rollback

- No database or filesystem migration.
- No browser-storage migration or cleanup.
- The URL format can ship atomically with the web bundle. Old bare Create links continue to open the existing new/in-memory workspace behavior.
- A rollback ignores the query string because the old router classifies by pathname; it opens Create without restoring the saved track. Saved files are unaffected.
- Tokens are intentionally local to the current name. Rename/delete invalidation requires no cleanup.

## Success criteria and test plan

### Unit and integration tests (`pnpm --filter @streusel/web test`)

1. Token generation is deterministic, differs by section/name, uses only the documented alphabet, contains no name substring and resolves only an exact summary.
2. `/create`, valid-token, malformed-token, unknown-query and trailing-slash inputs parse/canonicalize correctly. The router reacts to search changes.
3. Guarded link navigation: Stay/dismiss leaves URL, editor, undo/chat-visible state and playback state untouched; Leave pushes once. A second click while pending cannot queue a later navigation.
4. Indexed Back and Forward: cancel restores the current URL; accept replays the intended delta once; a later unrelated transition is not affected.
5. `beforeunload` is installed only while Create is active and dirty, prevents the event then, and is removed on Save, exact undo, New and navigation away.
6. Direct Library URL lists, matches, reads and loads clean without a player `evaluate`. Direct Import URL loads as an unsaved copy. Reload behavior uses the saved server version.
7. Missing/deleted/malformed tokens show unavailable without displaying the token. Transport failure shows Retry. A stale slower response cannot replace a newer target.
8. Open pushes the canonical URL; first Save and imported-copy Save replace it without reloading or clearing chat; overwrite keeps it; New returns to base; Insert does not change it.
9. Rename updates the canonical token; delete and overwrite-404 remove it while preserving code as unsaved. Old tokens are unavailable.
10. Every code-changing path already covered by manual, Insert, AI, Keys and slider tests drives the same `dirty` boolean and therefore the same guard. Chat/playback/panel changes alone do not.
11. The privacy test still allows only documented storage keys and additionally asserts that the URL contains no seeded track name, code, upload filename, prompt or key.

### Browser tests (`pnpm --filter @streusel/web test:e2e`)

1. Open a seeded Library track, copy its URL into a new page and reload: the same saved code/name returns and no audio starts.
2. Open an Import URL: it is a copy; Save replaces the URL with a Library token and leaves the import unchanged.
3. Dirty internal nav and Back/Forward: Stay keeps the exact URL and code; Leave performs the requested transition once. Forward still works afterward.
4. Dirty reload and same-tab external navigation raise a browser `beforeunload` dialog. Clean reload does not.
5. Missing token shows the unavailable state and Start a new track returns to `/create`.
6. Existing navigation, saved-track, workspace and sandbox specs pass unchanged in behavior; the sandbox test confirms URL loading never evaluates automatically.

### Validation commands

```text
pnpm --filter @streusel/web test
pnpm --filter @streusel/web typecheck
pnpm --filter @streusel/web build
pnpm --filter @streusel/web test:e2e
pnpm exec eslint . --ignore-pattern 'tracks/**'
pnpm exec prettier --check .
git diff --check
```

## Risks and mitigations

- **History loops or duplicate actions:** keep traversal state and suppression in one router module; test both directions and interrupted sequences in jsdom and Chromium.
- **Hash-derived token can be guessed from a known name:** it is not a security capability; localhost users can already list tracks. Full names/code still never enter history. Revisit with a server ID only if public sharing or authentication is introduced.
- **Rename invalidates bookmarks:** explicitly accepted for the client-only design and handled by the unavailable state. The newly renamed current item gets a new canonical URL.
- **Async target races:** generation IDs prevent an old list/read from installing over a later route.
- **Browser warning limits:** tests assert registration and Chromium behavior, but wording and some exit circumstances remain browser-controlled.

## Planning validation (2026-11-30)

- Reviewed the product brief, durable Create and Saved tracks behavior, architecture, stack, player sandbox and configuration constraints.
- Traced the current custom router, navigation links, `useTracks`, dirty-state rules, saved-track API/contracts/storage, Create shell, confirmation dialog, fake API and existing unit/e2e tests.
- Confirmed the client-derived token can be implemented without changing application contracts or stored files.
- `git diff --check` and repository-link checks apply to this documentation commit.
- PR #138's GitHub Actions jobs currently fail before starting any steps (the jobs report no steps and downstream jobs are skipped), so they provide no validation signal. This is external to the documentation change and remains a handoff blocker for merge, not for completing the plan.
