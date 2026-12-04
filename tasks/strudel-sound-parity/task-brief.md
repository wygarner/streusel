---
title: Strudel sound parity and a Sounds page in the side nav
type: enhancement
issue: 41
status: approved
---

# Task brief: Strudel sound parity and the Sounds page

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Strudel sound parity and the Sounds page](../../docs/product-docs/features/strudel-sound-parity/README.md). Acceptance criteria (AC) 1–17 are referenced below by number.
- Issue: [#41](https://github.com/wygarner/streusel/issues/41) (`enhancement`)
- Contracts:
  - [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md): iframe, message protocol, CSPs, self-contained player, § Samples
  - [architecture.md § Running untrusted code](../../docs/system-docs/engineering/architecture.md)
  - [stack.md](../../docs/system-docs/engineering/stack.md): Strudel versions, license, branch model
  - [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md): browser-storage table (no change)
  - [side-navigation](../../docs/product-docs/features/side-navigation/README.md): nav rules
- Upstream reference: strudel.cc REPL `website/src/repl/prebake.mjs` (Codeberg `uzu/strudel` `main`, read 2026-11-18)

## Summary

This is web-only: the player, the parent/player protocol, a new page, and docs. No API, worker, database, queue, upload or app-CSP changes.

1. **Sounds in the player.** Every strudel.cc default source loads from `raw.githubusercontent.com`, pinned to a commit SHA. That host is already the only entry in `SAMPLE_HOSTS`, so the **player CSP doesn't change**. This also meets the licensing decision: the authors' own repos, pinned, never rehosted, credited. Adds `@strudel/soundfonts@1.3.0`. The 1.7 KB drum-machine alias map (Strudel project data) is vendored. TR-909 is registered last, so bare drum names don't change.
2. **The catalog.** After registering sounds, the player builds a catalog of what it actually registered, grouped by source, and sends it to the parent in a new `catalog` message. The page lists only names the player can play (AC 10), and failed sources come through as `unavailable` (AC 15).
3. **Previews.** The Sounds page has **its own player iframe**: the same `player.html`, the same sandbox and the same CSP. It sends a new `preview` message naming a catalog entry. The **player** builds the preview phrase from fixed templates. The parent never sends code for a preview. The player preloads the sound, plays one phrase, stops itself, and reports `playing`, `stopped` or `sound_unavailable`.
   - **Why a second iframe, not a shared one:**
     - moving a live iframe between pages reloads it;
     - the "click to start audio" fallback needs the iframe visible on whichever page asked;
     - lifting Create's player into the shell would rework Create.
   - "One sound at a time" (AC 12) still holds. Leaving Create already stops its playback (`PatternPanel` `active`), and leaving Sounds stops its preview the same way. Both pages can't be visible at once.
   - Create's player is unchanged, apart from the new sound loading it shares.

### Sources (all `https://raw.githubusercontent.com/…`, pinned 2026-11-18)

| Group id (catalog order = product table order) | Map / registration | Pinned SHA | Declared license |
|---|---|---|---|
| `synths` | `registerSynthSounds()` (unchanged) | n/a | AGPL (Strudel) |
| `zzfx` | `registerZZFXSounds()` (`@strudel/webaudio` 1.3.0) | n/a | AGPL (Strudel) |
| `drum-machines` | `felixroos/dough-samples/<sha>/tidal-drum-machines.json`, plus the vendored alias map → `aliasBank` | `9eacfc86ec4393e68a463ff52b01c19cfaa77f38` | none declared (map and samples) |
| `piano` | `felixroos/dough-samples/<sha>/piano.json` | same | none declared (map); samples per subtask 1 |
| `vcsl` | `felixroos/dough-samples/<sha>/vcsl.json` | same | samples CC0-1.0 (`sgossner/VCSL`) |
| `uzu-drumkit` | `tidalcycles/uzu-drumkit/<sha>/strudel.json` | `2f3e05c70ab4d73ad053a1467adec89bd27377a0` | Unlicense |
| `uzu-wavetables` | `tidalcycles/uzu-wavetables/<sha>/strudel.json` | `3432ce3f35746356728f9bea3fea4b76624f98cd` | none declared |
| `mridangam` | `felixroos/dough-samples/<sha>/mridangam.json` | dough-samples SHA | none declared (`yaxu/mrid`) |
| `dirt-samples` | `tidalcycles/dirt-samples/<sha>/strudel.json`, replacing `github:…` (`main`) | `e6f801712fe7f4753ebedc04afa544e34c2f9501` | per subtask 1 |
| `gm` | `@strudel/soundfonts@1.3.0`, `setSoundfontUrl('…/felixroos/webaudiofontdata/<sha>/sound')` | `23ca907d4370a04fd89ca483a92915e4d6159ab9` | MIT (repo level) |

- **`_base` pinning:** upstream maps set `_base` to a branch. The loader replaces `_base` with the same repo at a pinned SHA. Each `_base` repo, such as `sgossner/VCSL`, `yaxu/mrid` or the drum-machine sample repo, gets its own SHA in the registry. Nothing may reference `main`, `master` or `HEAD`.
- **Licensing:** product decided (2026-11-18) that collections with no declared license are allowed because they are fetched from the authors' repo, pinned, never rehosted, and credited. The **implementation must never copy sample or soundfont audio into the repo, the images, or any other host.** Only the small alias map, which is Strudel data, is vendored.

## Subtasks (narrow → wide)

There are no shared API contracts, backend, worker or migration changes. The narrowest shared contract here is the parent/player protocol.

### 1. Sources audit and credits data (docs and data only)

- For every row and every `_base` repo, record: display name, repo URL, pinned SHA, declared license or `none declared`, and any attribution text the license requires. Check the piano sample origin as well; the repo's README may name a source library.
- New `docs/third-party-sounds.md`: the notice, linked from the README's license section and from `player-sandbox.md`.
- The same data, as code, feeds the in-app credits (subtask 2).

### 2. Shared contracts: sources registry and protocol

**`apps/web/src/sounds/sources.ts`** (new). This is pure data with no Strudel imports, so both the player and the Sounds page may import it. Keep it out of eslint's restricted list.

- `SOUND_GROUPS`: ordered `{ id, label, credit: { name, repoUrl, sha, license } }` entries for the ten group ids above.
- `MAP_SOURCES`: `{ group, mapUrl, pinnedBase }`; `SOUNDFONT_URL`; `KIT = 'RolandTR909'`; `KIT_SOUNDS` (moved from `player/main.ts`).
- `pinMap(json, pinnedBase)` returns the map with `_base` replaced. It throws on a malformed map.
- Vendored `apps/web/src/sounds/drum-machine-aliases.json`, with its upstream path and copy date in a comment in `sources.ts`.

**`apps/web/src/protocol/player.ts`**, all changes additive and kept at `v: 1`. The parent and `player.html` ship in the same build, so they can't be out of sync.

- `SoundName = z.string().regex(/^[A-Za-z0-9_.\-]{1,64}$/)`. Names are validated on both sides.
- `GroupId = z.enum([...ten ids])`.
- **Parent → player:** `{ v, type: 'preview', id, group: GroupId, name: SoundName }`.
- **Player → parent:** `{ v, type: 'catalog', groups }`. `groups` has at most 16 entries, each one of:
  - `{ id: GroupId, status: 'ok', entries }` with at most 3000 entries, each `{ name: SoundName, variants?: int 1..1000, drums?: SoundName[] (max 32) }`;
  - `{ id: GroupId, status: 'unavailable' }`.
- **`stopped` gains optional `id`**, so the Sounds page knows which preview ended.
- **`PLAYER_ERROR_CODES`** gains `'sound_unavailable'` (preload failed) and `'unknown_sound'` (the entry isn't in the catalog).
- `sendToPlayer` and `readFromPlayer` keep their checks: an exact `event.source`, `origin === 'null'`, and zod parsing.
- **Security note for `player-sandbox.md`:** a `catalog` message is data from the sandbox. The Sounds page accepts it only from **its own** iframe, which never runs user pattern code (it receives only `preview`). Names are regex-limited and rendered as text. A forged catalog could at worst show wrong names.

### 3. Player (`apps/web/src/player/main.ts`, `strudel.d.ts`, `package.json`)

**Loading**

1. `registerSynthSounds()`, then `registerZZFXSounds()`.
2. `setSoundfontUrl(SOUNDFONT_URL)`, then `registerSoundfonts()`, which loads fonts lazily.
3. Fetch every map **in parallel** (`Promise.allSettled`), then **register in a fixed order** so collisions are deterministic: `dirt-samples`, `drum-machines`, `piano`, `vcsl`, `mridangam`, `uzu-drumkit`, `uzu-wavetables`.
4. `aliasBank(vendored)`.
5. TR-909 kit **last**, reusing the drum-machines map that's already fetched rather than a second request.

**Catalog**

- Built by diffing `soundMap` keys before and after each step. **A name belongs to the group that registered it last**, which is the group whose sound actually plays.
- `drum-machines` entries are banks: keys `<Bank>_<drum>` grouped into `{ name: Bank, drums }`. Alias names are not listed.
- The eight kit names belong to `drum-machines` and appear there as plain entries next to the banks. See note **P4**.
- Each failed source becomes `{ status: 'unavailable' }`. Synths, ZZFX and GM are always `ok`, because they need no fetch to register.
- `catalog` is posted, then `ready`. A failure while building the catalog never blocks `ready`: on error the player sends a catalog with every fetched group `unavailable`.

**Preview** (on `preview`)

1. Look up `(group, name)` in the player's own catalog. If it isn't there, send an `unknown_sound` error.
2. `startAudio()` as for `evaluate`, including the `audio_blocked` path with the pending preview.
3. **Preload** the sound's first file:
   - samples: the first URL from the `soundMap` entry's data, via superdough `loadBuffer`;
   - GM: `getFontBufferSource` from `@strudel/soundfonts`;
   - synths and ZZFX: no preload.

   Preload failure, or more than 10 s, sends a `sound_unavailable` error with the id. **The implementer confirms these superdough 1.3.0 exports and records the calls used in `player-sandbox.md`.** If one isn't reachable through `@strudel/webaudio`, stop and report it rather than patching node_modules.
4. Evaluate a phrase built **inside the player** from a fixed template. The name is spliced in as a validated literal: `JSON.stringify(name)` after the regex check.
   - **pitched** (`synths`, `zzfx`, `piano`, `vcsl`, `uzu-wavetables`, `gm`): `note("c3 e3 g3 c4").s(N)`.
   - **bank** (a `drum-machines` entry with `drums`): `s("bd hh sd hh").bank(N)`, using the first four of `bd sd hh oh cp` the bank has, in that order.
   - **one-shot** (`dirt-samples`, `uzu-drumkit`, `mridangam`, the bare kit names): `s(N)`.
   - Fixed `setcps(0.5)`, so one cycle is 2 s.
5. Send `playing`, then stop by itself after one cycle plus a 0.5 s tail and send `stopped` with the id. A new `preview` or `stop` cancels the timer.
6. Every catalog group must map to exactly one template (unit-tested). The phrases are constants in `apps/web/src/sounds/previews.ts`, pure, so they can be tested headlessly.

**Types and dependencies**

- `strudel.d.ts`:
  - `@strudel/webaudio`: add `registerZZFXSounds`, `aliasBank`, `soundMap` (`{ get(): Record<string, { data?: unknown }> }`) and `loadBuffer`, with exact types and no `any`;
  - new `@strudel/soundfonts` module: `registerSoundfonts`, `setSoundfontUrl`, `getFontBufferSource`.
- `apps/web/package.json`: `@strudel/soundfonts` at exactly `1.3.0`. `eslint.config.js`: add it to the parent's restricted imports.
- **Soundfont security note:** fonts are fetched as `.js` text and `eval`ed inside the player. That has the same rights as pattern code, and pinning to a SHA limits it to one revision. Document this in `player-sandbox.md`. No CSP change.

### 4. Web client: nav, Sounds page, player hook

**Router and nav**

- `lib/router.ts`: add `'sounds'` to `ROUTES` and `/sounds` to `ROUTE_PATHS`.
- `features/nav/items.ts`: add `{ route: 'sounds', label: 'Sounds', icon: <lucide music icon> }` **after Create**, and add the `PAGE_LABELS` entry. SideNav, MobileNav, titles and heading focus then come from the existing code.

**`features/player/usePlayer.ts`**

- Add `catalog` state (from `catalog` messages), `preview(group, name)` and a `previewId` (the `id` in `playing`, `stopped` and `error`).
- Create ignores `catalog`, so its behavior is unchanged.
- Move the iframe markup into a small `PlayerFrame` component that both pages use, so the sandbox attributes are defined in one place.

**`pages/SoundsPage.tsx`** (new) and **`features/sounds/`** (new)

- **Mounting:** mounted by `App.tsx` on the first visit to `/sounds`, then kept mounted and `hidden` when inactive, like Create. Leaving the page sends `stop`. Create's player load and ready time are unaffected until Sounds is visited.
- **Before the catalog arrives:** "Loading sounds…". Preview buttons are disabled until `ready`.
- **Groups:** a list of `SOUND_GROUPS` order, with label and count, collapsible as disclosure buttons with `aria-expanded`. Only the first group starts expanded. That state is in React only and isn't persisted (AC 17).
- **Entries:** name, then `· N` variants if more than one, then the drum list for a bank.
- **Unavailable groups:** "Unavailable right now", with no entries.
- **Search:** one labelled input. Pure `filterCatalog(catalog, query)` in `features/sounds/filter.ts`: case-insensitive substring on the name, which also matches a bank's name. Empty groups are hidden while searching. When nothing matches: "No sounds match" with a Clear button.
- **Preview button:** `aria-label="Preview <name>"`, showing Preview → Loading… → Stop. While one preview plays, the others show Preview, and starting another sends a new `preview` (the player cancels the old one). On `sound_unavailable` or `unknown_sound`, the entry shows "Couldn't play this sound" inline. On `audio_blocked`, `PlayerFrame` becomes visible with the existing "Click to start audio".
- **Copy button:** `aria-label="Copy <name>"`. It copies `name`, or `.bank("<name>")` for a bank entry, and confirms through a polite `role="status"` region. A clipboard failure shows an inline message, the same as Create's Copy.
- **Credits:** a `#credits` section at the end, rendered from `SOUND_GROUPS[].credit` (name, repo link, license or "none declared"), with a link to it near the page heading. This is the in-app part of AC 8. The README links to `docs/third-party-sounds.md`. See note **P5**.
- **Requests:** the page makes no API calls (AC 17). It renders text only, with no `dangerouslySetInnerHTML`.

### 5. Tests

**Unit and component (Vitest)**

- `sounds/sources.test.ts`:
  - every URL is under `SAMPLE_HOSTS[0]` and contains a 40-hex SHA;
  - group ids are unique and match `GroupId`;
  - `pinMap` works on good input and rejects bad input;
  - every `KIT_SOUNDS` name exists as `RolandTR909_<name>` in a recorded fixture.
- `sounds/previews.test.ts`: every group maps to exactly one template, and a malicious name (`a");fetch("x`) is rejected before any template is used.
- `protocol/player.test.ts`: new message shapes; name regex; size limits; `stopped` with and without `id`; `catalog` from a foreign `event.source` is rejected.
- `features/sounds/filter.test.ts`: partial and case-insensitive matches, bank names, empty groups hidden, empty result.
- `features/sounds/sounds-page.test.tsx`, with a fake player window:
  - loading, list and counts, collapse;
  - search and Clear;
  - Preview → Loading → Stop → Preview through the message sequence;
  - the failure text;
  - copy text for a name and for a bank, plus a clipboard failure;
  - an unavailable group;
  - accessible names;
  - no `fetch` to the API.
- `nav.test.tsx` and `router.test.ts`: Sounds is fourth, with its route and label.
- `csp.test.ts`: `SAMPLE_HOSTS` is still exactly `['https://raw.githubusercontent.com']`, and `playerCsp` output is unchanged.

**E2E (Playwright).** Use `page.route` to serve trimmed fixture maps from `apps/web/e2e/fixtures/sounds/` for every pinned URL, plus one fixture `.wav`/`.mp3` and one soundfont `.js`. CI must not depend on GitHub.

- `sounds.spec.ts`:
  - (AC 2, 10) the Sounds page lists every group, and its names equal the player's catalog;
  - (AC 3) from Create, a pattern's thrown report shows that `bd sd hh oh cp lt cr rd` resolve to `RolandTR909` files, using the report-by-throwing technique from `sandbox.spec.ts`;
  - (AC 4, 15) with the VCSL route aborted, both players become ready, VCSL shows "Unavailable right now", other groups preview, and Create still plays `note("c3").s("sawtooth")`;
  - (AC 12) for one entry per group, Preview requests the pinned file and reaches `playing`, then `stopped`. A preview whose file returns 404 shows the failure text. Leaving Sounds mid-preview sends `stop`;
  - (AC 1 proxy) Create's `note("c3 e3 g3").s("piano")` and `.s("gm_acoustic_bass")` request the pinned piano sample and soundfont;
  - (AC 14) Copy writes `.bank("RolandTR808")`, with clipboard permissions granted in the test context;
  - (AC 16, 17) keyboard-only path through search → preview → copy; no horizontal scroll at 390 px; no requests to `/api`; `localStorage` keys unchanged.
- `nav.spec.ts`: `/sounds` added to the reload, Back/Forward and phone-width tests. The "same opaque-origin sandbox across page changes" test covers the Sounds iframe too.
- `sandbox.spec.ts`: unchanged, and it must pass. Add one case: the Sounds page's iframe has `sandbox="allow-scripts"` and loads nothing from our server.

**Manual (review checklist, AC 1 and 12):** in Chromium and Safari, on a `pnpm build` preview against live GitHub:
- each example name in the product doc plays audibly in Create;
- one preview per group is audible and sounds like that group;
- Safari's click-to-start fallback works on the Sounds page.

### 6. Startup budget (AC 5)

- Measure Create's time from navigation to **Play** enabled: median of 5 runs, production preview, live GitHub, before and after PR 1. Record the size of `player.html` before and after.
- **Budget:**
  - Create's median ready time rises by no more than **500 ms**;
  - `player.html` grows by no more than **150 KB** gzipped;
  - the Sounds page shows its catalog within **3 s** median on first visit.
- If a budget is exceeded, stop and report. Making groups load lazily changes behavior, so that would go back to product.
- Record the numbers in the PR and in `player-sandbox.md`.

### 7. Docs

- `player-sandbox.md`:
  - **§ Message protocol:** add `preview`, `catalog`, `stopped.id` and the two error codes, plus the catalog trust note;
  - **§ Samples:** the sources table (group, repo, SHA, license, `_base` repo), the registration order, the "last registrar owns the name" rule, TR-909 registered last, per-source failure, the soundfont `eval` note, the preview templates and preload calls, the budget numbers, and "two player iframes (Create, Sounds)";
  - **§ CSPs:** unchanged text, plus one sentence that the Sounds iframe uses the same `player.html`.
- `stack.md`:
  - client row: `@strudel/soundfonts` 1.3.0;
  - ngrok row: correct "Strudel loads its samples from its own CDNs" to "the viewer's browser fetches sounds from the authors' GitHub repos".
- `docs/third-party-sounds.md` (subtask 1), linked from `README.md`.
- `side-navigation` product doc: `/product` will update the page table after completion. Not in this PR.

## Files likely to change

**PR 1** (player, protocol, sources):
- `apps/web/src/sounds/sources.ts`, `drum-machine-aliases.json`, `previews.ts`, plus tests
- `apps/web/src/protocol/player.ts` and `player.test.ts`
- `apps/web/src/player/main.ts`, `strudel.d.ts`
- `apps/web/package.json`, `pnpm-lock.yaml`, `eslint.config.js`
- `apps/web/src/csp.test.ts` (assertions only; **`csp.ts` must not change**)
- `apps/web/e2e/sounds.spec.ts` (player parts), `apps/web/e2e/fixtures/sounds/*`
- `docs/system-docs/engineering/player-sandbox.md`, `stack.md`, `docs/third-party-sounds.md`, `README.md`

**PR 2** (Sounds page):
- `apps/web/src/lib/router.ts`, `features/nav/items.ts`, `App.tsx`
- `features/player/usePlayer.ts`, new `features/player/PlayerFrame.tsx`, `features/editor/PatternPanel.tsx` (uses `PlayerFrame`; no behavior change)
- new `pages/SoundsPage.tsx`, `features/sounds/*` with tests
- `nav.test.tsx`, `router.test.ts`, `apps/web/e2e/nav.spec.ts`, `sounds.spec.ts` (page parts), `sandbox.spec.ts` (+1 case)
- `player-sandbox.md` (two-iframe note)

## Contracts and behavior that must not change

- **Player sandbox, for both iframes:**
  - `sandbox="allow-scripts"`, opaque origin, `allow="autoplay"`;
  - the player CSP string and `SAMPLE_HOSTS`;
  - the inlined single-file `player.html`;
  - zero requests from any player to Streusel's server (#30).
- **Protocol:** the existing messages keep their shapes and meaning, and all changes are additive. The parent still sends no keys, tokens or app state. `evaluate` is still the only way code crosses, and the Sounds page never sends `evaluate`.
- **The parent app contains no pattern evaluator.** `sandbox.spec.ts` "app bundle contains no pattern evaluator" still passes. The Sounds page imports only pure `sounds/` modules.
- **Create:** player behavior, statuses, stop-on-leave and editor are unchanged. Bare `bd sd hh oh cp lt cr rd` sound as TR-909.
- **pattern-gen output, the headless evaluator and the AI prompt and eval:** unchanged.
- **Privacy:** no audio, AI key, pattern code, track names or search text reach any sound host. There's no new browser storage and no API calls from Sounds.
- **API, worker, queue, uploads and the app CSP:** untouched.
- **Licensing:** no sample or soundfont audio is committed, baked into images or rehosted.

## Success criteria

- Product AC 1–17 met, with the evidence from subtasks 5–6 and the manual checklist written in each PR description.
- `pnpm build && pnpm lint && pnpm typecheck && pnpm test` and `pnpm --filter @streusel/web test:e2e` pass in CI.
- `pnpm audit --prod --audit-level high` is clean.
- `git grep -nE "raw.githubusercontent.com/[^\"' ]+/(main|master|HEAD)/" apps/web/src` returns nothing.
- `git ls-files | grep -iE "\.(wav|mp3|ogg|flac|sf2)$"` returns nothing new outside `apps/web/e2e/fixtures/sounds/`. The fixtures are tiny, generated test tones, not copies of a collection.

**Test commands:** TypeScript only. No Python is touched, so no `uv` or pytest.

```sh
pnpm install --frozen-lockfile
pnpm --filter @streusel/web test -- sources previews filter sounds-page protocol csp nav router
pnpm --filter @streusel/web build
pnpm --filter @streusel/web exec playwright test e2e/sounds.spec.ts e2e/sandbox.spec.ts e2e/nav.spec.ts
pnpm build && pnpm lint && pnpm typecheck && pnpm test
pnpm audit --prod --audit-level high
```

## Database migration

None. No schema, data or queue changes.

## Logging and alerting

The players run in the sandbox and must not call our server. The Sounds page has no server component. All failures go to the browser console, consistent with stack.md, which has no error tracker.

| Failure | Handled in | Log line (level) | Safe fields only |
|---|---|---|---|
| A sound map fails to fetch, parse or pin | player `loadSounds`, per-source `allSettled` branch → group `unavailable` | `console.warn('[streusel] sound source unavailable', { group, reason })` | `group` (id), `reason`: `http:<status>`, `network` or `parse` |
| Catalog build throws | player, around the catalog builder → sends the fallback catalog | `console.warn('[streusel] sound catalog failed')` | none |
| Preview preload fails or times out | player preview handler → `error` `sound_unavailable` | `console.warn('[streusel] sound preview unavailable', { group, name })` | `group`, `name` (public catalog name, validated by regex) |
| Catalog message rejected by zod | `usePlayer` (Sounds) → stays in "Loading sounds…" | `console.warn('[streusel] sound catalog rejected')` | none |
| Preview error shown | `SoundsPage` → inline "Couldn't play this sound" | none (already logged in the player) | n/a |
| Clipboard write fails | `SoundsPage` → inline message | none | n/a |

**Never logged:** pattern code, search text, error messages that echo pattern code, full URLs with query strings, anything from the parent app's storage.

**Alerting:** none. These failures are per-viewer and leave no server signal. **Containment switches:** none added. There are no new env vars.

## Notes for product (non-blocking; route to `/product` only if the defaults are wrong)

- **P1 (resolved 2026-11-18):** licensing. Collections are allowed when fetched from the authors' repo, pinned, never rehosted and credited. The plan includes every collection on that basis.
- **P2 (confirmed):** bare drum names always play TR-909.
- **P3 (resolved 2026-11-18):** the Sounds page is in scope for browse, search, preview and copy.
- **P4 (default chosen, tell us if wrong):** a sound name that more than one collection defines (`bd`, `cp`, `cr` and others in dirt-samples, uzu-drumkit and TR-909) is listed **once**, under the group whose sound actually plays it. So the eight default drum names appear in **Tidal drum machines** as plain entries beside the banks, and they preview as TR-909. Some names strudel.cc users associate with Dirt-Samples will therefore appear under another group.
- **P5 (default chosen):** the "third-party sounds notice" lives in two places: an in-app **Credits** section on the Sounds page, linked from the page heading, and `docs/third-party-sounds.md` in the repo, linked from the README. Product AC 8 asked for the page to *link to* a notice. The in-app section is the notice the page links to, because the app doesn't serve repo docs.
- **Behavior detail:** the preview's "Loading" state covers fetching the first file. Long sample sets may still fetch other variations silently while the phrase plays. That matches strudel.cc and isn't worth a product change.

## Branches and PRs

| Purpose | Branch | PR target | Status |
|---|---|---|---|
| Product brief, feature doc and this task brief | `enhancement/41-strudel-sound-parity` | `develop`, refs #41, no `Closes` | [#42](https://github.com/wygarner/streusel/pull/42) merged 2026-11-19; plan approved |
| PR 1: sources, protocol, player loading, catalog and preview, player docs (subtasks 1–3, the player parts of 5 and 6, 7 except the two-iframe note) | `enhancement/41-strudel-sound-player`, cut from `develop` after #42 merged | `develop`, refs #41 (does not close it) | [#44](https://github.com/wygarner/streusel/pull/44) merged 2026-11-19 |
| PR 2: nav item, Sounds page, `PlayerFrame`, page tests and docs (subtasks 4, the page parts of 5 and 6, the two-iframe note) | `enhancement/41-strudel-sound-page`, cut from `develop` **after PR 1 merges** (not from the PR 1 branch) | `develop`, `Closes #41` | Open as [#45](https://github.com/wygarner/streusel/pull/45); awaiting review and human merge |
