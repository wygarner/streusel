---
title: Saved tracks as .js files in Library and Imports, with conversion on Imports
type: new-feature
issue: 40
status: ready-for-engineering-planning
---

# Product brief: Saved tracks

## Problem and intended outcome

Streusel runs locally, but tracks are lost on reload unless the user copies or downloads them by hand. Library and Imports exist (#37) but are empty. This feature saves Strudel tracks as `.js` files in folders inside the Streusel project on the machine running it:

- **Imports** becomes where audio conversion happens. Every finished conversion is saved there automatically.
- **Library** holds tracks written in Create, by hand or with AI, which the user saves explicitly.

Users can open, overwrite, rename and delete saved tracks.

## Scope

- **Conversion moves to Imports.** The existing audio-to-Strudel flow moves from Create to Imports without changing how it works. Create no longer has conversion controls.
- **Conversions are saved automatically.** A successful conversion becomes a new Imports track with a generated name, such as `Import 2026-11-18 14:32`, that never comes from the upload's filename and never clashes with or overwrites another track. It is not opened or played automatically. It is still saved if the user has gone to another page. If saving fails, the user is told and can still open or download the code.
- **Save in Create.** The first save asks for a name, with a suggestion, and every track saved from Create goes to Library. Saving a Library track again overwrites its file.
- **Imports are read-only.** Opening an import loads an unsaved copy into Create. Its first Save always creates a new Library file, even with no edits, and the import is never overwritten. Imports can still be renamed and deleted (assumption).
- Create shows the current track's name and whether it has unsaved changes. **New** asks before discarding unsaved changes.
- Library and Imports list tracks by name and last-saved time, newest first. Each has **Open** (loads it into Create without playing it; an import opens as a copy), **Rename** and **Delete** (with confirmation).
- Each track is one plain `.js` file containing exactly its code. Tracks persist across reloads, browsers, restarts and upgrades.

## Non-goals

- Uploading or picking existing `.js` files, or detecting files dropped into the folders by hand.
- Autosave while typing in Create, version history, undo for deletes, or "Save as".
- Moving tracks between sections, folders inside a section, tags, search or bulk actions.
- Changes to conversion itself: limits, formats, models, the worker or audio retention.
- Sharing, sync, accounts or per-user libraries.
- Storing any audio, upload filename or job history.
- Changes to the player sandbox, the CSP or how the AI key is stored.

## User-visible requirements and acceptance criteria

Full list: [feature doc § Acceptance criteria](../../docs/product-docs/features/saved-tracks/README.md#acceptance-criteria). In summary:

1. Conversion starts from Imports with the same behavior as before, and Create has no conversion controls.
2. A successful conversion is saved automatically as a uniquely named Imports track whose name never comes from the upload. It is not opened or played.
3. A conversion that finishes while the user is on another page is still saved. If saving fails, the code can still be opened or downloaded.
4. Save in Create sends new tracks to Library, and a matching `.js` file appears on the host.
5. Saving a Library track again overwrites its file. No duplicate is created. Saving code opened from an import always creates a new Library file, and the import file is never modified.
6. A duplicate name the user enters is rejected, and nothing is overwritten.
7. Open loads the code without playing it. Unsaved changes are never discarded without confirmation.
8. Rename and Delete (with confirmation) update both the list and the file.
9. Tracks survive reload, another browser, a restart and an upgrade.
10. A failed action shows an error and loses no content.
11. The lists never evaluate code, and the sandbox isolation test passes.
12. Track names, code and paths never appear in logs. Imports shows no filenames or job history.
13. The operator token, when enabled, protects the track actions.
14. The empty states are updated, and the pages work with the keyboard alone and at phone width.

## Links

- Durable product doc: [Saved tracks](../../docs/product-docs/features/saved-tracks/README.md)
- Issue: [#40](https://github.com/wygarner/streusel/issues/40)
- Builds on: [Side navigation (#37)](../../docs/product-docs/features/side-navigation/README.md) and [Web app](../../docs/product-docs/features/web-app/README.md) (the conversion flow being moved)
- [Architecture](../../docs/system-docs/engineering/architecture.md): "saved patterns on the server" is out of scope for v1, and this feature changes that. Also covers audio retention, logging and the sandbox.
- [Stack](../../docs/system-docs/engineering/stack.md): Fastify, compose and the backup row
- [Player sandbox](../../docs/system-docs/engineering/player-sandbox.md): the frame lives on Create, and the conversion UI leaves Create
- [Configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md)

## Assumptions, decisions, open questions, and risks

**Decisions made (product owner, 2026-11-18):**
- Storage is plain `.js` files in folders inside the Streusel project on the host.
- Audio conversion moves from Create to Imports.
- Every successful conversion is saved to Imports automatically. Tracks written in Create are saved only when the user clicks Save, and go to Library.
- v1 actions are Open, overwrite on Save (Library only), Rename and Delete.
- Imports are read-only. Opening one and saving it always creates a new Library file.

**Assumptions:**
- Imports can still be renamed and deleted. Only their code is locked.
- The suggested name for a copy of an import is based on the import's name.
- A finished conversion stays on Imports and is not opened or played.
- A conversion is saved only if the app is open when it finishes, as today, where a reload loses a running conversion.
- Tracks never move between sections.
- User-entered duplicate names are rejected. Generated names are made unique automatically.
- The track folders are git-ignored by default.

**For engineering to decide:** where the auto-save runs and how a crash between finishing the conversion and saving the track is handled; how conversion state moves to the Imports page; where the folders live and how they are mounted for dev and compose; the API and contract shape; mapping names to filenames and preventing path traversal; atomic writes; limits; how tracks are identified; hosted backup coverage; updating architecture.md, stack.md, configuration-and-secrets.md and player-sandbox.md.

**Open questions:** Should existing or hand-dropped `.js` files be supported later? Should Imports get a bulk delete or an option to turn auto-save off?

**Risks:** losing user content if an overwrite, rename or backup goes wrong; writing outside the track folders through a path mistake; track names leaking through logs or commits; auto-saved conversions cluttering Imports; file ownership problems with the uid-10001 containers on the host.

## Source request

The product owner wants users of a locally run Streusel to save their Strudel `.js` files into the Streusel project, in Library and Imports. When asked, they chose folders on disk inside the project, Save from Create, and Open, overwrite, Rename and Delete. They then asked for the convert-audio flow to move to the Imports page, with every finished conversion saved to Imports automatically. Finally, they decided imports are read-only: opening one in Create and saving it always creates a new Library file.
