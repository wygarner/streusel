---
title: Strudel sound parity — load strudel.cc's default sounds in the player
type: enhancement
issue: 41
status: ready-for-engineering
---

# Product brief: Strudel sound parity

## Problem and intended outcome

Code copied from strudel.cc often plays silently, or only partly, in Streusel. The player loads `tidalcycles/dirt-samples` and eight TR-909 drum names. The strudel.cc REPL also registers drum-machine banks, piano, VCSL, uzu kits and wavetables, mridangam, General MIDI soundfonts and ZZFX synths.

**Outcome:** a sound name that works by default on strudel.cc also works in Streusel's player. Patterns Streusel already makes sound the same as before.

## Scope

- Register strudel.cc's default sound set in the player, based on the REPL's `prebake` on Codeberg `uzu/strudel` `main`, checked 2026-11-18. That set is:
  - the ZZFX synths;
  - every `tidal-drum-machines` bank, plus the bank alias map;
  - `piano`, `vcsl`, `uzu-drumkit`, `uzu-wavetables` and `mridangam`;
  - strudel.cc's Dirt-Samples subset;
  - the `@strudel/soundfonts` GM instruments.
- Keep the current full `dirt-samples` set and the built-in synths.
- Keep the TR-909 mapping for pattern-gen's `bd sd hh oh cp lt cr rd` when no `.bank()` is given.
- Handle failures per source, so one unreachable source silences only its own sounds.
- Document each source's host, pinned revision and license in `player-sandbox.md`, and credit the collections in the app's attribution surface.

## Non-goals

- A sound browser, picker or previews.
- User or custom samples, including arbitrary `github:` repos, uploads, local folders and IndexedDB.
- Changes to the AI prompt or eval, or to pattern-gen output.
- strudel.cc features other than sounds, such as visuals, MIDI and OSC.
- Following strudel.cc's sound list automatically.
- Changes to conversion, saved tracks, AI key storage or the app CSP.

## User-visible requirements and acceptance criteria

1. Each example name in the durable doc's sound table plays audibly in Create, for example `note("c3 e3 g3").s("piano")`, `s("bd sd").bank("RolandTR808")` and `note("c2").s("gm_acoustic_bass")`.
2. A test checks that every sound group is registered in the player.
3. With no `.bank()`, pattern-gen's eight drum names play the same TR-909 samples as before.
4. With one sound source blocked in a test, the player still becomes ready and all other sounds and synths play.
5. Time to **Play** enabled stays within a budget that engineering measures before and after the change and records.
6. The player sandbox is unchanged: opaque origin, `allow-scripts` only, no requests to Streusel's server. Its CSP allows exactly the sound hosts that are documented.
7. `player-sandbox.md` § Samples lists each source's host, pinned revision and license.
8. The sample and soundfont collections are credited as their licenses require.

## Links

- Durable doc: [docs/product-docs/features/strudel-sound-parity/README.md](../../docs/product-docs/features/strudel-sound-parity/README.md)
- Issue: [#41](https://github.com/wygarner/streusel/issues/41)
- [architecture.md](../../docs/system-docs/engineering/architecture.md)
- [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md)
- [stack.md](../../docs/system-docs/engineering/stack.md)
- [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)

## Assumptions, decisions, open questions, and risks

**Decisions made**

- The target is strudel.cc's REPL default set as of 2026-11-18, pinned by engineering.
- Existing drum names keep their TR-909 sounds.
- Sounds may load from third-party public hosts, as dirt-samples already does.

**Assumptions**

- "The sounds on strudel.cc" means its built-in defaults, not its browsing UI or user-imported samples.

**For engineering to decide (not product)**

- Hosting: `strudel.b-cdn.net` (strudel's CDN), `felixroos.github.io` (soundfonts), GitHub raw, or a mirror Streusel controls.
- Player CSP changes, keeping hosts exact with no wildcards.
- The `@strudel/soundfonts` dependency and version alignment with `@strudel/webaudio` 1.3.0.
- Startup loading strategy and collision checks.
- Any new host must work from the opaque-origin frame without cookies (#30).

**Open questions**

1. Should the AI later be told about these sounds? Proposed follow-up issue.
2. Should a simple list of available sound names appear in the app later?

**Risks**

- A sample or soundfont license may not allow redistribution, or may need attribution. Leave out any collection whose license is unclear.
- A third-party host may change or go down. Mitigation: pin revisions, handle failures per source, consider a mirror.
- More allowed hosts give untrusted pattern code more network reach.
- Startup may get slower.
- A new map may override an existing name.

## Source request

Wyatt asked whether Streusel can offer the sounds available on strudel.cc.
