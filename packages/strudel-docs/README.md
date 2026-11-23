# @streusel/strudel-docs

Reference content for the Create agent's lookup tools (#54):

- **Strudel's documentation, workshop and API reference**, snapshotted from Strudel's source and bundled (AGPL-3.0-or-later, the same as Streusel).
- **An index of [eefano/strudel-songs-collection](https://github.com/eefano/strudel-songs-collection).** It holds metadata only. A song's code is fetched from the author's repository at a pinned commit when the agent reads it, and is never bundled.

Product rules: [Create Agent § Content sources](../../docs/product-docs/features/create-agent/README.md#content-sources). Plan: [task brief A12–A15](../../tasks/create-agent-tools/task-brief.md). Credits: [third-party content notice](../../docs/third-party-content.md).

**Browser-safe.** `src/` uses no Node APIs (enforced by ESLint and a test), and only `songs.ts` makes network requests. The web app loads the package lazily on the first docs or songs lookup.

## What's here

| Path | What |
|---|---|
| `src/source.ts` | The pins: `STRUDEL_COMMIT` (the `@strudel/core@1.2.6` tag, the version the player runs) and `SONGS_SHA`, plus repos, licenses and `SONGS_BASE` (the only URL prefix songs are fetched from) |
| `src/docs.ts` | `searchDocs(query, { kind?, limit? })` and `readDoc(id)` over guide sections, workshop sections, whole pages and functions. Ids look like `learn/effects#orbits`, `learn/effects` (whole page), `learn/effects#top` (the page's opening section) and `fn:lpf` (synonyms accepted). Every result carries a strudel.cc URL |
| `src/reference.ts` | **Create's Reference tab (#88).** `listFunctions()` (visible functions A–Z: no `_` helpers or empty entries, each with a `topic` from its strudel.cc page title or `OTHER_TOPIC`, and its `url`), `searchFunctions(query)` (exact name or synonym first, then name/synonym substrings, then BM25 description hits; at most `REFERENCE_SEARCH_LIMIT`) and `resolveFunction(name)` (name or synonym → function name, ignoring case, a leading `.` and trailing `()`) |
| `src/songs.ts` | `searchSongs(query)`, `songUrl(path)`, `fetchSong(path, { signal })` and `songCredit(song)` |
| `src/search.ts` | A small BM25 index: title and heading words weigh more than body text; a query that is exactly a function name (or `.name`) ranks that function first; camelCase and hyphenated words are matched both split and joined; a word that matches nothing also matches longer words it starts with |
| `src/content/` | **Generated, committed.** `docs.json` (pages split into sections), `functions.json` (the API reference), the precomputed `index.json`, metadata-only `songs-index.json`, and `SOURCE.md` provenance. Don't edit by hand |
| `scripts/` | Dev-only generators. They read files, never run Strudel or song code, and are never run in CI or at runtime |

## Content rules

- **Docs.** English pages from the strudel.cc sidebar sections `workshop`, `learn`, `functions`, `recipes` and `understand`.
  - Pages for features the player doesn't have (MIDI/OSC, input devices, Csound, Hydra, Mondo, Xen, offline install) are left out. `docs.json` lists each one with the reason, under `excluded`.
  - MDX components are converted: `<MiniRepl tune>` becomes a code block, `<JsDoc name>` becomes that function's reference, and others are dropped and counted under `skippedComponents`.
- **API reference.** JSDoc comments from `@strudel/core`, `@strudel/tonal`, `@strudel/draw` and `@strudel/webaudio`, the packages in the player's scope. Since #68 the player draws Strudel's visuals, so the visual-feedback and colours pages and the drawing functions (`pianoroll`, `spiral`, `pitchwheel`, `scope`, `spectrum`) are included.
  - A block without `@name` documents the declaration after it, as in Strudel's own jsdoc build.
  - A function's URL is the strudel.cc page that embeds it, or else its source file at the pinned commit. strudel.cc has no single function-reference page with anchors.
- **Songs.** Index fields are limited to `path`, `kind` (`song` or `technique`, for the `functions/` folder), `title`, `credits`, `functions` and `bytes`. Titles and credits come from a file's leading `//` comments, are capped at 200 characters, and tests reject anything code-like.
  - `fetchSong` accepts only indexed paths. It sends no credentials and no referrer, refuses redirects, times out after 10 s, caps the response at 256 KiB, and caches in memory only.
  - Failures throw `SongError` with a category (`not_found`, `unavailable`, `too_large`), never a URL or a response body. Aborting with the caller's signal propagates as an `AbortError`.

## Refreshing

Change a pin in `src/source.ts`, then regenerate and commit the output in the same PR:

```sh
pnpm --filter @streusel/strudel-docs snapshot   # docs + functions, then the songs index
# or, with existing checkouts at the pinned commits:
node packages/strudel-docs/scripts/snapshot.mjs --src <strudel checkout>
node packages/strudel-docs/scripts/songs-index.mjs --src <songs checkout>
pnpm --filter @streusel/strudel-docs test
```

- The snapshot fetches the Strudel commit from Codeberg, falling back to the archived GitHub mirror, and verifies the commit hash either way.
- **Keep `STRUDEL_COMMIT` on the same Strudel version the player runs** (`@strudel/core` in `apps/web/package.json`), so documented functions exist in the player.
- Run the songs index after the snapshot: it matches function names against `functions.json`.

## Known limits

- Ranking is plain keyword relevance. A function whose description repeats a phrase can outrank the canonical one: "lowpass filter" ranks `lpsustain` above `lpf`, while "lpf", "cutoff" and "low pass" find `lpf`. The agent can refine its query.
- A few `<JsDoc>` embeds name functions from packages the player doesn't load. They become "See the Strudel reference for `name`".
