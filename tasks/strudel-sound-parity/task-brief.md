---
title: Strudel sound parity — load strudel.cc's default sounds in the player
type: enhancement
issue: 41
status: proposed
---

# Task brief: Strudel sound parity

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Strudel sound parity](../../docs/product-docs/features/strudel-sound-parity/README.md)
- Issue: [#41](https://github.com/wygarner/streusel/issues/41) (`enhancement`)
- Contracts:
  - [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md): CSPs, self-contained player, § Samples
  - [architecture.md § Running untrusted code](../../docs/system-docs/engineering/architecture.md)
  - [stack.md](../../docs/system-docs/engineering/stack.md): Strudel package versions, license, branch model
  - [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md): no change
- Upstream reference: strudel.cc REPL `website/src/repl/prebake.mjs` (Codeberg `uzu/strudel` `main`, read 2026-11-18)

## Summary

This is a change to the player only: `apps/web/src/player/` plus docs. No API, worker, database, shared contract, protocol message or app-CSP changes are needed.

**Finding that shapes the plan:** strudel.cc loads its sample *maps* from `strudel.b-cdn.net` and its soundfonts from `felixroos.github.io`. But every map's `_base` already points at `raw.githubusercontent.com`. Each map and the soundfont data also exist in public GitHub repos. So **every source can be loaded from `raw.githubusercontent.com` pinned to a commit SHA, and the player CSP doesn't change.** That host is already in `SAMPLE_HOSTS`. The only file not on GitHub is the 1.7 KB drum-machine alias map, which we vendor into the repo.

| Group | strudel.cc source | Streusel source (all `https://raw.githubusercontent.com/…`) | Pinned SHA (2026-11-18) |
|---|---|---|---|
| Synths | `registerSynthSounds` | unchanged | n/a |
| ZZFX | `registerZZFXSounds` (`@strudel/webaudio` 1.3.0, already a dependency) | no network | n/a |
| Tidal drum machines (all banks) | `strudel.b-cdn.net/tidal-drum-machines.json` | `felixroos/dough-samples/<sha>/tidal-drum-machines.json` (124 KB) | `9eacfc86ec4393e68a463ff52b01c19cfaa77f38` |
| Bank aliases (`.bank("tr909")`) | `strudel.b-cdn.net/tidal-drum-machines-alias.json` | **vendored** `apps/web/src/player/sounds/drum-machine-aliases.json`, passed to `aliasBank` | copied 2026-11-18 |
| Piano | `…/piano.json` | `felixroos/dough-samples/<sha>/piano.json` | same as above |
| VCSL | `…/vcsl.json` | `felixroos/dough-samples/<sha>/vcsl.json` (184 KB) | same as above |
| Mridangam | `…/mridangam.json` | `felixroos/dough-samples/<sha>/mridangam.json` | same as above |
| uzu drumkit | `…/uzu-drumkit.json` | `tidalcycles/uzu-drumkit/<sha>/strudel.json` | `2f3e05c70ab4d73ad053a1467adec89bd27377a0` |
| uzu wavetables | `…/uzu-wavetables.json` | `tidalcycles/uzu-wavetables/<sha>/strudel.json` | `3432ce3f35746356728f9bea3fea4b76624f98cd` |
| Dirt-Samples subset (`casio`, `crow`, …) | inline object map | already covered by the full `dirt-samples` set we load. Pin it: `tidalcycles/dirt-samples/<sha>/strudel.json` in place of `github:…` (`main`) | `e6f801712fe7f4753ebedc04afa544e34c2f9501` |
| GM soundfonts (`gm_*`, 129 names) | `@strudel/soundfonts` → `felixroos.github.io/webaudiofontdata/sound` | `@strudel/soundfonts@1.3.0` with `setSoundfontUrl('…/felixroos/webaudiofontdata/<sha>/sound')` | `23ca907d4370a04fd89ca483a92915e4d6159ab9` |

`@strudel/soundfonts@1.3.0` is AGPL-3.0-or-later and depends on exactly `@strudel/core` 1.2.6 and `@strudel/webaudio` 1.3.0, our current pins. It adds `sfumato` and `soundfont2` to the player bundle.

**Pinning `_base`:** the upstream JSON maps set `_base` to a branch (`main`/`master`), so the audio files themselves would float. The loader fetches each map from its pinned URL, rewrites `_base` to the same repo at the pinned SHA, and registers the resulting object. Engineering confirms each `_base` repo's SHA in subtask 1. Maps whose `_base` points at a *different* repo (for example VCSL → `sgossner/VCSL`, mridangam → `yaxu/mrid`, the drum machines → their sample repo) get that repo's SHA, recorded in the sources module.

## Subtasks (narrow → wide)

There are no shared contracts, API, worker or migration changes. They start at the player.

### 1. License and source audit (docs only, no code)

- For each row above, plus each `_base` repo the maps point to (`sgossner/VCSL`, `yaxu/mrid`, the drum-machine sample repo, `felixroos/webaudiofontdata`, `tidalcycles/dirt-samples`), record: repo, pinned SHA, declared license (or "none declared") and attribution text required.
- Findings so far: `uzu-drumkit` is Unlicense, VCSL is CC0-1.0, `webaudiofontdata` is MIT at the repo level (font origins vary), and `@strudel/soundfonts` is AGPL-3.0-or-later. **No license declared** on GitHub for `felixroos/dough-samples`, `ritchse/tidal-drum-machines`, `yaxu/mrid` or `tidalcycles/uzu-wavetables`.
- Output: `docs/third-party-sounds.md` (the attribution surface for AC 8), linked from `player-sandbox.md` and the README.
- **Gate:** the product rule ("a collection whose license is unclear is left out") applied strictly would remove the drum machines, including the TR-909 kit that AC 3 requires. See **P1** below. Collections with a clear license proceed. The four with no declared license wait for product's answer.

### 2. Sound source registry: `apps/web/src/player/sounds/sources.ts`

- Pure data and helpers, with no Strudel imports, so it's unit-testable:
  - one `SoundSource` entry per row: `id` (`'drum-machines' | 'piano' | 'vcsl' | 'mridangam' | 'uzu-drumkit' | 'uzu-wavetables' | 'dirt-samples'`), `mapUrl`, `pinnedBase`;
  - `SOUNDFONT_URL`;
  - `KIT` and `KIT_SOUNDS` (moved from `main.ts`).
- `pinMap(json, pinnedBase)`: returns the map with `_base` replaced. It throws on a non-object value or a missing `_base`.
- Every URL is built from `SAMPLE_HOSTS[0]` and contains a 40-hex SHA, never `main`, `master` or `HEAD`.
- `drum-machine-aliases.json`: vendored, with a header comment in `sources.ts` naming the upstream file and copy date. It's Strudel project data, so AGPL.

### 3. Player loading: `apps/web/src/player/main.ts`

- `loadSounds()` becomes:
  1. `registerSynthSounds()` and `registerZZFXSounds()`, which are synchronous and make no network requests.
  2. `setSoundfontUrl(SOUNDFONT_URL)` then `registerSoundfonts()` (lazy: a font is fetched on first use).
  3. `Promise.allSettled` over every map source. Each fetches, runs `pinMap`, then `samples(obj)`.
  4. `aliasBank(vendoredAliases)`.
  5. **Last:** the TR-909 kit registration (current code, with its fetch reused from the drum-machines source rather than a second request). Registering last means `bd sd hh oh cp lt cr rd` resolve to TR-909, even though `uzu-drumkit` and `dirt-samples` also define `bd`, `cp`, `cr`, and so on. This is the order that preserves AC 3.
  6. `ready` is posted after step 5, as today. A rejected source never rejects `loadSounds`.
- `strudel.d.ts`:
  - add `registerZZFXSounds(): void` and `aliasBank(map: Record<string, string>): void` to `@strudel/webaudio`;
  - add `declare module '@strudel/soundfonts'` with `registerSoundfonts(): void` and `setSoundfontUrl(url: string): void`;
  - widen `samples`' map type to the real shape (`Record<string, string[] | Record<string, string> | string>`). Use exact types, not `any`.
- `apps/web/package.json`: add `@strudel/soundfonts` at exactly `1.3.0`.
- **Soundfont security note:** `@strudel/soundfonts` `fetch`es each font as `.js` text and `eval`s it in the player. This already works under the player's `'unsafe-eval'` and `connect-src`, with no CSP change. It means the font repo can run code in the sandbox with the same rights as any pattern: none over the app. Pinning to a SHA limits that to one reviewed revision. Record this in `player-sandbox.md`.
- Keep the eslint rule that stops the parent app from importing Strudel modules. `@strudel/soundfonts` must be added to that restricted list.

### 4. Tests

- **Unit (Vitest)**, `apps/web/src/player/sounds/sources.test.ts`:
  - every URL starts with a `SAMPLE_HOSTS` entry and contains a 40-hex SHA;
  - source IDs are unique;
  - `pinMap` rewrites `_base` and rejects a malformed map;
  - every `KIT_SOUNDS` name exists in a recorded drum-machine fixture under `RolandTR909_*`.
- **CSP regression:** the existing CSP tests, or a new assertion in `csp.test.ts`, check that `SAMPLE_HOSTS` is still exactly `['https://raw.githubusercontent.com']` and that `playerCsp` output is unchanged.
- **E2E (Playwright)**, new `apps/web/e2e/sounds.spec.ts`:
  - Use `page.route` to serve recorded fixture maps (trimmed copies in `apps/web/e2e/fixtures/sounds/`) for every map URL, so CI doesn't depend on GitHub.
  - Read registration from inside the player with the existing pattern in `sandbox.spec.ts`: pattern code throws a report that the app shows as the error text. For example, it can read `soundMap.get()` keys if the scope exposes it. Otherwise engineering finds the equivalent in `superdough` 1.3.0 and notes it.
  - (a) **AC 2:** at least one name from every group is registered (`z_sawtooth`, a `RolandTR808_bd`-style bank key, `piano`, one VCSL name, one mridangam name, one uzu-drumkit name, one `wt_` name, `casio`, `gm_acoustic_bass`), and `.bank("tr909")` resolves through the alias.
  - (b) **AC 3:** the registered `bd sd hh oh cp lt cr rd` entries point at `RolandTR909` files.
  - (c) **AC 4:** with the VCSL map route aborted, the player still becomes ready, (a) holds for every other group, and a `note("c3").s("sawtooth")` pattern reports `playing`.
  - (d) **AC 1 proxy:** evaluating `note("c3").s("piano")` and `note("c2").s("gm_acoustic_bass")` causes a request for a piano sample and a soundfont `.js` under the pinned URLs. The test fulfils both with fixtures.
- The existing `sandbox.spec.ts` "loads nothing from our server" test must still pass unchanged. It covers AC 6.
- **Manual (AC 1, in the review checklist):** in Chromium and Safari, each example name in the product doc's table plays audibly on a local `pnpm dev` build and on a `pnpm build` preview.

### 5. Startup budget (AC 5)

- Measure time from navigation to **Play** enabled, median of 5 runs, in production build preview against live GitHub, before and after. Record both numbers and the bundle size of `player.html` before and after in the PR description and in `player-sandbox.md`.
- **Budget:** median ready time rises by no more than **500 ms**, and `player.html` grows by no more than **150 KB** gzipped. If either is exceeded, stop and report before optimizing. Lazy-registering VCSL is one option, but it changes behavior, so product needs to be asked.

### 6. Docs

- `player-sandbox.md` § Samples:
  - replace the paragraph with the source table (id, repo, SHA, license, `_base` repo);
  - the registration order and why TR-909 is last;
  - per-source failure behavior;
  - the soundfont `eval` note;
  - the measured numbers.
  - The § Player CSP text stays as it is, because nothing changes.
- `stack.md` client row: add `@strudel/soundfonts` 1.3.0. The ngrok row says Strudel samples come "from its own CDNs". Correct it to "from GitHub, fetched by the viewer's browser".
- `docs/third-party-sounds.md` (from subtask 1), linked from the README's license section.
- Product doc status line: unchanged here. `/product` updates it after completion.

## Files likely to change

- `apps/web/src/player/main.ts`, `apps/web/src/player/strudel.d.ts`
- new: `apps/web/src/player/sounds/sources.ts`, `sources.test.ts`, `drum-machine-aliases.json`
- `apps/web/package.json`, `pnpm-lock.yaml`
- `eslint.config.js` (restricted-imports list)
- `apps/web/src/csp.test.ts` (or equivalent): assertions only. `csp.ts` itself must **not** change.
- new: `apps/web/e2e/sounds.spec.ts`, `apps/web/e2e/fixtures/sounds/*`
- `docs/system-docs/engineering/player-sandbox.md`, `docs/system-docs/engineering/stack.md`, new `docs/third-party-sounds.md`, `README.md` (link)

## Contracts and behavior that must not change

- **Player sandbox:**
  - `sandbox="allow-scripts"`, opaque origin;
  - the player CSP string, including `SAMPLE_HOSTS`;
  - inlined single-file `player.html`;
  - zero requests from the player to Streusel's server (#30).
- **Player protocol** (`apps/web/src/protocol/player.ts`): no new messages or fields. Per-source failures are not reported to the parent.
- **pattern-gen output and the headless evaluator:** unchanged. Headless doesn't check sound names, so the AI eval is unaffected.
- **Bare drum names:** `bd sd hh oh cp lt cr rd` sound as TR-909.
- **Privacy:** no audio, AI key, pattern code or track names reach any sound host. Requests are plain GETs for public files.
- **API, worker, queue, uploads and app CSP:** untouched.

## Success criteria

- Product ACs 1–8 met. The mapping from AC to evidence is in subtasks 4–6.
- `pnpm build && pnpm lint && pnpm typecheck && pnpm test` pass, and the web e2e (`pnpm --filter @streusel/web e2e`, or the repo's e2e script) passes, including the unchanged `sandbox.spec.ts`.
- `pnpm audit --prod --audit-level high` is clean after adding `@strudel/soundfonts`.
- `git grep -nE "raw.githubusercontent.com/[^\"']+/(main|master|HEAD)/" apps/web/src/player` returns nothing.

**Test commands:** all TypeScript. No Python is touched, so no `uv` or pytest.

```sh
pnpm install --frozen-lockfile
pnpm --filter @streusel/web test -- sources csp
pnpm --filter @streusel/web exec playwright test e2e/sounds.spec.ts e2e/sandbox.spec.ts
pnpm build && pnpm lint && pnpm typecheck && pnpm test
pnpm audit --prod --audit-level high
```

## Database migration

None. No schema, data or queue changes.

## Logging and alerting

The player runs in the sandbox, has no server logging, and must not call our server. Failures are logged to the player frame's console, as client errors already are (stack.md: no error tracker).

| Failure | Handled in | Log line (level) | Safe fields only |
|---|---|---|---|
| A sound map fails to fetch, parse or pin | `loadSounds` per-source `allSettled` branch | `console.warn('[streusel] sound source unavailable', { source, reason })` | `source` (registry id), `reason` (`'http'` + status, `'network'`, `'parse'`) |
| Soundfont fetch fails on first use | inside `@strudel/soundfonts`, which surfaces as the existing eval or console error | not wrapped. The upstream behavior stays as it is | n/a |
| Alias map registration throws | `loadSounds` | `console.warn('[streusel] sound source unavailable', { source: 'drum-machine-aliases', reason: 'parse' })` | as above |

**Never logged:** pattern code, error messages that echo pattern code, full fetched URLs with query strings (there are none, but don't add them), anything from the parent app.

**Alerting:** none. These failures affect one viewer's browser and leave no server-side signal. Containment switches: none added. There are no new env vars.

## Notes for product (route to `/product`; planning does not decide these)

- **P1 (blocks four collections):** the brief says "a collection whose license is unclear is left out". No license is declared for `felixroos/dough-samples` (the piano map and the drum-machine map), `ritchse/tidal-drum-machines` (the drum samples, including the **TR-909 kit Streusel already ships and that AC 3 requires**), `yaxu/mrid` (mridangam), or `tidalcycles/uzu-wavetables`. Two relevant facts:
  1. Streusel doesn't rehost any of these. The viewer's browser fetches them from the authors' public repos, which is exactly what strudel.cc does.
  2. Applying the rule strictly would remove sounds that are already live.

  Product needs to decide whether "fetched from the original public repo, not redistributed, credited where known" satisfies the rule, or which collections to drop. Implementation of everything else can proceed.
- **P2:** strudel.cc's REPL can resolve a bare `bd`, `cp` or `cr` to uzu-drumkit or Dirt-Samples, depending on load order. Streusel will always play TR-909, as the brief decided. No action is needed unless product wants a note in the doc.

- **P3 (scope change requested 2026-11-18, not yet planned):** Wyatt asked for the sounds to be reachable from the side nav as **Sounds**. That reverses the product doc's non-goal "a sound browser, sound picker or preview panel". Product must define the page before engineering plans it:
  - what it lists and how it's grouped;
  - whether sounds can be previewed (that means playing audio, so it goes through the sandboxed player);
  - search;
  - whether choosing a sound inserts it into Create;
  - where it sits in the nav;
  - empty and failure states.

  Subtasks 1–6 above don't depend on it. The Sounds page will be a separate web subtask and PR, after this plan is updated.

## Branches and PRs

| Purpose | Branch | PR target | Status |
|---|---|---|---|
| Product brief, feature doc and this task brief | `enhancement/41-strudel-sound-parity` | `develop`, refs #41, no `Closes` | Open ([#42](https://github.com/wygarner/streusel/pull/42)), plan awaiting approval |
| Implementation: subtasks 1–6 in one PR (small, player-only) | `enhancement/41-strudel-sound-parity-player`, cut from `develop` **after #42 merges** | `develop`, `Closes #41` | Not started |
