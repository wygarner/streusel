# Web app: audio conversion and safe pattern playback

**Issue:** [#7](https://github.com/wygarner/streusel/issues/7)  
**Status:** Implemented (PR for #7). Updated for localhost-only operation by [#57](https://github.com/wygarner/streusel/issues/57). Saved tracks and patterns came later: see [Saved tracks](../saved-tracks/README.md) and [Create workspace](../create-workspace/README.md).

## User problem and outcome

A user needs one clear place to submit audio for conversion, see what is happening, inspect the resulting Strudel source, and play or export it safely. The web app must make the temporary nature of the upload and the separation between the application and untrusted pattern code dependable user-visible properties.

The target user is the operator running Streusel on their own machine. No account, saved server-side pattern library, or share link is introduced.

## Product behavior

- The user selects an audio file, starts conversion, and sees queued, separating, transcribing, success, and safe failure states while the client polls the existing job API.
- After submission, the app does not display, retain, or send the selected filename anywhere beyond the browser's upload request. The UI never presents an upload history.
- On success, the app turns the returned conversion result into source using the pattern-generation feature and opens that source in the editor. If pattern generation cannot complete, the user receives a plain safe error and may still retry conversion; no internal detail or source input is exposed.
- The editor presents source as editable code. The player evaluates code only in a separate opaque-origin iframe, never in the parent app.
- The player supports ready, evaluate, stop, and error interactions. It starts audio only after a user action and permits Strudel sample loading only as needed for playback.
- The user can copy the source or download it as a JavaScript file. There are no public links, collaborative sessions, or server-side saved patterns.
- The app has no login or token prompt. Streusel is localhost-only, and the machine boundary is its only access control ([#57](https://github.com/wygarner/streusel/issues/57)).

## Non-goals

- Changing the jobs API, worker queue, note-event schema, or retention policy.
- Executing code on the parent application's origin or granting the player same-origin access.
- Adding accounts, authentication, public sharing, browser-to-browser collaboration, or AI key management. (The server-held AI key is now specified by [Server-managed Create AI](../server-managed-create-ai/README.md).)
- Recovering or showing an original filename after submission.

## Acceptance criteria

1. A user can submit supported audio, see the documented stage-aware states, and reach either generated source or a plain message for each safe API error code.
2. The UI sends no filename to application storage or logs and does not display it after upload begins.
3. Successful conversion results load as editable source; users can copy or download the source without creating a share link.
4. A test demonstrates that player code cannot read the parent app's local storage or document, including attempted `parent.localStorage` and `top.document` access.
5. The player runs in an iframe with scripts permitted but no same-origin permission, and source is exchanged through a typed message protocol only.
6. A manual check on a local stack verifies synthesized audio can be converted, shown as source, and played after a user action.
7. Component coverage includes the selection, upload, polling, success, and failed-job states.

## Privacy and security

Audio remains temporary under the established API/worker deletion and sweep guarantees. The web app must not create a new copy, history, or filename record. Converted and pasted patterns are untrusted code: they run only in an opaque-origin sandbox with a strict content policy. The parent app must not grant the player access to its local storage, keys, tokens, or DOM. Safe user-facing errors must not expose audio details, credentials, or internal exception data.

## Decisions and assumptions

- **Decision:** A failed local pattern-generation step is shown as a recoverable plain error; it does not change the job's completed result or cause re-upload automatically.
- **Decision:** Export is limited to copy and JavaScript-file download. There are no sharing or persistence controls in this feature.
- **Assumption:** Pattern generation (Issue #6) supplies the source generation interface before this feature completes.
- **Engineering decision:** Component structure, editor configuration, typed message schema, CSP syntax, API retry behavior, and accessibility implementation belong to engineering, provided the isolation boundary and behaviors above are preserved.

## Risks

- Browser autoplay and opaque-origin behavior vary, so playback on a running stack requires a manual verification in addition to automated isolation checks.
- A message-protocol mistake could disclose parent-app data or execute source outside the intended boundary.
- Long conversions can leave users uncertain unless the stage states remain clear and resilient to polling failures.

## Related constraints

- [Architecture: conversion, no audio retention, and sandbox](../../../system-docs/engineering/architecture.md)
- [Stack: web framework, editor, and player dependencies](../../../system-docs/engineering/stack.md)
- [Job queue lifecycle and safe errors](../../../system-docs/engineering/job-queue.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
