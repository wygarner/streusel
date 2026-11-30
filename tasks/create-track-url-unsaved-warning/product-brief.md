---
title: "Create: track URLs and unsaved-change warning"
type: enhancement
issue: null
status: ready-for-engineering-planning
---

# Product brief: Create track URLs and unsaved-change warning

## Classification

`enhancement`: Create already opens saved tracks, tracks whether the editor is unsaved, and prompts before some replacement actions. This extends that behavior to durable track URLs and every attempt to leave Create.

## Problem and intended outcome

Create's URL does not identify the saved track being edited, so reloading, bookmarking, pasting the URL or opening it in another tab cannot reliably return to that track. The current unsaved-change prompt covers Open but does not consistently protect work when the user refreshes or leaves Create.

After this enhancement, a saved Library track or Import opened in Create has a stable, content-free URL. The same dirty state shown in the toolbar protects the user before navigation, refresh or exit can discard work.

## Scope

- Represent the currently opened saved Library track or Import in Create's URL with an opaque identifier.
- Load that item when its URL is opened or reloaded, without playing it.
- Move from an Import URL or base Create URL to the new Library track URL after a successful Save.
- Return to the base Create URL on New; leave the URL unchanged on Insert.
- Show a clear not-found state for a deleted or unavailable track URL.
- Warn on app-controlled navigation away from Create, Back/Forward to another page or track, New, Open, refresh, address changes, and tab/window/browser exit whenever the existing dirty state says the file is unsaved.
- Use Stay and Leave without saving for app-controlled navigation. Use the browser's native warning for browser-controlled refresh and exit.
- Keep the dirty indicator, replacement confirmations and leave-page warning consistent across edits, undo, successful and failed saves, imported copies and untitled work.

## Non-goals

- Putting code, names, upload filenames, prompts, chat or draft content in the URL.
- Public sharing, cross-instance links, accounts or authorization through a URL.
- Persisting an unsaved draft or chat in browser storage.
- Custom text for browser-native refresh and exit warnings.
- Changes to saved-track storage or API contracts, the player sandbox, AI-provider access, conversion, upload retention, CI or deployment. Engineering must raise a separate scoped decision if implementation proves any contract change is necessary.

## User-visible requirements and acceptance criteria

The complete normative behavior is in [Create workspace § Track URLs and unsaved-change protection](../../docs/product-docs/features/create-workspace/README.md#track-urls-and-unsaved-change-protection), acceptance criteria 33–40. In summary:

1. Opening a saved Library track or Import puts only an opaque identifier in Create's URL; Insert does not change it.
2. Saving new or imported work updates the URL to the resulting Library track without reloading, warning, losing state or playing.
3. A valid track URL opens or reloads the saved item without playback. An unavailable item gets a clear not-found state and start-new action.
4. With no unsaved changes, navigation and exit proceed without warnings.
5. With unsaved changes, all actions that leave Create or replace its file warn first. Stay or dismissal preserves the URL and every in-memory workspace state; Leave without saving performs the original action once.
6. Browser-controlled refresh and exit use the browser's native warning and wording.
7. The warning uses the same dirty state as the toolbar across every code-changing path. Successful Save or restoring the saved contents clears it; failed Save does not. Chat, playback and UI preferences alone do not trigger it.
8. No code is evaluated or played, no new data reaches the server or AI provider, and no track content enters URLs, logs or browser storage.

## Links

- Durable product doc: [Create workspace](../../docs/product-docs/features/create-workspace/README.md#track-urls-and-unsaved-change-protection)
- Related product doc: [Saved tracks](../../docs/product-docs/features/saved-tracks/README.md)
- [Architecture](../../docs/system-docs/engineering/architecture.md): localhost-only boundary, saved tracks, logging, temporary audio, AI-provider key and opaque-origin player
- [Stack](../../docs/system-docs/engineering/stack.md): React/Vite SPA and client boundaries
- [Player sandbox](../../docs/system-docs/engineering/player-sandbox.md): routes carry no player data; saved tracks never auto-play
- [Configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md): browser-storage limits and secrets
- GitHub Issue: none found as of 2026-11-30 (`issue: null`)

## Decisions already made

- **Operator, 2026-11-30:** store the current track in Create's URL.
- **Operator, 2026-11-30:** warn when a user refreshes or navigates away from Create with unsaved changes.
- The URL represents both Library tracks and Imports, because both are saved items that Create can open. Saving an imported copy changes the URL to its new Library track.
- App-controlled navigation uses Stay and Leave without saving; browser-controlled exits use the browser-native warning.

## Assumptions

- “Track in the URL” means an opaque saved-item identifier, not the track's code or name.
- The toolbar's existing unsaved indicator is the product source of truth for all warnings.
- Internal navigation is warned even though Create currently retains in-memory state while the SPA remains open; the operator explicitly asked to warn when navigating away from Create.
- A URL is a bookmark/deep link on the same localhost instance, not a public share link.

## For engineering to decide

- URL shape, opaque identifier format, and how stable identity behaves across rename and delete.
- Router/history synchronization, browser lifecycle integration, and prevention of cancelled-navigation loops or duplicate actions.
- Initial loading and error-state mechanics.
- How the shared dirty state is derived and reused by the toolbar, Open/New confirmation and leave-page protection.
- Whether the existing saved-track contract already exposes a suitable opaque identity. Any proposed API or shared-contract change requires explicit engineering planning and must preserve the documented privacy boundaries.

## Open product questions

None. The assumptions above are ready for engineering validation; return to product only if a current saved item cannot be addressed without exposing its name or content.

## Risks

- Browser-native exit warnings are deliberately generic and may not appear in every browser circumstance.
- Incorrect history coordination could navigate after Stay, trap Back/Forward, or run an action twice.
- A URL based on a name or code could leak user content into browser history or logs.
- A renamed or deleted track could make an old bookmark stale; the identifier and not-found state must handle that predictably.
- Dirty-state drift between the toolbar and navigation warning could either lose work or produce unnecessary warnings.

## Source request

The product owner asked for the current track to be stored in Create's URL and for a warning when someone refreshes or navigates away from Create while there are unsaved changes. No track content, filenames, keys, prompts, tokens or other sensitive input is included here.
