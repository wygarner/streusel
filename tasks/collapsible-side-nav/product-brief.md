---
title: Collapsible side navigation (Library, Imports, Create)
type: new-feature
issue: 37
status: ready-for-engineering-planning
---

# Product brief: Collapsible side navigation

## Problem and intended outcome

All of Streusel is on one page. This feature adds a collapsible side navigation with three pages, so making tracks is separate from finding them and track saving can be added later without another redesign. The current app becomes **Create**. **Library** and **Imports** ship as clear empty states.

## Scope

- A side navigation on every page with Library, Imports and Create. It shows the active page, collapses to an icon-only rail, and the collapsed or expanded choice is remembered in this browser.
- A separate URL for each page, with working reload, Back and Forward. A URL with no page opens Create.
- Create works exactly as the app does today. Editor code and a running conversion survive moving between pages while the app stays open.
- Library and Imports show empty states that explain tracks are not saved yet, with an action that goes to Create.
- Usable with the keyboard alone and at phone width. The AGPL source link is on every page.

## Non-goals

- Saving, listing or managing tracks anywhere, whether on the server or in the browser.
- API, database, worker, retention, sandbox, CSP or AI-key changes.
- Importing code files, search, settings pages or more destinations.

## User-visible requirements and acceptance criteria

See [the feature doc § Acceptance criteria](../../docs/product-docs/features/side-navigation/README.md#acceptance-criteria). In summary:

1. The navigation appears on every page, with the active page marked both visually and for assistive technology.
2. Collapse and expand work, items keep accessible names when collapsed, and the state survives a reload.
3. Each page has its own URL. Reload, Back and Forward work, and the root URL opens Create.
4. Create is unchanged, and the existing web, AI and player-isolation tests pass.
5. Editor code and a running conversion survive moving between pages.
6. Library and Imports show the empty states with an action to Create. They make no API requests and show no filenames, track names or patterns.
7. The navigation works with the keyboard alone, and there is no horizontal scrolling at phone width.
8. The AGPL source link is reachable from every page.

## Links and constraints

- Durable product doc: [Side navigation](../../docs/product-docs/features/side-navigation/README.md)
- Issue: [#37](https://github.com/wygarner/streusel/issues/37)
- [Architecture](../../docs/system-docs/engineering/architecture.md): saved patterns are out of scope for v1; audio retention and sandbox rules
- [Stack](../../docs/system-docs/engineering/stack.md): React + Vite SPA, shadcn/ui
- [Player sandbox](../../docs/system-docs/engineering/player-sandbox.md)
- [Configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md): add the navigation-preference key to the browser-storage table

## Assumptions, decisions, open questions, and risks

**Decisions made (product owner):**
- Scope is the navigation plus empty Library and Imports pages. Track saving is a separate future feature.
- "Imports" means Audio-to-Strudel conversions. "Library" means tracks created by hand or with AI.
- An unknown URL redirects to Create. There is no "not found" page.

**Assumptions:**
- The app opens on Create.
- Audio conversion stays in Create.
- The navigation preference is remembered in this browser as a single non-sensitive flag. A session-only preference is an acceptable fallback.
- Playback may stop when the user leaves Create.

**For engineering to decide:** the routing approach and URL scheme, how state is kept across pages, the responsive pattern for narrow screens, the icons, and which components to use.

**Open questions (do not block this work):** Should the app open on Library once saving exists? Should Imports eventually host the action that starts a conversion?

**Risks:**
- Empty pages may read as unfinished or as lost data. The text must be clear.
- Restructuring the app shell could affect the player iframe or conversion polling.
- The new storage key must stay a single non-sensitive flag.

## Source request

The product owner asked for a collapsible side navigation with three pages: Library for created tracks, Imports for imported tracks, and Create for the studio. When asked, they chose to defer saving tracks and defined "imports" as audio conversions.
