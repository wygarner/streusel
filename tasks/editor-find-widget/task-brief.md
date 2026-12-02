---
title: "Editor: VS Code-style find widget"
type: enhancement
issue: 187
status: approved
---

# Task brief: editor find widget

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable product doc:** [Editor find widget](../../docs/product-docs/features/editor-find-widget/README.md) (criteria 1–11)
- **Issue:** [#187](https://github.com/wygarner/streusel/issues/187) (`enhancement`)
- **System contracts:** [architecture.md](../../docs/system-docs/engineering/architecture.md), [stack.md](../../docs/system-docs/engineering/stack.md) (plain CodeMirror, shadcn/ui + Tailwind tokens)

**Human approval:** Wyatt asked for this change and the fast flow (product → plan → implement) on 2026-12-01, which approves this plan. Merging either PR needs a separate "merge it".

## Engineering decisions

- **E1. Replace CodeMirror's panel and keep its engine.** Add `@codemirror/search` as a direct dependency, pinned to **6.7.2**, the version `codemirror` 6.0.2 already resolves to (`pnpm why` must show a single copy). Register `search({ top: true, createPanel })` in `CodeEditor`'s extensions. Query state, `findNext`/`findPrevious`/`replaceNext`/`replaceAll`, `searchKeymap` (Mod-F, F3, Mod-G, Escape) and the selection pre-fill all stay CodeMirror's. The widget only renders, and dispatches `setSearchQuery` and these commands.
- **E2. Floating over the code.** `top: true`, with an editor-theme rule that takes `.cm-panels-top` out of the flow (`position: absolute; top; right; left: auto`, a z-index above sliders and hover tooltips but below the focus ring, `max-width: 100%` of the editor). It sets no `border-bottom`, so the code doesn't move when the widget opens. No other panel uses the top position today. If one is added later, it must be handled then.
- **E3. React inside the panel.** `createPanel` returns a `div` and mounts a React root in it (`createRoot` on mount, `unmount` in `destroy`). The root renders `FindWidget.tsx`, which uses `lucide-react` icons (ChevronRight/Down, CaseSensitive, WholeWord, Regex, ArrowUp, ArrowDown, X, Replace, ReplaceAll) and the app's Tailwind tokens. Tooltips use the native `title` attribute; no new Radix dependency. The panel's `update(viewUpdate)` re-renders the widget when the document, selection, search query or read-only state changes.
- **E4. Match count.** Iterate `query.getCursor(state)`, stopping at **1000**. The text is "N of M", or "N of 1000+" when there are more. With no matches it is "No results", and with an empty or invalid query it is blank. The current index is the match equal to or containing the main selection; when the selection isn't on a match, the count reads "? of M", as VS Code does. Recompute only on doc, selection or query changes.
- **E5. Remember the query across documents.** `CodeEditor`'s reset (`setState` on Open/New) creates a new state and loses the search field. Keep the last `SearchQuery` spec in a `useRef` in `CodeEditor`, updated by the widget, and use it for the panel's initial query when the new state has an empty one. Memory only.
- **E6. Read-only.** Use `view.state.readOnly` (the existing `readOnly` compartment). The replace field and its buttons get `disabled`. Find keeps working.
- **E7. Highlights.** Theme `.cm-searchMatch` with a translucent `--primary` mix (about 25%) and `.cm-searchMatch.cm-searchMatch-selected` with a stronger mix plus an outline. Both stay translucent, for the same reason as #181's active line. Check them against the active line, the selection and the playback highlights in both themes.
- **E8. Optional shortcut.** Mod-Alt-F opens the widget with the replace row expanded, only if nothing in the app already binds it (`grep` the keymaps). Otherwise leave it out and say so in the PR.

## Subtasks

One implementation PR. Narrow to wide:

1. Shared contracts, API, worker, database: **none**.
2. Web client:
   - `apps/web/package.json`, `pnpm-lock.yaml`: `@codemirror/search` 6.7.2.
   - `apps/web/src/features/editor/find-widget.ts`: the `search({...})` extension, panel lifecycle and theme rules.
   - `apps/web/src/features/editor/FindWidget.tsx`: the widget UI.
   - `apps/web/src/features/editor/CodeEditor.tsx`: register the extension and the last-query ref.
   - `apps/web/src/features/editor/find-widget.test.tsx`: unit tests (test plan).
3. Docs: set the durable doc's status to Implemented, and update this brief's branch table.

## Preserve

- Every existing editor shortcut, including Strudel's play/stop keys and the go-to-line dialog.
- Undo semantics: Replace all is one transaction. AI streaming read-only mode, sliders, playback highlights, hover docs, and the #181 active-line styling.
- The app bundle stays evaluator-free. The widget never evaluates code.
- Nothing new is stored, logged or sent.

## Migration, logging and alerting

No migration. No new logging: an invalid regex is a normal UI state (the field is marked invalid), not a failure. Queries and replacement text must never be logged.

## Success criteria

Acceptance criteria 1–11 of the durable doc, plus: a single `@codemirror/search` copy, and no bottom search panel anywhere.

## Test plan

Unit (Vitest + jsdom, `find-widget.test.tsx`), driving a real `EditorView`:

- `openSearchPanel` renders the widget in `.cm-panels-top` with the find field focused; there is no `.cm-search` default panel.
- Typing sets the query; the count shows "1 of 3", "No results", or blank; the 1000+ cap.
- The toggles change the query flags and `aria-pressed`. An invalid regex marks the field `aria-invalid` and leaves the count blank.
- Enter and Shift+Enter, and the arrow buttons, move the selection and wrap.
- Replace, then Replace all is a single undo step. With a read-only state, the replace controls are disabled.
- Escape closes the widget and focus returns to `view.contentDOM`. Reopening shows the last query, also after a document reset.

Commands:

```sh
pnpm why @codemirror/search --filter @streusel/web
pnpm --filter @streusel/web typecheck
pnpm --filter @streusel/web test
pnpm exec eslint apps/web && pnpm exec prettier --check apps/web docs tasks
```

Manual: look at the widget in the running app in light and dark themes, and at phone width. If this isn't done, say so in the PR.

## Branch / PR table

| Purpose | Branch | Target | Issue link | Status |
|---|---|---|---|---|
| Product spec and plan | `docs/187-editor-find-widget-product-brief` | `develop` | Refs #187 | Open: [#188](https://github.com/wygarner/streusel/pull/188) |
| Implementation | `enhancement/187-editor-find-widget` | `develop` | Closes #187 | Open: [#189](https://github.com/wygarner/streusel/pull/189) |
