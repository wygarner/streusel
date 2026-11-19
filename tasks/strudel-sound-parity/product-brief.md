---
title: Strudel sound parity and a Sounds page in the side nav
type: enhancement
issue: 41
status: ready-for-engineering
---

# Product brief: Strudel sound parity and the Sounds page

## Problem and intended outcome

Code copied from strudel.cc often plays silently, or only partly, in Streusel. The player loads `tidalcycles/dirt-samples` and eight TR-909 drum names. The strudel.cc REPL also registers drum-machine banks, piano, VCSL, uzu kits and wavetables, mridangam, General MIDI soundfonts and ZZFX synths. Nothing in Streusel shows which sounds exist.

**Outcome:**

1. A sound name that works by default on strudel.cc also works in Streusel's player, and patterns Streusel already makes sound the same as before.
2. A **Sounds** page in the side nav lets the user browse, search, preview and copy every available sound.

## Scope

**Sounds in the player** (unchanged from the first version of this brief)

- Register strudel.cc's default sound set in the player, based on the REPL's `prebake` on Codeberg `uzu/strudel` `main`, checked 2026-11-18. That set is:
  - the ZZFX synths;
  - every `tidal-drum-machines` bank, plus the bank alias map;
  - `piano`, `vcsl`, `uzu-drumkit`, `uzu-wavetables` and `mridangam`;
  - strudel.cc's Dirt-Samples subset;
  - the `@strudel/soundfonts` GM instruments.
- Keep the current full `dirt-samples` set and the built-in synths.
- Keep the TR-909 mapping for pattern-gen's `bd sd hh oh cp lt cr rd` when no `.bank()` is given.
- Handle failures per source, so one unreachable source silences only its own sounds.
- Document each source's host, pinned revision and license in `player-sandbox.md`, and credit every collection in a third-party sounds notice.

**Sounds page (new)**

- **Nav:** add a **Sounds** item after Create: Library, Imports, Create, Sounds. It follows every side-navigation rule.
- **Listing:**
  - grouped by sound group, with counts, in groups that can be collapsed;
  - sample sets list sound names, with a variation count;
  - drum machines list banks, each with the drums it contains;
  - GM soundfonts and synths list names;
  - the list never shows a name the player can't play.
- **Search:** filters every group, ignoring case and matching parts of names. It hides empty groups and shows a "No sounds match" state with a way to clear it.
- **Preview:**
  - a short, fixed phrase that suits the sound (notes, a beat, or one hit);
  - one sound at a time, so starting a preview stops other previews and Create playback;
  - shows loading, Stop and failure states;
  - runs only through the sandboxed player.
- **Copy:** copies the usable text (`piano`, or `.bank("RolandTR808")` for a bank) and confirms the copy accessibly.
- **Unavailable sources:** a group whose source failed shows "Unavailable right now". The others keep working.
- **Credits:** the page links to the third-party sounds notice.

## Non-goals

- "Use in Create" or starter snippets.
- Favorites, recents, extra tags, sort options, waveforms, per-sample details, or preview controls.
- User or custom samples, including arbitrary `github:` repos, uploads, local folders and IndexedDB.
- Changes to the AI prompt or eval, or to pattern-gen output.
- strudel.cc features other than sounds, such as visuals, MIDI and OSC.
- Following strudel.cc's sound list automatically.
- Rehosting or mirroring any sound collection.
- Changes to conversion, saved tracks, AI key storage or the app CSP.

## User-visible requirements and acceptance criteria

The full list, criteria 1–17, is in the durable doc: [README § Acceptance criteria](../../docs/product-docs/features/strudel-sound-parity/README.md#acceptance-criteria).

**Player (1–8)**

- Every example sound plays in Create.
- A test checks that every group is registered.
- TR-909 is unchanged for bare drum names.
- One blocked source doesn't break the rest.
- Time to **Play** stays within budget.
- The sandbox and CSP are unchanged in principle.
- Sources, pins and licenses are documented.
- A third-party sounds notice exists and is linked.

**Sounds page (9–17)**

- **Sounds** is in the nav and meets every nav rule.
- The page lists every group, matching the player's registered names (tested).
- Search behaves as specified.
- Preview works for every group, with one sound at a time and loading, Stop and failure states.
- Previews run only in the sandbox, and the isolation tests still pass.
- Copy puts the exact text on the clipboard.
- With one source blocked, only that group is marked unavailable.
- The page works by keyboard and at phone width.
- The page calls no Streusel API and adds no browser storage.

## Links

- Durable doc: [docs/product-docs/features/strudel-sound-parity/README.md](../../docs/product-docs/features/strudel-sound-parity/README.md)
- Task brief: [task-brief.md](task-brief.md) (owned by `/engineering`; needs re-planning for the Sounds page and the licensing decision)
- Issue: [#41](https://github.com/wygarner/streusel/issues/41)
- Docs PR: [#42](https://github.com/wygarner/streusel/pull/42)
- [architecture.md](../../docs/system-docs/engineering/architecture.md)
- [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md)
- [stack.md](../../docs/system-docs/engineering/stack.md)
- [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)
- [side-navigation](../../docs/product-docs/features/side-navigation/README.md)

## Assumptions, decisions, open questions, and risks

**Decisions made**

- The target is strudel.cc's REPL default set as of 2026-11-18, pinned by engineering.
- Existing drum names keep their TR-909 sounds.
- **(2026-11-18, Wyatt) Sounds page: browse, search, preview and copy.** No insert-into-Create.
- **(2026-11-18, Wyatt) Licensing (resolves task-brief P1).** A collection is allowed when all of these hold:
  1. the browser fetches it from the original authors' public repo, pinned to a commit;
  2. Streusel never rehosts or mirrors it;
  3. the third-party sounds notice credits it.

  This covers the collections with no declared license, including the drum machines and today's TR-909 kit. Declared licenses' terms must also be met. Rehosting needs a new product decision.
- Task-brief P2 (TR-909 always wins over a bare `bd`) is confirmed. No doc note is needed beyond [Existing patterns don't change](../../docs/product-docs/features/strudel-sound-parity/README.md#existing-patterns-dont-change).

**Assumptions**

- "The sounds on strudel.cc" means its built-in defaults.
- Sounds comes after Create in the nav.
- Only the first group starts expanded.
- Search text and open groups aren't persisted.

**For engineering to decide (not product)**

- How the parent gets the sound-name list (player protocol vs. the same pinned sources).
- How previews are sent and stopped.
- The exact preview phrases.
- Hosting within the licensing decision, CSP, dependency versions and startup loading.
- Any new host must work from the opaque-origin frame without cookies (#30).

**Open questions**

1. Should the AI later be told about these sounds? Proposed follow-up issue.
2. Should "Use in Create" be a follow-up?

**Risks**

- Source repos may change or go down.
- Accepted license risk for collections with no declared license (mitigation: credit them, never rehost, remove on request).
- More allowed hosts give untrusted pattern code more network reach.
- Previews stop Create playback.
- Long lists may be hard to scan, and a new map may override an existing name.

## Source request

Wyatt asked whether Streusel can offer the sounds available on strudel.cc. They then asked for them to be reachable from the side nav as "Sounds", chose browse, search, preview and copy for that page, and chose to allow collections with no declared license as long as Streusel never rehosts them.
