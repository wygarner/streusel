# Saved tracks: Library and Imports

**Issue:** [#40](https://github.com/wygarner/streusel/issues/40)  
**Status:** Implemented: API in [#43](https://github.com/wygarner/streusel/pull/43), web client in the `new-feature/40-saved-tracks-web` PR ([product brief](../../../../tasks/saved-tracks/product-brief.md), [task brief](../../../../tasks/saved-tracks/task-brief.md))  
**Builds on:** [Side navigation](../side-navigation/README.md) (#37), which shipped Library and Imports as empty states.

## User problem and outcome

Streusel is designed to run locally. Today a track disappears when the page reloads unless the user copies it or downloads it by hand. Library and Imports exist in the navigation but have nothing in them.

With this feature, the user can save the track in Create as a `.js` file on the machine that runs Streusel. Hand-written and AI-written tracks go to **Library**. Audio conversion moves from Create to **Imports**, and every finished conversion is saved there automatically. The user can then find a saved track, open it in Create, keep editing it, rename it or delete it. Because the tracks are plain files in the Streusel project, the user can also see them, back them up or put them under version control without Streusel.

## Target user

The operator running Streusel on their own machine. There are no accounts, and Streusel is localhost-only, so the person at that machine sees and manages all saved tracks.

## Product behavior

### Converting audio on Imports

- The audio-to-Strudel flow moves from Create to the **Imports** page, unchanged: the same file picker, limits, stage-aware progress and errors. Create no longer offers audio conversion.
- When a conversion succeeds, Streusel **saves the result to Imports automatically** as a new track. It appears at the top of the Imports list and is marked as new. It does not open in Create or play by itself.
  - Its name is generated, for example `Import 2026-11-18 14:32`. It must **never** come from the uploaded audio's filename. The user can rename it afterwards.
  - An auto-saved track never fails because of a name clash and never overwrites another track. If the generated name is taken, Streusel makes it unique.
- If the conversion succeeds but saving fails, Imports says so clearly and still lets the user get the code, by opening it in Create or downloading it. The result is never silently lost.
- A failed conversion saves nothing.
- A running conversion keeps going while the user moves to other pages, as it does today (#37). It is saved when it finishes, even if the user is on another page then.
- *(Assumption)* The conversion is saved only if the app is still open when it finishes, matching today's behavior where a reload loses a running conversion. If engineering can make the save survive a closed tab without breaking the privacy rules, that is welcome but not required.
- The upload itself is unchanged. The audio is deleted once the conversion finishes, and Imports shows no upload history, filenames or job list. The list shows only saved tracks.

### Saving from Create

- Create has a **Save** action next to the existing Copy and Download actions.
- The first time a track is saved, the user gives it a name. Streusel suggests one, such as `Track 2026-11-18 14:32`, and the user can change it before confirming.
- A track saved from Create always goes to **Library**: hand-written, pasted, AI-written or reworked from an import.

### Imports are read-only

- An import's code is never changed after the conversion saves it. Nothing in Streusel overwrites an import file.
- Opening an import loads a **copy** of its code into Create. It starts as a new, unsaved track. Create shows that it came from an import but that it is not the import itself.
- The first Save on that copy asks for a name and creates a **new file in Library**, even if the user changed nothing. The import stays in Imports, unchanged. After that, the Library track is the current track, and saving again overwrites the Library file.
- *(Assumption)* The suggested name for that copy is based on the import's name, for example `Import 2026-11-18 14:32 edit`, and the user can change it.
- *(Assumption)* Imports can still be **renamed** and **deleted**. Only their code is locked. Delete is the only way to clear out auto-saved conversions.
- Once saved or opened, the track is the **current track**. Create shows its name and whether it has unsaved changes.
- Saving the current track again **overwrites its file** with the editor's contents, without asking.
- To start from a blank editor, the user chooses **New**. If the current track has unsaved changes, Streusel asks before discarding them. *(Assumption: see Decisions.)*
- If the name is already taken in that section, Streusel says so and asks for another name. It never overwrites a different track silently.
- If saving fails (for example, the disk is full or the folder can't be written), the user sees a clear error and the editor keeps its code. Streusel never says a track was saved when it wasn't.
- Saving never plays the track or sends it to the player.

### Library and Imports pages

- Each page lists the saved tracks in its section, showing the name and the time it was last saved, with the most recently saved first. On Imports, the conversion controls sit above the list.
- When a section is empty, the page says "nothing saved yet". Library offers a way to Create. Imports points to its own conversion controls. Neither page says that Streusel does not save tracks.
- For each track, the user can:
  - **Open:** loads the code into Create's editor. A Library track becomes the current track. An import opens as an unsaved copy (see above). It does **not** play automatically, and the user presses Play as they do today. If Create has unsaved changes, Streusel asks first, and asks again if Create changes while the track is loading. Going to a page other than Create while it loads cancels the open, and opening another track replaces it.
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
- Autosave while typing in Create, version history or undo for deletes. (Finished conversions *are* saved automatically; see above.)
- Changes to how conversion itself works: limits, formats, models, the job API's retention or the worker.
- Moving a track between Library and Imports, folders inside a section, tags, search or sorting options.
- Sharing, public links, sync between machines, or accounts and per-user libraries.
- Storing anything about the source audio: no audio, original filename, artist or track title from the upload.
- Previewing or playing tracks from the Library or Imports lists.
- Changes to the player sandbox, the CSP, or how the AI key is stored.

## Acceptance criteria

1. Audio conversion is started from Imports, with the same states, limits and errors as before. Create no longer has conversion controls.
2. A successful conversion is saved automatically as a new Imports track with a generated name that never contains the uploaded file's name. It never overwrites another track, and it is not opened or played automatically.
3. A conversion that finishes while the user is on another page is still saved. If saving fails, the user is told and can still open or download the code.
4. From Create, the user can save new code with a name, and it goes to Library. After any save, a `.js` file with exactly the editor's code exists in that section's folder on the machine running Streusel, and the track appears at the top of the matching page.
5. Saving an opened or already-saved **Library** track again overwrites that file. No duplicate is created. An import's file is never modified: saving code opened from an import always creates a new Library file and leaves the import unchanged.
6. A duplicate name entered by the user in the same section is rejected with a clear message, and no existing track is overwritten.
7. Opening a track loads its code into Create without playing it. Unsaved changes in Create are never discarded without confirmation.
8. Rename changes the name shown and the file on disk. Delete asks for confirmation, then removes the file and the list entry.
9. Saved tracks are still there after a reload, in another browser on the same instance, and after the stack is restarted or upgraded.
10. A failed save, rename or delete shows an error and loses no editor content.
11. Library and Imports never run pattern code. The player-sandbox isolation test still passes, and opened tracks run only in the opaque-origin player.
12. Track names, track code and file paths never appear in logs, metrics or error reports. Logs record only the action and its outcome. Imports shows no upload filenames or job history.
13. Track actions need no login or token, like every other API action. They are reachable only from the machine running Streusel ([#57](https://github.com/wygarner/streusel/issues/57)).
14. Empty sections show the updated empty states. The pages work with the keyboard alone and at phone width.

## Privacy and security

- **Audio stays temporary.** This feature saves only Strudel code. It must not keep audio, upload filenames or any other details of the source file. Generated names must not come from the upload. Auto-saving the *code* does not change the deletion and sweep guarantees for the *audio*.
- **The AI key stays out of tracks.** The Anthropic key is held only by the local server ([Server-managed Create AI](../server-managed-create-ai/README.md)). Saving and opening must not read, store or send it. Saved files contain only the code the user can see in the editor.
- **Untrusted code stays sandboxed.** Saved files are untrusted code, whether they came from the user, the AI or a conversion, and could have been edited on disk outside Streusel. They must only ever be evaluated in the player sandbox. The app must never evaluate them, and listing tracks must not evaluate them either.
- **New stored data.** This reverses the v1 rule "no saved patterns on the server" ([architecture.md § Out of scope](../../../system-docs/engineering/architecture.md#out-of-scope-for-v1)), but only for tracks the user explicitly saves on their own instance. Track names may contain artist or song names, so they are treated like filenames: never logged.
- **Access.** There are no accounts and no authentication. Anyone who can reach the local Streusel stack can list, open, change and delete every saved track, so Streusel is localhost-only. That is acceptable for single-operator, local use; exposing the stack beyond the machine is unsupported.
- **Derivative works.** Imported tracks may be derived from someone else's recording. They stay private on the operator's machine, and there is no sharing.
- **Backups.** Streusel does not back up saved tracks. They are plain files on the operator's machine, and the operator backs them up like any other files. Operator documentation must say so plainly.

## Decisions and assumptions

- **Decision (product owner, 2026-11-18):** Tracks are saved as plain `.js` files in folders inside the Streusel project on the machine running Streusel, not in browser storage.
- **Decision (product owner, 2026-11-18):** Audio conversion moves from Create to Imports. This answers #37's open question.
- **Decision (product owner, 2026-11-18):** Every successful conversion is saved to Imports automatically. This replaces the earlier decision that conversions would be saved only by an explicit Save. Tracks written in Create are still saved only when the user clicks Save, and existing files can't be imported in v1.
- **Decision (product owner, 2026-11-18):** v1 actions are Open in Create, overwrite on Save, Rename and Delete.
- **Decision (carried from #37):** Imports means tracks from Audio to Strudel. Library means tracks written by hand or with AI.
- **Decision (product owner, 2026-11-18):** Imports are read-only. An import can be opened in Create, but saving it always creates a new file in Library, and the import file is never overwritten.
- **Decision (product owner, 2026-11-30, #165):** If Create changed while a track was opening, Streusel asks again before replacing it. If the user has gone to a page other than Create, the open is cancelled.
- **Assumption:** Imports can still be renamed and deleted. Only their code is locked.
- **Assumption:** Tracks never move between sections. Library tracks stay in Library, and imports stay in Imports.
- **Assumption:** A finished conversion stays on Imports. It is not opened in Create or played automatically.
- **Assumption:** A conversion is saved only if the app is open when it finishes.
- **Assumption:** Streusel tracks only one current track in Create. Duplicating a track ("Save as") is not part of v1, and New starts a blank, unsaved track.
- **Assumption:** The track folders are excluded from git by default.
- **Assumption:** Duplicate names are rejected, not renamed automatically.
- **For engineering to decide:** where the auto-save happens (in the browser after code generation, or elsewhere) and how a crash between "conversion done" and "track saved" is handled; how a unique generated name is chosen; how conversion state moves to the Imports page; where the folders live and how they reach the containers (bind mount or volume) for both `pnpm dev` and the compose stack; the API shape and changes to the shared contracts; how track names map to filenames and how path traversal is prevented; how the files are written so a crash never leaves a half-written track; any limits on file size and track count; how tracks are identified; and the updates to architecture.md, stack.md and configuration-and-secrets.md that record the change.

## Open product questions

- Should users eventually be able to add existing `.js` files, or have files dropped into the folders show up automatically?
- Should the app open on Library instead of Create now that saved tracks exist? (Carried from #37.)
- Should Imports later get a bulk delete, or let the user turn auto-save off, if auto-saved conversions pile up?

## Risks

- **Data loss:** the user now trusts Streusel with content. A bad overwrite, a rename collision or a missing backup loses work that cannot be regenerated.
- **Paths:** track names become file paths on the host. A path-handling mistake could write outside the track folders.
- **Leaking names:** track names may identify copyrighted songs. Logging them, or committing the folders by accident, breaks the privacy promises.
- **Doc drift:** architecture.md says saved patterns are out of scope for v1. If that isn't updated, the docs contradict the product.
- **Clutter:** auto-saving every conversion, including test runs and poor results, can fill Imports quickly. Rename and Delete are the only tools for cleaning it up in v1.
- **File ownership:** containers run as uid 10001. If the files on the host have the wrong owner or permissions, saving can fail or the user may not be able to read the files.

## Related constraints

- [Architecture](../../../system-docs/engineering/architecture.md): no audio retention, sandbox, logging rules, and saved patterns marked out of scope for v1
- [Stack](../../../system-docs/engineering/stack.md): Fastify API, compose stack, backup row
- [Player sandbox](../../../system-docs/engineering/player-sandbox.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
- [Side navigation](../side-navigation/README.md) · [Web app](../web-app/README.md) · [AI-assisted track creation](../ai-assisted-track-creation/README.md)
