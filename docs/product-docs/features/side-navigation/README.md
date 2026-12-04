# Side navigation: Library, Imports, Create

**Issue:** [#37](https://github.com/wygarner/streusel/issues/37)  
**Status:** Implemented (PR for #37) ([product brief](../../../../tasks/collapsible-side-nav/product-brief.md), [task brief](../../../../tasks/collapsible-side-nav/task-brief.md))

## User problem and outcome

All of Streusel is on one page today: audio conversion, the editor, the player and AI writing are stacked together. That page has no room to grow. Users need a stable structure that separates *making* a track from *finding* tracks they have already made or converted, so a saved-tracks feature can be added later without redesigning the app.

This feature adds a collapsible side navigation with three destinations. The current single page becomes **Create**. **Library** and **Imports** are added as destinations, but for now they explain that tracks are not saved yet. **Saving tracks is not part of this feature.**

The target user is the operator running Streusel on their own machine. Nothing about accounts or identity changes.

## Pages

| Page | Purpose (long term) | Behavior in this feature |
|---|---|---|
| **Library** | Tracks the user created (hand-written or AI-written) | Empty state here; saved-track lists since [#40](../saved-tracks/README.md) |
| **Imports** | Tracks produced by the Audio-to-Strudel conversion | Empty state here; conversion and saved imports since [#40](../saved-tracks/README.md) |
| **Create** | The studio where users make new tracks | Today's app, unchanged: audio conversion, editor, sandboxed player, *Write with AI* |

## Product behavior

### Navigation

- A side navigation on the left of every page lists **Library**, **Imports** and **Create**, in that order. Each item has an icon and a text label.
- The current page is visibly marked as active in the navigation, and that marking is also exposed to assistive technology.
- A toggle collapses the navigation to an icon-only rail and expands it again. In the collapsed state, each item still has an accessible name and shows its label on hover or focus. The toggle states whether the menu is expanded.
- The collapsed or expanded choice is remembered in this browser across reloads. *(Assumption: see Decisions.)*
- On narrow screens (phone width), the navigation starts collapsed or hidden behind a menu control, so the page never scrolls sideways and content is never covered without a way to dismiss it.
- Everything in the navigation can be reached and operated with the keyboard alone.
- Each page has its own address. Reloading keeps the user on the same page, and the browser's Back and Forward buttons move between pages. Opening the app with no page in the address lands on **Create**. An address that matches no page also redirects to **Create**.
- The AGPL source link stays visible on every page.
- No page shows a login or token prompt. Streusel is localhost-only and has no authentication ([#57](https://github.com/wygarner/streusel/issues/57)).

### Create

- Create keeps the current behavior exactly: audio conversion with its stage-aware states, the editor, the sandboxed player, copy and download, and *Write with AI*.
- While the app stays open, moving to Library or Imports and back to Create keeps the editor's current code and the progress of any running conversion. A reload still starts fresh, as it does today.
- Playback may stop when the user leaves Create. *(Assumption.)*

### Library and Imports

> **Superseded by [Saved tracks](../saved-tracks/README.md) (#40).** These pages shipped here as empty states. Saved tracks replaced them with real lists, moved audio conversion to Imports, and rewrote the empty states. The rules below about uploads still apply.

- Imports shows no upload history, filenames or past jobs: only saved tracks.

### Later changes

- **Create collapses the nav (#46).** Opening Create shows the icon rail without changing the remembered preference, and the source link moved from the page footer into the nav. See [Create workspace](../create-workspace/README.md).

## Non-goals

- Saving, listing, renaming or deleting tracks, whether on the server or in the browser. This will be a separate feature, and it will need a privacy and architecture decision. Now specified in [Saved tracks](../saved-tracks/README.md).
- New API endpoints, database changes, or changes to the conversion job API, worker or retention policy.
- Importing Strudel code from files, or any new import source.
- Search, filtering, settings pages, account or profile menus, or more navigation destinations.
- Any change to the player sandbox, the CSP, or how the AI key is stored.
- A redesign of the Create studio beyond fitting it into the new layout.

## Acceptance criteria

1. Every page shows the side navigation with Library, Imports and Create, and the current page is marked active both visually and for assistive technology.
2. The user can collapse the navigation to an icon-only rail and expand it again. When collapsed, every item still has an accessible name.
3. The collapsed or expanded state survives a reload in the same browser.
4. Each page has its own URL. Reload, Back and Forward behave as described. A URL with no page opens Create.
5. Create behaves exactly as the current app does, and the existing web-app and AI tests still pass, including the player-sandbox isolation test.
6. Leaving Create for another page and coming back keeps the editor code and any running conversion while the app stays open.
7. Library and Imports show the empty states described above, each with a working action to Create. Neither page makes a request to the Streusel API, and neither shows a filename, track name or pattern.
8. The navigation works with the keyboard alone, and at phone width it causes no horizontal scrolling.
9. The AGPL source link is reachable from every page.

## Privacy and security

- **Audio stays temporary.** Nothing in this feature stores, lists or shows uploads or filenames. The Imports empty state must not create a history of uploads.
- **The AI key stays on the server.** The Anthropic key is held only by the local server ([Server-managed Create AI](../server-managed-create-ai/README.md)). The navigation and pages never receive, store or expose it.
- **Untrusted code stays sandboxed.** Patterns still run only in the opaque-origin player iframe. Moving between pages must not give the player same-origin access or run pattern code in the parent app.
- **Browser storage.** The only new stored value is the collapsed or expanded preference: one non-sensitive flag. It holds no track, pattern, filename or prompt. Engineering adds it to the browser-storage table in [configuration-and-secrets.md](../../../system-docs/security/configuration-and-secrets.md), because that table currently says nothing else is stored.

## Decisions and assumptions

- **Decision (product owner, 2026-11-18):** This feature delivers the navigation and the three pages only. Library and Imports are empty states. Saving tracks is deferred to a separate feature.
- **Decision (product owner, 2026-11-18):** "Imports" means tracks produced by the Audio-to-Strudel conversion. "Library" means tracks created by hand or with AI.
- **Decision (product owner, 2026-11-18):** An unknown address redirects to Create. There is no "not found" page.
- **Assumption:** The app opens on Create, since Library and Imports have no content yet. Revisit this once saving exists.
- **Assumption:** Audio conversion starts from Create, not from Imports. *Superseded by [Saved tracks](../saved-tracks/README.md): conversion moves to Imports.*
- **Assumption:** The collapsed or expanded preference is remembered in this browser. If engineering prefers not to add a storage key, a preference that lasts only for the session is acceptable.
- **Assumption:** Playback may stop when the user leaves Create. Editor code and a running conversion must survive the page change.
- **Engineering decision:** The choice of routing approach, how the URL scheme is structured, how state is kept across pages, the responsive pattern for narrow screens, the icons, and how the navigation is built with the existing shadcn/ui components.

## Open product questions

- When saving exists, should the app open on Library instead of Create?
- Should Imports eventually also host the action that starts an audio conversion?

## Risks

- Empty pages can feel unfinished, or can suggest that tracks were lost. The empty-state text must say clearly that nothing has been saved yet.
- Restructuring the app shell could disturb the player iframe or the conversion polling. The existing isolation and conversion tests are the guard.
- Users may expect a running conversion or playing audio to continue in the background. The rules above define what persists across pages.

## Related constraints

- [Architecture: no saved patterns in v1, no audio retention, sandbox](../../../system-docs/engineering/architecture.md)
- [Stack: React + Vite SPA, shadcn/ui](../../../system-docs/engineering/stack.md)
- [Player sandbox](../../../system-docs/engineering/player-sandbox.md)
- [Configuration and secrets: browser storage](../../../system-docs/security/configuration-and-secrets.md)
- [Web app feature](../web-app/README.md) · [AI-assisted track creation](../ai-assisted-track-creation/README.md)
