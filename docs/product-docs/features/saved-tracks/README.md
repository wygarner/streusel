# Saved tracks: Library and Imports

**Issue:** none yet  
**Status:** Product brief ready for engineering planning ([product brief](../../../../tasks/saved-tracks/product-brief.md))  
**Builds on:** [Side navigation](../side-navigation/README.md) (#37), which shipped Library and Imports as empty states.

## User problem and outcome

Streusel is designed to run locally. Today a track disappears when the page reloads unless the user copies it or downloads it by hand. Library and Imports exist in the navigation but have nothing in them.

With this feature, the user can save the track in Create as a `.js` file on the machine that runs Streusel. Hand-written and AI-written tracks go to **Library**. Tracks from an audio conversion go to **Imports**. The user can then find a saved track, open it in Create, keep editing it, rename it or delete it. Because the tracks are plain files in the Streusel project, the user can also see them, back them up or put them under version control without Streusel.

## Target user

The person running Streusel on their own machine: the single user of the hosted instance, or a self-hoster and whoever they let in. There are no accounts. Anyone who gets past the instance's access gate sees and manages the same saved tracks.

## Product behavior

### Saving from Create

- Create has a **Save** action next to the existing Copy and Download actions.
- The first time a track is saved, the user gives it a name. Streusel suggests one, and the user can change it before confirming.
  - The suggested name must **never** come from the uploaded audio's filename. Example: `Import 2026-11-18 14:32`, or `Track 2026-11-18 14:32`.
- Where a saved track goes:
  - **Imports**, when the current code came from an audio conversion in this session.
  - **Library**, for everything else: hand-written, pasted or AI-written code.
  - *(Assumption)* A track keeps its section after the user edits it. A converted track that has been reworked by hand stays in Imports. Changing a track's section is not part of v1.
- Once saved or opened, the track is the **current track**. Create shows its name and whether it has unsaved changes.
- Saving the current track again **overwrites its file** with the editor's contents, without asking.
- To start from a blank editor, the user chooses **New**. If the current track has unsaved changes, Streusel asks before discarding them. *(Assumption: see Decisions.)*
- If the name is already taken in that section, Streusel says so and asks for another name. It never overwrites a different track silently.
- If saving fails (for example, the disk is full or the folder can't be written), the user sees a clear error and the editor keeps its code. Streusel never says a track was saved when it wasn't.
- Saving never plays the track or sends it to the player.

### Library and Imports pages

- Each page lists the saved tracks in its section, showing the name and the time it was last saved, with the most recently saved first.
- When a section is empty, the page keeps an empty state, now worded as "nothing saved yet" with a way to Create. It no longer says that Streusel does not save tracks.
- For each track, the user can:
  - **Open:** loads the code into Create's editor and makes it the current track. It does **not** play automatically, and the user presses Play as they do today. If Create has unsaved changes, Streusel asks first.
  - **Rename:** the same naming rules apply as when saving. If the track is open in Create, the new name shows there.
  - **Delete:** asks for confirmation first, then removes the file. If the track was open in Create, the editor keeps its code but the track is no longer saved, so Save asks for a name again.
- The lists never run or preview the code. A track's code only runs in the sandboxed player, after the user opens it and presses Play.

### Files on disk

- Each saved track is one plain `.js` file containing exactly the editor's code, in a Library folder or an Imports folder inside the Streusel project on the machine running Streusel.
- File names are based on the track name and are safe to use on macOS and Linux.
- Saved tracks survive reloads, browser changes, restarts of the app or containers, and upgrades to a new release.
- *(Assumption)* The folders are not committed to the Streusel repository by default, so personal tracks never end up in a commit or in the public copy of the repo.

## Non-goals

- Picking or uploading existing `.js` files from the user's computer, or importing files dropped into the folders by hand. This was not chosen for v1.
- Auto-saving conversions, autosave while typing, version history or undo for deletes.
- Moving a track between Library and Imports, folders inside a section, tags, search or sorting options.
- Sharing, public links, sync between machines, or accounts and per-user libraries.
- Storing anything about the source audio: no audio, original filename, artist or track title from the upload.
- Previewing or playing tracks from the Library or Imports lists.
- Changes to the player sandbox, the CSP, or how the AI key is stored.

## Acceptance criteria

1. From Create, the user can save the current code with a name. Converted code goes to Imports and everything else goes to Library. The name suggested for a conversion never contains the uploaded file's name.
2. After saving, a `.js` file with exactly the editor's code exists in that section's folder on the machine running Streusel, and the track appears at the top of the matching page.
3. Saving an opened or already-saved track again overwrites that file. No duplicate is created.
4. A duplicate name in the same section is rejected with a clear message, and no existing track is overwritten.
5. Opening a track loads its code into Create without playing it. Unsaved changes in Create are never discarded without confirmation.
6. Rename changes the name shown and the file on disk. Delete asks for confirmation, then removes the file and the list entry.
7. Saved tracks are still there after a reload, in another browser on the same instance, and after the stack is restarted or upgraded.
8. A failed save, rename or delete shows an error and loses no editor content.
9. Library and Imports never run pattern code. The player-sandbox isolation test still passes, and opened tracks run only in the opaque-origin player.
10. Track names, track code and file paths never appear in logs, metrics or error reports. Logs record only the action and its outcome.
11. When the operator token is enabled, the track actions require it, as every other API action does.
12. Empty sections show the updated empty state. The pages work with the keyboard alone and at phone width.

## Privacy and security

- **Audio stays temporary.** This feature saves only Strudel code. It must not keep audio, upload filenames or any other details of the source file. Default names must not come from the upload.
- **The AI key stays in the browser.** Saving and opening must not read, store or send the Anthropic key or the operator token. Saved files contain only the code the user can see in the editor.
- **Untrusted code stays sandboxed.** Saved files are untrusted code, whether they came from the user, the AI or a conversion, and could have been edited on disk outside Streusel. They must only ever be evaluated in the player sandbox. The app must never evaluate them, and listing tracks must not evaluate them either.
- **New stored data.** This reverses the v1 rule "no saved patterns on the server" ([architecture.md § Out of scope](../../../system-docs/engineering/architecture.md#out-of-scope-for-v1)), but only for tracks the user explicitly saves on their own instance. Track names may contain artist or song names, so they are treated like filenames: never logged.
- **Access.** There are no accounts. Anyone past the instance's gate (ngrok OAuth on the hosted instance, `OPERATOR_TOKEN` for self-hosters) can list, open, change and delete every saved track. That is acceptable for single-user, local use.
- **Derivative works.** Imported tracks may be derived from someone else's recording. They stay private on the operator's machine, and there is no sharing.
- **Backups.** The hosted instance's backup plan covers only Postgres today. Saved tracks are user content that cannot be regenerated, so engineering must make sure the hosted backup covers them, or say clearly that it does not.

## Decisions and assumptions

- **Decision (product owner, 2026-11-18):** Tracks are saved as plain `.js` files in folders inside the Streusel project on the machine running Streusel, not in browser storage.
- **Decision (product owner, 2026-11-18):** Tracks are saved only by an explicit Save in Create. There is no auto-save of conversions and no import of existing files in v1.
- **Decision (product owner, 2026-11-18):** v1 actions are Open in Create, overwrite on Save, Rename and Delete.
- **Decision (carried from #37):** Imports means tracks from Audio to Strudel. Library means tracks written by hand or with AI.
- **Assumption:** A track's section is set when it is first saved and does not change after edits.
- **Assumption:** Streusel tracks only one current track in Create. Duplicating a track ("Save as") is not part of v1, and New starts a blank, unsaved track.
- **Assumption:** The track folders are excluded from git by default.
- **Assumption:** Duplicate names are rejected, not renamed automatically.
- **For engineering to decide:** where the folders live and how they reach the containers (bind mount or volume) for both `pnpm dev` and the compose stack; the API shape and changes to the shared contracts; how track names map to filenames and how path traversal is prevented; how the files are written so a crash never leaves a half-written track; any limits on file size and track count; how tracks are identified; how the hosted backup covers the folders; and the updates to architecture.md, stack.md and configuration-and-secrets.md that record the change.

## Open product questions

- Should a reworked import be movable to Library, or should there be a "Save as" that saves it to Library as a copy?
- Should users eventually be able to add existing `.js` files, or have files dropped into the folders show up automatically?
- Should the app open on Library instead of Create now that saved tracks exist? (Carried from #37.)

## Risks

- **Data loss:** the user now trusts Streusel with content. A bad overwrite, a rename collision or a missing backup loses work that cannot be regenerated.
- **Paths:** track names become file paths on the host. A path-handling mistake could write outside the track folders.
- **Leaking names:** track names may identify copyrighted songs. Logging them, or committing the folders by accident, breaks the privacy promises.
- **Doc drift:** architecture.md says saved patterns are out of scope for v1. If that isn't updated, the docs contradict the product.
- **Hosted instance:** containers run as uid 10001. If the files on the host have the wrong owner or permissions, saving can fail or the user may not be able to read the files.

## Related constraints

- [Architecture](../../../system-docs/engineering/architecture.md): no audio retention, sandbox, logging rules, and saved patterns marked out of scope for v1
- [Stack](../../../system-docs/engineering/stack.md): Fastify API, compose stack, backup row
- [Player sandbox](../../../system-docs/engineering/player-sandbox.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
- [Side navigation](../side-navigation/README.md) · [Web app](../web-app/README.md) · [AI-assisted track creation](../ai-assisted-track-creation/README.md)
