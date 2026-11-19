# Strudel sound parity

> **Status:** Planned ([#41](https://github.com/wygarner/streusel/issues/41)). Not yet implemented.
> **Brief:** [tasks/strudel-sound-parity/product-brief.md](../../../../tasks/strudel-sound-parity/product-brief.md)

## User problem and outcome

People learn Strudel on [strudel.cc](https://strudel.cc) and copy code from it: the docs, the examples, other people's tracks. Streusel's player loads far fewer sounds than the strudel.cc REPL, so much of that code plays silently or only partly. Today the player loads `tidalcycles/dirt-samples` and eight TR-909 drum names ([player-sandbox.md § Samples](../../../system-docs/engineering/player-sandbox.md#samples)). Names such as `piano`, `gm_acoustic_bass`, `.bank("RolandTR808")`, `casio` or the ZZFX synths do nothing.

**Outcome:** a sound name that works by default on strudel.cc also works in Streusel's player, and patterns Streusel already makes sound the same as before.

## Target user

Someone writing or pasting Strudel code in Create, including code the AI wrote. Today that is Wyatt on the hosted instance; later it includes self-hosters.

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

### Loading and failure

- **Play** becomes available as soon as it does today. The new sounds must not make the player noticeably slower to become ready.
- An individual sound may take a moment to load on first use, as it does on strudel.cc.
- If one source of sounds can't be reached, every other sound still plays. Synths always play.
- A pattern that uses an unknown or unreachable sound behaves as it does now. Other parts keep playing, and nothing crashes.

## Non-goals

- A sound browser, sound picker or preview panel like the strudel.cc "sounds" tab.
- Users' own samples: uploading samples, `samples('github:…')` from arbitrary repos, local folders or IndexedDB samples.
- Teaching the AI or pattern-gen to use the new sounds. Their prompts, eval and output stay as they are, and that can be a follow-up.
- Copying strudel.cc's other REPL extras that aren't sounds, such as visuals, `@strudel/draw` features, MIDI or OSC output.
- Tracking strudel.cc's sound list automatically as it changes.
- Changes to audio conversion, the AI key, saved tracks or the app's own CSP.

## Acceptance criteria

1. In Create, each example name in [Available sounds](#available-sounds) plays audibly in a short pattern, for example `note("c3 e3 g3").s("piano")` or `s("bd sd").bank("RolandTR808")`.
2. A test checks that each group in the table is registered in the player (headless or e2e is engineering's choice).
3. For each pattern-gen drum name, the sample that plays with no `.bank()` is the same TR-909 sample as before this change.
4. When one sound source is blocked (in a test), the player still becomes ready, synths and every other source still play, and no error stops playback of the whole pattern.
5. Time from page load to **Play** enabled stays within a budget that engineering sets and records, measured before and after.
6. The player sandbox is unchanged. It still has an opaque origin with `sandbox="allow-scripts"`, it never requests anything from Streusel's server, and its CSP allows network access only to the sound hosts that [player-sandbox.md](../../../system-docs/engineering/player-sandbox.md) lists.
7. `player-sandbox.md` § Samples lists every sound source, its host, the version or commit pinned, and its license.
8. The app's AGPL/attribution surface (for example the About section or a NOTICE file) credits the sample and soundfont collections as their licenses require.

## Privacy and security

- **Third-party requests.** Playing a sound fetches it from a public host, as already happens with `raw.githubusercontent.com`. That host sees the user's IP address and which sound files were requested. It never receives pattern code, audio, track names or the AI key. This is acceptable for the hosted instance, which has one user. Self-hosting docs should say which hosts the player contacts.
- **Sandbox is non-negotiable.** Untrusted pattern code keeps running in the opaque-origin iframe. Adding hosts to the player's `connect-src`/`media-src` widens where pattern code can send requests, so the list stays a short, explicit allowlist with no wildcards. Engineering owns that choice and records the reasoning.
- **No new server involvement.** The player still fetches nothing from Streusel's server (#30). Uploaded audio stays temporary, and the server never sees an AI key. This feature touches neither.
- **Licensing.** Streusel is AGPL-3.0. Each sample or soundfont collection has its own license, and some may require attribution or may be unclear. Engineering must check every collection before shipping. A collection whose license is unclear is left out, and the docs say so. It is not shipped regardless.

## Decisions and assumptions

- **Decision:** the target is strudel.cc's default sound set as registered by the REPL's `prebake` on Codeberg `uzu/strudel` `main`, checked **2026-11-18**. Engineering pins an exact revision.
- **Decision:** pattern-gen's eight drum names keep their TR-909 mapping (see [Existing patterns don't change](#existing-patterns-dont-change)).
- **Assumption:** "the sounds on strudel.cc" means its built-in defaults, not a browsing UI or user-imported samples.
- **Assumption:** loading sounds from third-party public hosts is acceptable, as it already is for dirt-samples.
- **For engineering, not product:** where the sounds are hosted (strudel's CDN `strudel.b-cdn.net`, GitHub, or a mirror Streusel controls), the CSP changes, the `@strudel/soundfonts` dependency and version, how sound maps are loaded at startup, and how the new hosts are kept out of the opaque-origin/cookie trap from #30.

## Open product questions

1. Should the AI be told about the new sounds, so generated tracks use pianos, GM instruments and drum banks? Proposed as a follow-up issue once this ships.
2. Do we want a simple list of available sound names in the app later, even without previews?

## Risks

- **License incompatibility.** Some collections may not be redistributable or may need attribution we can't provide well. Mitigation: per-collection check, and leave out anything unclear.
- **Third-party availability and drift.** strudel.cc's CDN or GitHub Pages may change paths, rate-limit or disappear. Mitigation: pin revisions, handle failures per source, and consider mirroring.
- **Wider network reach for untrusted code.** Each new allowed host is another place pattern code can send requests. Mitigation: keep the allowlist small and exact.
- **Bandwidth and startup time.** Loading more maps at startup may slow down **Play**. Mitigation: acceptance criterion 5.
- **Name collisions.** A new map may redefine a name already in use (`bd`, `piano`) and change existing tracks. Mitigation: acceptance criterion 3, plus an engineering check for collisions.

## Related constraints

- [architecture.md](../../../system-docs/engineering/architecture.md): running untrusted code, AGPL license
- [player-sandbox.md](../../../system-docs/engineering/player-sandbox.md): CSPs, self-contained player, samples
- [stack.md](../../../system-docs/engineering/stack.md): pinned Strudel versions
- [configuration-and-secrets.md](../../../system-docs/security/configuration-and-secrets.md)
- [pattern-gen](../pattern-gen/), [ai-assisted-track-creation](../ai-assisted-track-creation/)
