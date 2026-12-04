---
title: Create Reference tab — view, navigate and search the Strudel API reference
type: new-feature
issue: 88
status: approved
---

# Task brief: Strudel reference tab

## Links

- Product brief: [product-brief.md](product-brief.md) · Durable doc: [Strudel reference tab](../../docs/product-docs/features/strudel-reference/README.md) (AC 1–9)
- Issue: [#88](https://github.com/wygarner/streusel/issues/88) (`new-feature`). Product docs PR [#89](https://github.com/wygarner/streusel/pull/89), merged, linked with `Refs`. The implementation PR uses `Closes #88`.
- Contracts: [packages/strudel-docs/README.md](../../packages/strudel-docs/README.md) (browser-safe, bundled, no network for docs), [Create workspace § Inserting](../../docs/product-docs/features/create-workspace/README.md#inserting-and-opening), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (unchanged), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) (no new storage), [third-party-content.md](../../docs/third-party-content.md)

## Findings

- `functions.json`: 411 entries with `name, synonyms, description, params, examples, package, file, page?`. One `_` helper, and none that are empty. Topics come from `page`: 13 strudel.cc pages, whose titles are in `docs.json` (e.g. `learn/effects` → "Audio effects"). Entries without a page go in "Other".
- Description Markdown is light: inline code (100 entries), `**bold**` (8), `- ` lists (7), `[text](…)` links (8, some malformed) and `{@link …}` (2). There is no HTML, fences, headings or tables. The web app has no Markdown dependency.
- The web app already lazy-loads `@streusel/strudel-docs` as its own chunk (`features/ai/agent/executors.ts`). `EditorHandle.insert(code)` already implements the workspace insert rules: at the cursor or over the selection, a new line when mid-line, one undo step.
- `searchDocs` (BM25) ranks an exact function name first and prefix-matches unknown words, but has no substring matching ("part of a name", AC 4).

## Engineering decisions

| # | Decision |
|---|---|
| R1 | **`@streusel/strudel-docs` additions (additive, browser-safe):** `listFunctions(): ReferenceFunction[]` returns the visible functions (no `_` prefix; not empty), each with `topic` (the page title, or `'Other'`) and `url` (`functionUrl`). `searchFunctions(query, limit = 40): string[]` returns names ranked as: exact name or synonym (case-insensitive, a leading `.` and trailing `()` ignored), then name or synonym substring, then BM25 `searchDocs(kind:'function')` hits. Duplicates are removed and hidden functions excluded. `resolveFunction(name)` maps a name or synonym to its function name, or null. |
| R2 | **Web `ReferenceTab`** in `features/workspace/tabs/`. It loads the package with the same lazy `import()` as the agent's executors (one shared loader, so one chunk) when the tab first opens. States: loading, failed (with a "Try again" message), list, detail. In-memory history is a stack of `{ view: 'list', query, scrollTop } \| { view: 'detail', name, scrollTop }`. **Back** pops it and restores the scroll position. Nothing goes in browser storage. |
| R3 | **List view:** a search box (labelled "Search functions") plus groups by topic (A–Z topics with Other last; functions A–Z inside each), each function as a button showing its name and the first line of its description. With a query: a flat ranked list from `searchFunctions`, and "No functions match" with Clear search when empty. |
| R4 | **Detail view:** Back, the name as a heading, synonyms, the rendered description, parameters (name, type, description), examples (each in a `<pre>` with **Copy** and **Insert**), the package, and "View on strudel.cc" (`target="_blank" rel="noopener noreferrer"`). |
| R5 | **Safe description renderer** (`renderDescription`, a pure function → React nodes; **no `dangerouslySetInnerHTML`**). It handles paragraphs (blank lines), `- ` lists, `**bold**`, `*em*` and `` `code` ``. A `[text](url)` link and `{@link x}` render as text only (no remote links from content). An inline code span that `resolveFunction` resolves (after stripping `.` and `()`) becomes an in-tab link button. Anything else is plain text. Synonyms that resolve to *another* function are links too. |
| R6 | **Insert** calls `editor.current?.insert(example)`. **Copy** uses `navigator.clipboard.writeText` with a polite status message ("Copied"). Neither plays. |
| R7 | `PANEL_TABS` gains `'reference'` (label "Reference") after Sounds. Its content mounts only once the tab is first opened, as Sounds does, so nothing loads at startup (AC 2). |

## Preserved behaviour

- No API, shared-schema, CSP, player or sandbox change. The parent still evaluates no code. The docs content stays bundled (no network). No new browser storage. The agent's `searchDocs`/`readDoc` are unchanged.

## Ordered subtasks (one implementation PR)

1. `packages/strudel-docs/src/reference.ts` (+ `reference.test.ts`), exported from `index.ts`; README section.
2. `apps/web/src/features/docs/loadDocs.ts`: the shared lazy loader, used by `agent/executors.ts` and the tab.
3. `apps/web/src/features/workspace/tabs/ReferenceTab.tsx`, `renderDescription.tsx` (+ unit tests); `SidePanel.tsx` gets the tab.
4. e2e in `apps/web/e2e/workspace.spec.ts`: open Reference, search `cutoff` → `lpf` first, open it, follow a mention, Back, Insert one undo step, no requests besides same-origin assets.
5. Docs: the create-workspace AC 5 tab list, the third-party content note (the snapshot is now also shown to users), and the product doc status.

## Migration

None.

## Logging and alerting

One new failure: the docs chunk fails to load. The tab shows an error and logs `console.warn('reference: load failed')` with no details. There are no server changes and nothing is sent anywhere.

## Test plan

```sh
pnpm --filter @streusel/strudel-docs test
pnpm --filter @streusel/web test
pnpm typecheck && pnpm exec eslint . --ignore-pattern 'tracks/**' && pnpm exec prettier --check .
cd apps/web && pnpm build && pnpm exec playwright test
```

CI is unavailable (billing). The PR carries this local output.

## Success criteria

Product AC 1–9 hold, covered by the unit and e2e tests above. The existing workspace, AI and sandbox e2e tests still pass.

## Branches and PRs

| Branch | Into | Purpose | Status |
|---|---|---|---|
| `new-feature/88-strudel-reference` | `develop` | Product docs (#89) | Merged |
| `develop` (direct docs commit) | — | This task brief | Committed 2026-11-23 |
| `new-feature/88-strudel-reference-tab` | `develop` | Implementation, subtasks 1–5 | Merged in [#90](https://github.com/wygarner/streusel/pull/90) (`d23d0b4`), 2026-11-23 |
