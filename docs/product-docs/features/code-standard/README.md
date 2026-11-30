# Streusel code standard

**Issue:** [#68](https://github.com/wygarner/streusel/issues/68)  
**Status:** Implemented for imports, Create's visuals and sliders, and the Create agent's prompt v4 (#68 PRs 1–4). The Create chat in the web app adopts v4 when #54's web agent lands.  
**Applies to:** [Structured imports](../structured-imports/README.md) (#66), [Pattern generation](../pattern-gen/README.md) (#6), [Create agent](../create-agent/README.md) (#54), [Create workspace](../create-workspace/README.md) panel inserts (#46)

## User problem and outcome

Streusel writes Strudel code in three places: imports from audio, the Create agent, and the snippets that Create's side panel inserts. Each follows its own rules:

- pattern-gen writes one `stack(...)` with comment-headed stem blocks and `setcps(bpm/60/4)`;
- the agent's prompt asks for `stack(...)` with "a short // comment above each group of parts";
- inserts write bare `s("…")` and `.bank("…")` fragments.

None of them name parts, show the song's structure, or use Strudel's visuals and controls. A user moving between an import and an AI-written track sees two different styles, and neither looks like the Strudel code people share.

**Outcome:** all code Streusel writes follows **one standard**, based on how the Strudel community already writes code (see [Research](#research-basis)). Every track:

- opens with a short metadata header;
- names its musical material and groups its parts by instrument;
- lays out its sections and arrangement where it has them;
- writes harmony as chord names;
- **shows Strudel's piano roll and offers Strudel sliders, which work in Create.**

## Target user

Anyone who opens Streusel code in Create: people learning Strudel from an import, remixers, and people writing with the Create agent. They should be able to read, mute, retune and rearrange a track without first decoding how it was written.

## The standard

These rules define what the user sees. The example is illustrative: engineering chooses the exact Strudel constructs, as long as the rules hold.

### 1. File layout, in this order

1. **Metadata header**: Strudel's comment tags ([strudel.cc › Music metadata](https://strudel.cc/learn/metadata)).
2. **Tempo**: `setcpm(<bpm>/4)`, with the BPM visible as a number. `setcpm` is the form Strudel's docs teach, and it replaces today's `setcps(bpm/60/4)`.
3. **Named musical material**: chord progressions, melodies and riffs as named values.
4. **Instrument groups**: one named group per instrument, holding that instrument's named parts.
5. **Sections and arrangement**, for tracks long enough to have them (see #66). A short loop has a single group of parts and no arrangement.
6. **Output**: one final expression that plays the track, with its visual.

### 2. Metadata header

- Uses Strudel's tags: `@details`, plus `@tag` where useful. Because Streusel names tracks by their file, `@title` is left out, so renaming a track can't leave a stale title in the code.
- States where the code came from in plain words. For example, imports say `@details Imported from audio with Streusel. Sections, instruments and chords are estimates.`, and new Create agent tracks say `@details Written with Streusel Create.`.
- Never contains an uploaded filename, artist, song title or anything else that identifies the source audio.

### 3. Comments

- One short `//` heading above each section and each instrument group, in plain language.
- No comment on every line, and no commentary that repeats the code.
- Commented-out options are welcome where they teach something. For example, an alternative visual such as `// ._punchcard()` follows a common Strudel habit.
- Every part line still ends with a comma, so commenting out any one part leaves valid code. This keeps today's pattern-gen guarantee.

### 4. Named variables

- Musical material is named after what it is: `chords`, `melody`, `bassline`, `riff`. When there are several, they are qualified by section (for example `chords.A`).
- Names are readable English words in lowerCamelCase, with no abbreviations like `chrds` or `ch0rds`. Instrument names come from the fixed list: `drums`, `bass`, `rhythmGuitar`, `leadGuitar`, `guitar`, `keys`, `other`. In comments they are written as words, for example "rhythm guitar".
- Shared material is defined once and reused. For example, the bass and the pad both read the same `chords` progression.

### 5. Named groups per instrument

- Each instrument is one named group (a JavaScript object) whose fields are its named parts, for example `drums.kick`, `drums.snare` and `drums.hihat`. An instrument with a single part may be a single named value, such as `bass`.
- Drum parts use the hit names from pattern-gen's existing mapping (`kick`, `snare`, `hihat`, `openhat`, `clap`, `tom`, `crash`, `ride`).
- **Muting:** one obvious line mutes a part, and one obvious line mutes a whole instrument across the track. This also answers #66's open question about song-wide muting.

### 6. Sections and arrangement

- Sections follow #66: lettered `A`, `B`, `C`… in order of first appearance, never classified as intro, verse or chorus, with each section written once.
- The arrangement reads as a list of sections with their lengths in bars, in song order. It does not use the index-string form (`pickRestart("<0@8 1@8 …>")`) that most community songs use, because that is hard to read.
- Playing one section alone is a one-line change that the comments explain.

### 7. Harmony

- Chordal parts use chord names through Strudel's chord and voicing functions (`chord("<Am F C G>").voicing()`), the most common harmony form in shared Strudel songs. Single-line parts (bass, lead, melody) are notes. The supported chord symbols follow #66.

### 8. Visuals

- Streusel uses **Strudel's own visuals**: `pianoroll`, `punchcard`, `scope`, `spectrum`, `spiral`, `pitchwheel`, their inline `_` forms, and `.color()`. Streusel adds visuals of its own only if a real need appears later.
- **By default, every generated track ends with a piano roll**, the visual most used in Strudel's examples and the community. Each instrument has a **fixed colour** that is the same in every Streusel track, so the user learns, for example, that bass is always the same colour.
- **Create chat piano rolls are coloured and labelled** (2026-11-23). Whenever the Create chat adds a piano roll, in a new file or in an edit the user asked for, each part it shows has its instrument's fixed colour and a label with the instrument's name (`.label("trumpet")`, drawn with `.pianoroll({ labels: 1 })`). Two parts in the same group share a colour and are told apart by their labels. Imports and panel inserts don't add labels. Task: [create-pianoroll-labels](../../../../tasks/create-pianoroll-labels/product-brief.md).
- **Create shows the visual while the track plays**, without hiding or shrinking the code to an unusable size. From [#128](https://github.com/wygarner/streusel/issues/128) (specified, not yet implemented) it is below the side panel on desktop, or below the editor when the panel is hidden or at phone width ([Create workspace § Visual area](../create-workspace/README.md#visual-area)). Until then it is below the editor. It also works for visuals written by the user or the agent.
- A visual never plays sound by itself, and Stop clears or freezes it.

### 9. Controls

- Streusel uses **Strudel's `slider(...)`**. It renders as a draggable control in the code, and dragging changes the sound while the track plays, without restarting it, as on strudel.cc. When the user evaluates again, the code holds the slider's last value.
- **Imports** include one volume slider per instrument group, so a user can rebalance a mix right away. The **Create agent** adds sliders when the user asks for controls, or for the one or two parameters the user is most likely to tweak (for example, a filter sweep). It does not add a slider to every parameter.
- Sliders work in any code in Create, including code the user writes by hand.

### 10. Where the standard applies

| Producer | What changes |
|---|---|
| **Imports** (pattern-gen) | Every new import follows the full standard. #66 builds on it. |
| **Create agent** | A track the agent writes from scratch follows the standard. When it edits a user's file, it follows the file's existing style and changes only what the user asked for. This keeps the current "keep everything the user didn't ask to change" rule. Exception: when the user asks for a piano roll, the agent colours and labels the parts it shows (§8). A new prompt version teaches the standard, and the eval checks it. |
| **New track** (#93) | The code a new track starts from, on first load and after **New**, follows the full standard with labels: the header, `setcpm(120/4)`, a `drums` group with a four-on-the-floor TR-909 kick (`bd*4`) and offbeat D-70 hats, a `jvbass` `bass` line, each part with gain, speed, pan, filter, room, delay, shape and crush sliders that start inside their ranges (#95, #111), an orange `drums` and a blue `bass` mix line, and `.pianoroll({ labels: 1 })`. Its comment still points to writing your own pattern or converting audio on Imports. |
| **Panel inserts** | Sound and bank inserts stay small fragments, but any starter code they write follows the standard's form (quotes, names, comma-ended lines). Inserting a saved **Pattern** copies the user's own code unchanged. |
| **Existing files** | Saved tracks, imports and patterns are never rewritten. |

### Illustrative example (imports)

```js
// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(120/4)

// Chord progressions
const chords = {
  A: "<Am F C G>",
  B: "<F G Em Am>",
}

// Section A
const A = {
  drums: {
    kick:  s("bd ~ ~ ~ bd ~ ~ ~").gain(slider(0.8, 0, 1)),
    snare: s("~ ~ sd ~").gain(slider(0.8, 0, 1)),
  },
  bass:         note("<a1 f1 c2 g1>").s("sawtooth"),
  rhythmGuitar: chord(chords.A).voicing().s("gm_electric_guitar_clean"),
}

// Section B …

// Arrangement: section, length in bars. To hear one section alone, play it instead.
arrange(
  [8, A],
  [8, B],
  [8, A],
).pianoroll()
```

## Research basis

Strudel has no official style guide. The conventions above come from Strudel's documentation at Streusel's pinned version (`@strudel/core` 1.2.6), its 32 official example tunes, and the 91 songs in the pinned [songs collection](https://github.com/eefano/strudel-songs-collection) that the Create agent already uses. Main findings (from the songs collection unless stated otherwise):

- Metadata comments appear in 83/91 songs and are documented by Strudel.
- Comments appear in 86/91, and commented-out lines are used as toggles in 25/91.
- Named `const` values appear in 73/91.
- Chords are written with `chord(...).voicing()` in 51/91.
- `.pianoroll()` is the most common visual: 22/91 songs and 16/32 official tunes. `.color()` appears in 31/91.
- `slider(...)` appears in 5/91.
- Object groups appear in 10/91.
- Sections are mostly written as index strings (`pickRestart`/`inhabit`, 60/91). `arrange` is rare (4/91).

## Non-goals

- Streusel-made visuals or controls beyond Strudel's own. These come later, only if needed.
- Hydra visuals, MIDI and OSC, gamepad or device-motion input, or other Strudel packages the player doesn't load. Each needs its own decision.
- Reformatting or "linting" existing user code, saved tracks or imports.
- A user setting to turn the standard off, or to choose another style.
- Classifying sections by role (see #66).
- Changes to sounds, banks or the Sounds page.

## Acceptance criteria

1. **Imports** match the standard in every snapshot fixture: header, `setcpm`, named material, instrument groups with named parts, lettered sections and arrangement, chord names, a default piano roll with fixed instrument colours, and one volume slider per instrument.
2. **Create agent:** eval fixtures that ask for a new track produce code that follows the standard (header, named instrument groups, piano roll, fixed colours). Edit fixtures still keep the user's existing style and code. The previous and new prompt versions are reported separately. From prompt v5: new tracks' mix lines carry instrument labels, and an edit that asks for a piano roll gets a coloured, labelled one.
3. **Inserts:** starter snippets follow the standard's form, and inserting a saved Pattern still copies it unchanged.
4. **Visuals:** in Create, pressing Play on any track containing a Strudel visual (`pianoroll`, `punchcard`, `scope`, `spectrum`, `spiral`, `pitchwheel`, or an inline `_` form) shows it while the track plays, in the place set by [Create workspace § Visual area](../create-workspace/README.md#visual-area) (#128; below the editor until that is implemented), without hiding the editor. Stop clears or freezes it. A track without a visual shows nothing extra.
5. **Sliders:** `slider(...)` in Create renders as a draggable control in the editor. Dragging changes the playing sound within a fraction of a second without restarting playback, and evaluating again keeps the dragged value.
6. **Muting:** in a generated track, one line mutes a part, and one line mutes an instrument across the whole track. Commenting out any part line leaves valid code.
7. **Privacy:** no generated header, comment or name contains an uploaded filename, title or artist, and logs keep today's fields only.
8. **Sandbox:** the player-sandbox end-to-end test still passes. Visuals and sliders work with the player in its opaque-origin iframe, and the app bundle still contains no Strudel evaluator.
9. **Docs:** the Create agent's Strudel docs snapshot includes the visual-feedback and colours pages, which are excluded today because "the player has no visual output."

## Privacy and security

- **Sandbox stays.** Streusel runs locally, but the sandbox doesn't depend on network exposure. Pattern code (AI output, pasted code, imports, the agent's fetched example songs, soundfont files) runs in the user's own browser. Outside the sandbox, it could reach the local API without any network exposure: overwrite or delete tracks, or spend the operator's Anthropic credits through `/api/ai/messages`. So visuals and sliders must work with pattern code running only in the opaque-origin player ([architecture.md § Running untrusted code](../../../system-docs/engineering/architecture.md); [player-sandbox.md](../../../system-docs/engineering/player-sandbox.md)). Weakening this is a separate architecture decision for engineering, not part of this feature.
- **Audio stays temporary.** This feature only changes how code is written from note events. It doesn't touch uploads, storage or deletion.
- **No AI key in the browser.** The agent's prompt changes go through the existing local API path (#57).
- **Logging.** Generated code, slider values, colours and visual names are not logged.
- **External content.** No new external hosts. Strudel's visuals draw locally.

## Decisions and assumptions

- **Decision (operator, 2026-11-22):** the standard applies to everything Streusel writes: imports, the Create agent and panel inserts.
- **Decision (operator, 2026-11-22):** use Strudel's own visuals and controls, and add Streusel ones only if needed.
- **Decision (operator, 2026-11-22):** "classes" means named groups per instrument (objects with named parts).
- **Decision (operator, 2026-11-22):** the piano roll is on by default in every generated track (not commented out), and each instrument has a fixed colour.
- **Decision (operator, 2026-11-22):** imports include one volume slider per instrument group.
- **Decision (operator, 2026-11-22):** Create shows the visual below the editor. **Changed (operator, 2026-11-30, #128):** on desktop with the side panel shown, it is below the side panel.
- **Decision (operator, 2026-11-23):** whenever the Create chat adds a piano roll, it is colour-coordinated and labelled with instrument names, in new files and in edits that ask for it. This applies to the Create chat only; imports are unchanged.
- **Decision (operator, 2026-11-23, #93):** new tracks start with a four-on-the-floor kick and offbeat hats, a volume slider and a labelled piano roll, following the standard.
- **Decision (operator, 2026-11-23, #95):** the new-track starter has separate volume sliders for the kick and the hats instead of one drums slider.
- **Decision:** `setcpm(<bpm>/4)` replaces `setcps(...)` in generated code.
- **Decision:** the agent keeps a user's existing style when editing their file.
- **Assumption:** the agent adds sliders sparingly: when asked, or for the one or two parameters most likely to be tweaked.
- **Assumption:** `@title` is omitted, because the file name is the track name.
- **For engineering:** how visuals reach a visible surface while pattern code stays in the opaque-origin player; how slider widgets in the parent editor send values to the player; which Strudel packages the player loads (`@strudel/draw` and similar); the visual area's size and behaviour below the editor; the exact Strudel constructs for groups, muting and arrangement; how conformance is checked (for example, a shared checker used by pattern-gen tests and the agent eval); and the startup and bundle-size budgets for the player.

## Open product questions

None. The operator settled the piano-roll default, the import sliders and the visual's position on 2026-11-22, and changed the position on 2026-11-30 (see Decisions).

## Risks

- **Visuals and sliders are new to the player.** Strudel's inline widgets and highlighting normally come from `@strudel/codemirror`, which Streusel avoids because it bundles the evaluator. Rebuilding sliders across the sandbox boundary is the biggest engineering unknown. Playback highlighting is specified separately in [Playback highlighting](../playback-highlighting/README.md) (#97).
- **Prompt compliance.** The agent may drift from the standard on long tracks. The eval needs conformance checks, not just checks that the code plays.
- **Readability trade-off.** Objects, sliders and colours add lines. A short loop may become longer than the user expects.
- **Player budgets.** Drawing packages may push the player's startup time or bundle size past the measured budgets ([player-sandbox.md § Samples](../../../system-docs/engineering/player-sandbox.md)).
- **Order with #66.** Structured imports must adopt this standard rather than ship their own layout first.

## Related constraints

- [Architecture](../../../system-docs/engineering/architecture.md) · [Stack](../../../system-docs/engineering/stack.md) · [Player sandbox](../../../system-docs/engineering/player-sandbox.md) · [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
- [Structured imports](../structured-imports/README.md) · [Pattern generation](../pattern-gen/README.md) · [Create agent](../create-agent/README.md) · [Create workspace](../create-workspace/README.md)
