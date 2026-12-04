---
title: "Create: show Strudel function docs on hover in the editor"
type: enhancement
issue: 178
status: in review
---

# Task brief: Editor hover docs

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable spec:** [Editor hover docs](../../docs/product-docs/features/editor-hover-docs/README.md) (acceptance criteria 1–14)
- **Issue:** [#178](https://github.com/wygarner/streusel/issues/178)
- **Builds on:** [Strudel reference tab](../../docs/product-docs/features/strudel-reference/README.md) (#88), [tasks/strudel-reference](../strudel-reference/)
- **System docs:** [architecture § Running untrusted code](../../docs/system-docs/engineering/architecture.md), [stack](../../docs/system-docs/engineering/stack.md) (plain CodeMirror, docs chunk), [player sandbox](../../docs/system-docs/engineering/player-sandbox.md), [configuration and secrets § Browser storage](../../docs/system-docs/security/configuration-and-secrets.md)

## Scope at a glance

Web client only, plus one small export from `@streusel/strudel-docs`. **No API, worker, queue, shared-schema, database, CSP or server-logging change.** No migration is needed.

## Engineering decisions

- **E1. Use CodeMirror's own hover tooltip.** `hoverTooltip` from `@codemirror/view` (already a dependency) handles the delay (`hoverTime` ≈ 500 ms), keeps the card open while the pointer moves onto it, and closes it on document or selection changes (`hideOnChange: true`). No new tooltip library.
- **E2. Find the hovered name from the syntax tree, never by evaluating code.** `syntaxTree(state)` from `@codemirror/language` (Lezer JavaScript, already loaded) gives the node at the position. Only `VariableName` and `PropertyName` nodes count. Strings, template strings, comments, numbers and punctuation return no card, so mini-notation and sound names in strings are excluded by construction. The word is resolved through the reference's visible-entry map, so hidden and internal (`_`) entries never show a card. This is a pure function of `EditorState` and position, so it can be unit-tested.
- **E3. Load docs lazily through the existing `loadDocs()`.** The hover source is async. It calls `loadDocs()` only when the node under the pointer is a candidate name (E2), so Create's startup and the Reference tab's lazy load are unchanged (AC 10). If loading fails, no card is shown and the app logs `console.warn('hover docs: load failed')` with no name, code or position. That is the same pattern as the Reference tab.
- **E4. The card body is React.** The tooltip's `create()` mounts a React root (`createRoot`) into the tooltip DOM and unmounts it in `destroy()`. The card reuses `renderDescription` for the description and parameters. Function mentions in the card show as inline code, not links: pass `resolve: () => null` (product assumption: no navigation inside the card). The examples use the Reference tab's code styling. There are no Copy or Insert buttons.
- **E5. Keyboard path.** A `StateField` holds an "explicit" tooltip shown through the `showTooltip` facet. The `Mod-k Mod-i` chord (CodeMirror multi-stroke keymap) opens it for the name at or right next to the main cursor. Checked against the editor's current bindings: `basicSetup`'s `defaultKeymap` binds `Mod-i` alone (`selectParentSyntax`) and nothing to `Mod-k`. In-page `preventDefault` stops Chrome's Ctrl+K address-bar shortcut while the editor has focus. If the implementer finds a real conflict, they pick another chord, record it here and in the durable spec, and tell product. That is not a product decision. The card container is focusable, and `Tab` from the editor while it is open moves into it. Escape closes it and refocuses the editor without moving the selection. The keyboard-opened card has `role="dialog"` (non-modal), `aria-label="<name> documentation"`, and a polite live-region summary so screen readers announce it. The pointer card has `role="tooltip"`. The keyboard path works whether or not the toggle is on (product assumption).
- **E6. Close rules beyond CodeMirror's defaults.** An Escape key binding closes an open card and is only consumed when a card is open. `closeHoverTooltips` is dispatched on editor `scroll` and on `mousedown` outside the card. Both card kinds close when the toggle turns off.
- **E7. The toggle is a CodeMirror `Compartment`.** `CodeEditor` gets a `hoverDocs: boolean` prop. Turning it off reconfigures the compartment to drop the pointer `hoverTooltip` and closes any open card. The keyboard extension stays installed.
- **E8. Storage.** `STORAGE_KEYS.hoverDocs = 'streusel.hoverDocs'` stores `'1'` (on) or `'0'` (off). Anything else, including a missing value, reads as on. A small `useHoverDocsPref()` hook lives next to `usePanelPrefs`. The value is a UI preference only. Add a row for it to the browser-storage table.
- **E9. Open in Reference.** `CreatePage` owns an `openReference(name)` action:
  1. It shows the panel (`prefs.setOpen(true)` on desktop, `setSheetOpen(true)` at phone width).
  2. It calls a new `SidePanel` handle method, `showReference(name)`.
  3. That method selects the `reference` tab and calls the new `ReferenceTab` handle method `open(name)`.

  `open(name)` pushes onto the tab's existing stack, so Back returns to the previous view (AC 6). If the tab's docs haven't loaded yet, the name is queued and opened once they load. The card's `View on strudel.cc` uses the entry's existing `url` with `target="_blank" rel="noopener noreferrer"`.
- **E10. Toolbar control.** This is an icon-only ghost button in `trailing`, before Keys. It uses the lucide `BookOpenText` icon, `aria-label="Hover docs"`, `aria-pressed={on}`, and `title="Hover docs: on|off"`. It follows the side-panel button's size, so the toolbar doesn't gain a text label at narrow widths. That avoids the crowding risk without an overflow menu.

## Subtasks (narrow → wide)

| # | Subtask | Likely files |
|---|---|---|
| 1 | **Docs package export.** `lookupFunction(word): { fn: ReferenceFunction; synonym: string \| null } \| null`. It resolves names and synonyms through the existing visible map, `.lpf` → `lpf`, case-insensitively. Exported from the package index, with unit tests. | `packages/strudel-docs/src/reference.ts`, `reference.test.ts`, `src/index.ts` |
| 2 | **Name detection (pure).** `hoverNameAt(state, pos)` → `{ from, to, word } \| null` per E2. | `apps/web/src/features/editor/hover-docs.ts` (new), `hover-docs.test.ts` (new) |
| 3 | **Hover extension.** The pointer `hoverTooltip`, the keyboard `StateField` and keymap, close rules, the React card mount, and the toggle `Compartment` and prop on `CodeEditor`. | `features/editor/hover-docs.ts`, `features/editor/HoverCard.tsx` (new), `features/editor/CodeEditor.tsx` (`renderDescription` is reused unchanged with `resolve: () => null`, which renders mentions as plain code) |
| 4 | **Open in Reference.** The `SidePanel` and `ReferenceTab` handles, and `openReference` in `CreatePage`. | `features/workspace/SidePanel.tsx`, `features/workspace/tabs/ReferenceTab.tsx`, `pages/CreatePage.tsx` |
| 5 | **Toggle and pref.** The storage key, hook and toolbar button. | `lib/storage.ts`, `features/workspace/useHoverDocsPref.ts` (new), `pages/CreatePage.tsx` |
| 6 | **Tests.** Unit and component tests, plus `apps/web/e2e/hover-docs.spec.ts` (new). | see Test plan |
| 7 | **Docs.** Browser-storage row, stack and architecture mention, durable spec status → Implemented. | `docs/system-docs/security/configuration-and-secrets.md`, `docs/system-docs/engineering/architecture.md` (Running untrusted code: the hover reads the syntax tree only), `docs/product-docs/features/editor-hover-docs/README.md`, `docs/product-docs/features/create-workspace/README.md` (one-line pointer) |

## Must be preserved

- **The parent app has no evaluator.** Hover reads the Lezer tree and bundled JSON only. No `eval`, `Function`, transpiler or Strudel import in the parent. `sandbox.spec.ts` passes unchanged.
- **No network beyond the app's own chunks.** There is no request on hover except the existing lazy `@streusel/strudel-docs` chunk. There is no CSP change.
- **The editor's contracts.** Hover never dispatches document or selection changes and never adds history. The `EditorHandle` semantics are unchanged: insert, AI begin/stream/commit/cancel, slider gestures, playback highlights, the dirty state and the AI read-only compartment. Cards may open while the editor is read-only, and close when the AI commit changes the document.
- **Reference tab behaviour.** The tab's search, stack, scroll restore and lazy load are unchanged apart from the new `open(name)` entry point.
- **Browser storage.** The only new key is `streusel.hoverDocs` (`'1'` or `'0'`). No names, code or hover history are stored.
- **The AI key and uploads are untouched.** There is no AI or upload involvement.

## Logging and alerting

- Client only. The one new failure is the docs chunk failing to load during a hover. It is handled in the hover source (E3) by showing no card and logging `console.warn('hover docs: load failed')`. The message contains no function name, code, position or track identifier.
- No server logs, metrics or alerts change. There is no new server failure mode.

## Database migration

None. No schema or persisted server data changes.

## Success criteria

All 14 acceptance criteria in the durable spec pass, the existing web unit and e2e suites pass, and `ci-ok` is green.

## Test plan

**Unit (vitest)**
- `lookupFunction`:
  - a name, a synonym (`cutoff` → `lpf`, with `synonym: 'cutoff'`), `.lpf` and mixed case all resolve;
  - hidden and `_` entries and unknown words return null;
  - a real name wins over another function's synonym.
- `hoverNameAt`:
  - `s` in `s("bd")` resolves; `bd` inside the string doesn't;
  - `.lpf` in `.lpf(800)` resolves;
  - names in line and block comments don't;
  - numbers and operators don't;
  - a user-defined `const myBeat` doesn't;
  - `const f = lpf` does;
  - template strings don't.
- `useHoverDocsPref`: on by default; `'0'` reads as off; garbage reads as on; toggling writes `'1'` or `'0'`; storage that throws still works for the session.
- `CodeEditor` (jsdom):
  - the `Mod-k Mod-i` chord on `lpf` shows a card with the name, synonyms, parameters, description, first example and both links;
  - Escape closes it, and the document, selection and undo depth are unchanged;
  - the chord on a string or unknown name shows nothing;
  - with `hoverDocs={false}`, the chord still works.
- `ReferenceTab` and `SidePanel`: `showReference(name)` selects the tab and opens the function, Back returns to the prior view, and a name queued before the docs load opens once they do.

**E2E (Playwright, `e2e/hover-docs.spec.ts`)**
- Pointer hover over `note` shows a card after the delay; quickly crossing code shows none.
- The pointer can move into the card and select its text. Leaving the name and the card closes it. Escape, typing and scrolling each close it.
- A synonym shows the main function and the synonym wording. A string, a comment or a sound name shows no card.
- Open in Reference with the panel hidden opens the panel, the Reference tab and the function. Back works. View on strudel.cc opens a popup (checked, not followed).
- Toggle off: hover shows nothing and the shortcut still works. A reload keeps the toggle off. Toggling doesn't mark the track as unsaved.
- At phone width, Open in Reference opens the sheet and the card stays within the viewport.
- While a card is open, no non-same-origin request is made (route assertion).
- `sandbox.spec.ts`, `workspace.spec.ts` and `transport.spec.ts` pass unchanged.

**Commands**

```sh
pnpm --filter @streusel/strudel-docs test
pnpm --filter @streusel/web typecheck
pnpm --filter @streusel/web test
pnpm --filter @streusel/web test:e2e
pnpm lint
```

There are no Python changes, so no `uv` checks are needed.

## Risks

- **Interactive content in CodeMirror tooltips** (focus and React lifecycle): mitigated by E4, E5 and the jsdom tests. If focus handling inside the tooltip proves unreliable, raise it in review rather than dropping keyboard access.
- **Chord conflicts** on some platforms: see E5.
- **Hover noise or name collisions**: accepted by product. The toggle mitigates noise.

## Implementation notes

- **E9 detail:** `SidePanel` exposes `showReference(name)` as planned. The Reference tab receives the request as a `request` prop (`{ name, seq }`) instead of an imperative handle, because the tab mounts lazily and would have no handle on its first request. It opens the function once its docs load. Asking for the function that's already open does nothing.
- **E6 addition:** a document-level Escape listener closes an open card when focus is outside the editor and the card, for example after selecting text in a pointer card. It acts only while a card is open.
- **Toggle and state resets:** `setState` (Open, New, AI restore) brings back the compartment's initial value, so the editor re-applies the current toggle after each `setState`.
- **Tests:** in jsdom the chord is typed with Ctrl held through both keys, because jsdom's modifier keydowns have no `keyCode`, which CodeMirror's chord prefix uses to skip them. The Playwright spec presses the chord as two separate key combinations.

## Branch / PR table

| Purpose | Branch | Target | Issue link | Status |
|---|---|---|---|---|
| Product spec and brief | `docs/178-editor-hover-docs-product-brief` | `develop` | Refs #178 | Merged (#179) |
| Task brief (this plan) | `docs/178-editor-hover-docs-task-brief` | `develop` | Refs #178 | Merged (#185), approved by Wyatt |
| Implementation (subtasks 1–7) | `enhancement/178-editor-hover-docs` | `develop` | `Closes #178` | Open |
