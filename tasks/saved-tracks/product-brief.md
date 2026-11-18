---
title: Saved tracks as .js files in Library and Imports
type: new-feature
issue: null
status: ready-for-engineering-planning
---

# Product brief: Saved tracks

## Problem and intended outcome

Streusel runs locally, but tracks are lost on reload unless the user copies or downloads them by hand. Library and Imports exist (#37) but are empty. This feature lets the user save the code in Create as a `.js` file in folders inside the Streusel project on the machine running it. Library holds hand-written and AI-written tracks. Imports holds converted tracks. Users can find saved tracks there, open them, overwrite them, rename them and delete them.

## Scope

- A **Save** action in Create. The first save asks for a name, with a suggestion that never comes from the uploaded audio's filename. Converted code goes to Imports and everything else goes to Library. Saving the current track again overwrites its file.
- Create shows the current track's name and whether it has unsaved changes. **New** starts a blank track and asks before discarding unsaved changes.
- Library and Imports list the saved tracks by name and last-saved time, newest first. Each has **Open** (loads it into Create without playing it), **Rename** and **Delete** (with confirmation).
- Each track is one plain `.js` file containing exactly the editor's code. Tracks persist across reloads, browsers, restarts and upgrades.

## Non-goals

- Uploading or picking existing `.js` files, or detecting files dropped into the folders by hand.
- Auto-saving conversions, autosave while typing, version history, undo for deletes, or "Save as".
- Moving tracks between sections, folders inside a section, tags or search.
- Sharing, sync, accounts, or per-user libraries.
- Storing any audio, upload filename or details of the source.
- Changes to the player sandbox, the CSP or how the AI key is stored.

## User-visible requirements and acceptance criteria

Full list: [feature doc § Acceptance criteria](../../docs/product-docs/features/saved-tracks/README.md#acceptance-criteria). In summary:

1. Saving from Create puts the track in the right section, with a suggested name that never comes from the upload.
2. A `.js` file with exactly the editor's code appears in that section's folder on the host, and in the list.
3. Saving again overwrites the file. No duplicate is created.
4. A duplicate name in a section is rejected clearly, and no other track is overwritten.
5. Open loads the code without playing it. Unsaved changes are never discarded without confirmation.
6. Rename updates the name and the file. Delete asks for confirmation, then removes both.
7. Tracks survive reload, another browser, a stack restart and an upgrade.
8. A failed action shows an error and loses no editor content.
9. Lists never evaluate code, the sandbox isolation test passes, and opened tracks run only in the player.
10. Track names, code and paths never appear in logs or metrics.
11. The operator token, when enabled, protects the track actions.
12. Empty states are updated. The pages work with the keyboard alone and at phone width.

## Links

- Durable product doc: [Saved tracks](../../docs/product-docs/features/saved-tracks/README.md)
- Issue: none yet
- Builds on: [Side navigation (#37)](../../docs/product-docs/features/side-navigation/README.md)
- [Architecture](../../docs/system-docs/engineering/architecture.md): "saved patterns on the server" is out of scope for v1, and this feature changes that. Also covers audio retention, logging and the sandbox.
- [Stack](../../docs/system-docs/engineering/stack.md): Fastify, compose and the backup row
- [Player sandbox](../../docs/system-docs/engineering/player-sandbox.md)
- [Configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md)

## Assumptions, decisions, open questions, and risks

**Decisions made (product owner, 2026-11-18):**
- Storage is plain `.js` files in folders inside the Streusel project on the host, not browser storage.
- Tracks are saved only by an explicit Save in Create.
- v1 actions are Open, overwrite on Save, Rename and Delete.
- Imports is for converted tracks and Library is for everything else (carried from #37).

**Assumptions:**
- A track's section is fixed when it is first saved and does not change after edits.
- There is one current track in Create, and no "Save as".
- Duplicate names are rejected, not renamed automatically.
- The track folders are git-ignored by default.

**For engineering to decide:** where the folders live and how they are mounted for dev and compose; the API and contract shape; mapping names to filenames and preventing path traversal; atomic writes; size and count limits; how tracks are identified; hosted backup coverage; updating architecture.md, stack.md and configuration-and-secrets.md.

**Open questions:** Should a reworked import be movable to Library, or saved there with "Save as"? Should existing or hand-dropped `.js` files be supported later? Should the app open on Library now?

**Risks:** losing user content if an overwrite, rename or backup goes wrong; writing outside the track folders through a path mistake; track names leaking through logs or commits; architecture.md contradicting the product; file ownership problems with the uid-10001 containers on the host.

## Source request

The product owner wants users of a locally run Streusel to save their Strudel `.js` files into the Streusel project, in Library and Imports. When asked, they chose folders on disk inside the project, saving from Create, and Open, overwrite, Rename and Delete as the v1 actions.
