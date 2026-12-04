---
title: Create workspace — full-screen editor with Chat, Tracks, Patterns and Imports panel
type: new-feature
issue: 46
status: ready-for-engineering-planning
---

# Product brief: Create workspace

## Problem and intended outcome

Create gives the editor only part of the screen, and the user's other material is on other pages. Create also offers only a one-shot AI form. To reuse earlier work or keep refining with the AI, the user has to leave the track they're writing.

**Outcome:** Create becomes a full-screen workspace.

- Opening it collapses the side navigation to its rail.
- The editor fills the content area.
- A resizable right-hand panel has four tabs:
  - **Chat:** a multi-turn AI agent that edits the current file;
  - **Tracks:** Library tracks, with Insert and Open;
  - **Patterns:** a new collection of user-saved snippets, with Insert, Rename and Delete;
  - **Imports:** converted tracks, with Insert and Open-as-copy.

## Scope

- Collapse the nav automatically on arrival at Create, without changing the remembered nav preference.
- Full-height editor with a compact toolbar holding every existing Create control. The controls move; none are removed.
- A right panel that can be resized with the mouse and keyboard and can be hidden. Its width and visibility are remembered in the browser. At phone width it becomes a sheet.
- **Chat:**
  - replaces *Write with AI*;
  - multi-turn, with the current file sent as context on every turn;
  - changes stream into the editor directly, one undo step each;
  - Revert for the latest AI change, and Stop;
  - the conversation is in memory only and cleared by New, Open, Clear chat or reload.
- **Tracks and Imports tabs:** search, **Insert** at the cursor or in place of the selection, and **Open**, with the same rules as the Library and Imports pages.
- **Patterns:**
  - Save as pattern, from a selection;
  - stored on the instance like tracks but separate from them;
  - list with text preview and search;
  - Insert, Rename, Delete.

## Non-goals

- Changes to conversion, AI providers, key storage, the player sandbox or the CSP.
- Saved chat history, diff-and-approve AI edits, or giving the agent other tracks, patterns or sounds as context.
- Several open files, a file tree, editing a pattern in place, built-in starter snippets, or a Patterns page.
- Renaming or deleting tracks and imports from the panel.
- Playing or previewing anything from the panel.

## User-visible requirements and acceptance criteria

See [the feature doc § Acceptance criteria](../../docs/product-docs/features/create-workspace/README.md#acceptance-criteria) (26 criteria). In summary:

1. Create collapses the nav on arrival in every navigation path, and the stored nav preference is not changed.
2. Editor and panel fill the screen. Every existing control works from the toolbar, and existing tests pass.
3. The panel can be resized (mouse and keyboard) and hidden, its state survives a reload, its tabs are accessible and keep their state, and it works at phone width.
4. Chat works over several turns using the current file. Changes stream in, never auto-play, can be undone and reverted, and stopping restores the file.
5. Chat content and the key never reach the Streusel API, logs, browser storage or the player.
6. Insert is exact, happens at the cursor, is one undo step, and never plays. Open matches the Library and Imports pages.
7. Patterns can be saved from a selection with validated, unique names, and listed, searched, inserted, renamed and deleted. They persist on the instance and stay separate from tracks.
8. No tab evaluates code, and the sandbox isolation e2e passes. The page works with the keyboard alone.

## Links

- Durable product doc: [docs/product-docs/features/create-workspace/README.md](../../docs/product-docs/features/create-workspace/README.md)
- Issue: [#46](https://github.com/wygarner/streusel/issues/46)
- Related product docs: [side-navigation](../../docs/product-docs/features/side-navigation/README.md), [saved-tracks](../../docs/product-docs/features/saved-tracks/README.md), [ai-assisted-track-creation](../../docs/product-docs/features/ai-assisted-track-creation/README.md), [strudel-sound-parity](../../docs/product-docs/features/strudel-sound-parity/README.md)
- System docs: [architecture.md](../../docs/system-docs/engineering/architecture.md), [stack.md](../../docs/system-docs/engineering/stack.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)

## Decisions already made (Wyatt, 2026-11-19)

- The layout: nav collapses on arrival, and the page is a full-screen editor plus a resizable right panel with the tabs Chat, Tracks, Patterns and Imports.
- **Patterns = user-saved snippets.** This is a new collection stored on the instance. There are no built-in snippets in v1.
- **Tracks and Imports offer both Insert** (at the cursor or in place of the selection) **and Open** (replace the current file).
- **Chat applies changes directly**, with undo. There is no diff approval step.
- Carried from #8: Anthropic only, the key stays in the browser, AI output never auto-plays, and there is no prompt or completion history.

## Assumptions

- The automatic collapse doesn't change `streusel.navCollapsed`. If the user expands the nav on Create, it stays expanded until they leave.
- Panel width and visibility are remembered in the browser. The selected tab, search text and chat are not.
- Revert covers only the latest AI change, and only while the user hasn't edited the file by hand since. Stop restores the file to how it was before that reply. The editor is read-only while a reply streams.
- New, Open and Clear chat clear the conversation.
- Save as pattern needs a selection. Patterns can't be edited in place in v1.
- An Insert in the middle of a line starts on a new line.
- Patterns are plain files on the instance, kept apart from Library and Imports, excluded from git, and backed up like tracks.

## Open questions

1. Should the agent be told about the editor selection in a later version?
2. Should the agent see saved patterns or the sound list? That would send more user content to the provider.
3. Should patterns later get their own page with edit-in-place?
4. Should the app's default page change now that Create is a workspace? (Carried from #37 and #40.)

## Risks

- Depends on the saved-tracks web client (#40, PR 2), which hasn't merged yet.
- If undo or Revert fails while AI changes are applied directly, the user can lose work.
- Multi-turn chat sends the current file to the provider on every turn, with the user's own key and on the user's action.
- Patterns are a second stored collection, with the same path, logging and backup risks as tracks.
- The full-height layout is tight on small laptops and phones.

## Source request (summarized)

Wyatt asked for a redesigned Create page. Opening it collapses the nav menu. The content is a full-screen code editor plus a resizable side panel on the right with the tabs Chat, Tracks, Patterns and Imports. Chat talks to an AI agent that changes the file. The other tabs browse their kind of item and insert it.
