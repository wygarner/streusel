# Strudel sound parity and the Sounds page

> **Status:** Planned ([#41](https://github.com/wygarner/streusel/issues/41)). Not yet implemented.
> **Brief:** [tasks/strudel-sound-parity/product-brief.md](../../../../tasks/strudel-sound-parity/product-brief.md)

## User problem and outcome

People learn Strudel on [strudel.cc](https://strudel.cc) and copy code from it: the docs, the examples, other people's tracks. Streusel's player loads far fewer sounds than the strudel.cc REPL, so much of that code plays silently or only partly. Today the player loads `tidalcycles/dirt-samples` and eight TR-909 drum names ([player-sandbox.md § Samples](../../../system-docs/engineering/player-sandbox.md#samples)). Names such as `piano`, `gm_acoustic_bass`, `.bank("RolandTR808")`, `casio` or the ZZFX synths do nothing.

Even once those sounds load, nothing in Streusel shows which sounds exist. Users have to know the names from strudel.cc's docs.

**Outcome:**

1. A sound name that works by default on strudel.cc also works in Streusel's player. Patterns Streusel already makes sound the same as before.
2. A **Sounds** page in the side navigation lets the user browse and search every available sound, hear a short preview, and copy the name to use in code.

## Target user

Someone writing or pasting Strudel code in Create, including code the AI wrote, who wants to know which sounds they can use. That is the operator running their own Streusel fork on localhost.

## Product behavior

### Available sounds

The player offers every sound the strudel.cc REPL registers by default, as of the reference date in [Decisions and assumptions](#decisions-and-assumptions):

| Group | Examples of names that must play |
|---|---|
| Built-in synths (already available) | `sawtooth`, `square`, `triangle`, `sine` |
| ZZFX synths | `z_sawtooth`, `z_noise` |
| Tidal drum machines, every bank, with strudel.cc's bank aliases | `s("bd sd").bank("RolandTR808")`, `.bank("tr909")` |
| Piano | `piano` |
| VCSL (Versilian Community Sample Library) | instrument names from the VCSL map |
| uzu drumkit and uzu wavetables | names from those maps |
| Mridangam | names from the mridangam map |
| Dirt-Samples set used by strudel.cc | `casio`, `crow`, `insect`, `wind`, `jazz`, `metal`, `east`, `space`, `numbers` |
| General MIDI soundfonts | `gm_acoustic_bass`, `gm_epiano1` |

The player also keeps the full `tidalcycles/dirt-samples` set it loads now. Streusel already offers it, and strudel.cc's REPL does not load all of it.

### Existing patterns don't change

The eight drum names that pattern-gen emits (`bd sd hh oh cp lt cr rd`) keep their current TR-909 sounds when no `.bank()` is given. Converted tracks and saved tracks that use them sound exactly as before. This can differ from what strudel.cc plays for a bare `bd`, and we accept that difference.

### Loading and failure in the player

- **Play** becomes available as soon as it does today. The new sounds must not make the player noticeably slower to become ready.
- An individual sound may take a moment to load on first use, as it does on strudel.cc.
- If one source of sounds can't be reached, every other sound still plays. Synths always play.
- A pattern that uses an unknown or unreachable sound behaves as it does now. Other parts keep playing, and nothing crashes.

### Sounds page

**Navigation**

- The side navigation gains a fourth item, **Sounds**, after Create: Library, Imports, Create, Sounds. *(Assumption: order.)*
- It follows every rule in [side-navigation](../side-navigation/README.md):
  - an icon and a text label;
  - an active state;
  - an accessible name when collapsed;
  - its own URL, so reload, Back and Forward work.

**Listing**

- Sounds are grouped by the groups in [Available sounds](#available-sounds), in that order. Each group shows its name and how many entries it has. Groups can be collapsed. *(Assumption: all groups start collapsed except the first, so the page stays short.)*
- **What counts as an entry:**
  - For a sample set, each entry is a sound name, for example `piano` or `casio`, with its number of variations when there is more than one, for example `casio · 3`.
  - For drum machines, each entry is a **bank**, for example `RolandTR808`, showing the drum names it contains (`bd sd hh …`). The 72 banks × 10 sounds are not listed as separate keys.
  - For GM soundfonts and synths, each entry is a name.
- The list shows exactly what the player can play. It never shows a name the player doesn't have.

**Search**

- One search box filters every group by name as the user types. Matching ignores case and works on parts of names: `808` finds `RolandTR808`, and `bass` finds `gm_acoustic_bass`.
- Groups with no matches are hidden while searching. If nothing matches anywhere, a "No sounds match" message appears with a way to clear the search.

**Preview**

- Every entry has a **Preview** button with an accessible name such as "Preview piano".
- A preview plays a short, fixed phrase of a few seconds that suits the sound:
  - a few notes for pitched sounds (synths, piano, VCSL instruments, GM, wavetables);
  - a short beat for a drum-machine bank, using that bank's drums;
  - one hit for one-shot samples.
- **One sound plays at a time.** Starting a preview stops any other preview and any pattern playing from Create. While a preview plays, its button becomes **Stop**. The preview stops by itself at the end of the phrase.
- The first preview of a sound may take a moment while it downloads. The button shows that it's loading.
- If a preview can't play because the sound couldn't load or audio is blocked, the entry says so in plain text. The rest of the page keeps working. When the browser needs a click to start audio, the same rule as Create applies.
- Previews play through the same sandboxed player as Create. The Sounds page never runs pattern code itself.

**Copy**

- Every entry has **Copy** with an accessible name, which copies the text to use in code: `piano`, `gm_acoustic_bass`, or for a bank `.bank("RolandTR808")`. The page confirms the copy briefly and accessibly.

**Unavailable sources**

- When one sound source can't be reached, its group still appears, marked "Unavailable right now", with no entries. Every other group still works. Reloading the page tries again.

**Credits**

- The page links to the third-party sounds notice, which credits each collection and its source. This is one of the attribution places that acceptance criterion 8 requires.

**Layout**

- Works with the keyboard alone, and at phone width with no horizontal scrolling.

## Non-goals

- Inserting a sound into Create from the Sounds page ("Use in Create"), or starter code snippets. *(Later: Create's side panel gained a Sounds tab with inline Insert, #46; see [Create workspace § Sounds tab](../create-workspace/README.md#sounds-tab).)*
- Favorites, recently used sounds, tags beyond the groups, or sorting options.
- Waveform pictures, sample details (length, file name, license per sample), or controls to tweak a preview (pitch, speed, effects).
- Users' own samples: uploading samples, `samples('github:…')` from arbitrary repos, local folders or IndexedDB samples.
- Teaching the AI or pattern-gen to use the new sounds. Their prompts, eval and output stay as they are, and that can be a follow-up.
- Copying strudel.cc's other REPL extras that aren't sounds, such as visuals, `@strudel/draw` features, MIDI or OSC output.
- Tracking strudel.cc's sound list automatically as it changes.
- Rehosting, mirroring, or packaging any sound collection into Streusel's repo or images. Small name or alias *maps* are not sounds.
- Changes to audio conversion, the AI key, saved tracks or the app's own CSP.

## Acceptance criteria

**Sounds in the player**

1. In Create, each example name in [Available sounds](#available-sounds) plays audibly in a short pattern, for example `note("c3 e3 g3").s("piano")` or `s("bd sd").bank("RolandTR808")`.
2. A test checks that each group in the table is registered in the player (headless or e2e is engineering's choice).
3. For each pattern-gen drum name, the sample that plays with no `.bank()` is the same TR-909 sample as before this change.
4. When one sound source is blocked (in a test), the player still becomes ready, synths and every other source still play, and no error stops playback of the whole pattern.
5. Time from page load to **Play** enabled stays within a budget that engineering sets and records, measured before and after.
6. The player sandbox is unchanged. It still has an opaque origin with `sandbox="allow-scripts"`, it never requests anything from Streusel's server, and its CSP allows network access only to the sound hosts that [player-sandbox.md](../../../system-docs/engineering/player-sandbox.md) lists.
7. `player-sandbox.md` § Samples lists every sound source, its host, the version or commit pinned, and its license (or "none declared").
8. A third-party sounds notice credits every collection by name and source repo. The Sounds page and the README link to it.

**Sounds page**

9. **Sounds** appears in the side navigation after Create, meets every side-navigation criterion (active state, collapsed accessible name, own URL, reload, Back and Forward), and the existing navigation tests still pass.
10. The page lists every group from [Available sounds](#available-sounds) with entries as described, and only names the player can actually play. A test compares the page's names with what the player has registered.
11. Search filters as described, including partial and case-insensitive matches, hides empty groups, and shows the "No sounds match" state with a way to clear it.
12. Preview plays a fitting short phrase for at least one entry in every group. Only one sound plays at a time: starting a preview stops other previews and Create playback. The button shows loading, Stop, and failure states.
13. Previews run only through the sandboxed player. The existing player-sandbox isolation tests still pass, and the parent app still contains no pattern evaluator.
14. Copy puts the exact usable text on the clipboard (a bank copies as `.bank("Name")`) and confirms it accessibly.
15. With one source blocked, its group shows "Unavailable right now" and every other group still lists, searches and previews.
16. The page works with the keyboard alone, every button has an accessible name, and at phone width there's no horizontal scrolling.
17. The Sounds page makes no request to the Streusel API and stores nothing new in the browser.

## Privacy and security

- **Third-party requests.** Previewing or playing a sound fetches it from the collection's public GitHub repo, as already happens with `raw.githubusercontent.com`. That host sees the user's IP address and which sound files were requested. It never receives pattern code, audio, track names, search text or the AI key. This is acceptable for a single-operator, localhost-only product. Operator docs should say which hosts the player contacts.
- **Sandbox is non-negotiable.** Untrusted pattern code keeps running in the opaque-origin iframe. Previews are fixed phrases that the app builds from a known sound name, and they also run only in that iframe. Adding hosts to the player's `connect-src`/`media-src` widens where pattern code can send requests, so the list stays a short, explicit allowlist with no wildcards. Engineering owns that choice and records the reasoning.
- **No new server involvement.** The player still fetches nothing from Streusel's server (#30). The Sounds page calls no Streusel API. Uploaded audio stays temporary, and the Anthropic key stays on the local server and never reaches the player or the sound hosts ([Server-managed Create AI](../server-managed-create-ai/README.md)). This feature touches neither.
- **No new stored data.** Search text and open groups are not persisted. *(Assumption.)*
- **Licensing.** Streusel is AGPL-3.0-or-later. See the licensing decision below. Every collection is credited in the third-party sounds notice.

## Decisions and assumptions

- **Decision:** the target is strudel.cc's default sound set as registered by the REPL's `prebake` on Codeberg `uzu/strudel` `main`, checked **2026-11-18**. Engineering pins an exact revision.
- **Decision:** pattern-gen's eight drum names keep their TR-909 mapping (see [Existing patterns don't change](#existing-patterns-dont-change)).
- **Decision (Wyatt, 2026-11-18): the Sounds page is in the side navigation, with browsing, search, preview and copy.** Inserting into Create is not included.
- **Decision (Wyatt, 2026-11-18): licensing.** A sound collection is allowed when all of these hold:
  1. it is fetched by the user's browser directly from the original authors' public repo, pinned to a commit;
  2. Streusel never rehosts, mirrors, or bakes its audio into the repo, the images or a CDN;
  3. it is credited by name and source in the third-party sounds notice.

  This covers collections with no declared license, including the tidal drum machines (and the TR-909 kit already in use), mridangam, uzu-wavetables and the dough-samples maps. Collections with a declared license must also meet that license's terms, for example attribution. **Rehosting or mirroring any collection needs a new product decision.**
- **Assumption:** "the sounds on strudel.cc" means its built-in defaults, not user-imported samples.
- **Assumption:** loading sounds from third-party public hosts is acceptable, as it already is for dirt-samples.
- **Assumption:** Sounds comes after Create in the nav, and the page starts with only the first group expanded.
- **For engineering, not product:**
  - where the sounds are fetched from, within the licensing decision;
  - the CSP;
  - the `@strudel/soundfonts` dependency;
  - how the parent learns the list of sound names, for example a player-protocol message or names derived from the same pinned sources (a protocol change must be planned and documented);
  - how a preview is sent to and stopped in the player;
  - the exact preview phrases;
  - startup loading;
  - keeping the new hosts out of the opaque-origin/cookie trap from #30.

## Open product questions

1. Should the AI be told about the new sounds, so generated tracks use pianos, GM instruments and drum banks? Proposed as a follow-up issue once this ships. **Answered (2026-11-20): yes, through a Sounds tool. See [Create Agent](../create-agent/README.md).**
2. Is "Use in Create" (insert a starter line) worth a follow-up once the Sounds page exists?

## Risks

- **Third-party availability and drift.** A source repo may move, rate-limit or disappear. Mitigation: pin revisions, handle failures per source, and show "Unavailable right now" on the Sounds page.
- **License risk accepted.** Some collections have no declared license. Mitigation: never rehost, credit every collection, and remove a collection promptly if its authors object.
- **Wider network reach for untrusted code.** Each new allowed host is another place pattern code can send requests. Mitigation: keep the allowlist small and exact.
- **Previews interrupting work.** A preview stops playback in Create, which could surprise a user. Mitigation: the "one sound at a time" rule is explicit, and Create's Play is one click away.
- **Name collisions and list size.** A new map may redefine a name already in use (`bd`, `piano`). Long lists (72 banks, 129 GM, VCSL) may be hard to scan. Mitigation: acceptance criterion 3, collapsed groups, and search.

## Related constraints

- [architecture.md](../../../system-docs/engineering/architecture.md): running untrusted code, AGPL license
- [player-sandbox.md](../../../system-docs/engineering/player-sandbox.md): CSPs, self-contained player, message protocol, samples
- [stack.md](../../../system-docs/engineering/stack.md): pinned Strudel versions
- [configuration-and-secrets.md](../../../system-docs/security/configuration-and-secrets.md): browser storage table (no new entries)
- [side-navigation](../side-navigation/README.md): navigation rules the Sounds item must follow
- [pattern-gen](../pattern-gen/), [ai-assisted-track-creation](../ai-assisted-track-creation/)
