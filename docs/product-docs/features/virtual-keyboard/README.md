# Keys: a virtual keyboard for playing and recording patterns in Create

> **Status:** Implemented ([#100](https://github.com/wygarner/streusel/issues/100)): music logic (#103), player audio (#104), the drawer with playing (#105), and recording, takes and Insert (#106). Enhancement [#113](https://github.com/wygarner/streusel/issues/113) adds `jvbass` as a curated pitched sound. Open product points are listed in each PR: chord mode for pentatonic and blues, the phone sheet, and that Keys' tempo follows the file rather than being remembered.
> **Brief:** [tasks/virtual-keyboard/product-brief.md](../../../../tasks/virtual-keyboard/product-brief.md)
> **Builds on:** [Create workspace](../create-workspace/README.md) (#46), [Sounds page and catalog](../strudel-sound-parity/README.md) (#41), [Code standard](../code-standard/README.md) (#68), [Playback highlighting](../playback-highlighting/README.md) (#97)

## User problem and outcome

In Create, every note has to be typed as Strudel code, or come from the AI or an audio import. Someone with a musical idea has to know note names, octave numbers and mini-notation, and work out the rhythm in text, before they hear anything. People who think with their hands lose the idea on the way to the code. They also can't easily answer "which notes are in D minor?" or "what does the iv chord sound like with this sound?".

**Outcome:** Create gets a **Keys** drawer under the editor with an on-screen piano keyboard. The user:

1. picks a pitched sound from the same catalog as the Sounds tab;
2. picks a key and a scale, and sees which keys belong to it;
3. plays single notes, or turns on **chord mode** so that one key plays the scale's chord on that note;
4. **records** a short take live against a metronome, hears it back, and inserts it into the file at the cursor as ordinary Strudel code.

The result is plain code in the editor. The user can edit it, play it, save it as a Pattern, or ask the agent to build on it.

## Target user

The operator writing tracks in Create on their own localhost Streusel, mainly on a desktop or laptop with a mouse, trackpad and computer keyboard. They may play an instrument a little, but they don't need to know Strudel's syntax to use Keys.

## Product behavior

### Opening the drawer

- The editor toolbar gains a **Keys** toggle, with an icon, a label and an accessible name. It opens and closes a drawer **below the editor and above the visual area**. The drawer spans the editor's width, not the side panel's.
- While the drawer is open, the editor still scrolls and stays usable above it. The page itself still never scrolls.
- The drawer has a sensible default height, enough for the controls and one row of keys. *(Assumption: about 180–220 px. Engineering tunes this.)* The user can resize it within a minimum and maximum, by dragging and from the keyboard, like the side panel's handle.
- *(Assumption)* Whether the drawer is open, and its height, are remembered in this browser as UI preferences. The drawer is closed on first use.
- Closing the drawer, leaving Create or hiding it at phone width stops any sound and any recording in progress. An unsaved take is discarded. If a take exists, closing asks first.
- **Phone width:** the drawer opens as a bottom sheet over the editor and can be dismissed. It shows fewer keys (at least one octave) with octave shift buttons. Nothing scrolls sideways.

### Layout of the drawer

From left to right, or wrapped at narrow widths:

- **Sound**: the selected sound's name, plus a control that opens a **dialog** (a modal, so the drawer never clips it; #107) with a searchable list of **pitched** sounds from the catalog. Escape or Cancel closes it, and focus returns to the control. That means synths, piano, General MIDI, VCSL instruments, wavetables, and the curated Dirt instrument `jvbass` (#113). `jvbass` appears under the Dirt samples group, so its source is clear. Drum-machine banks and other Dirt or one-shot sample sets aren't listed. *(Default: `piano`.)*
  - The list uses the same grouped disclosure layout as the Create **Sounds** panel: groups stay in catalog order, each header shows its label and eligible-sound count, and its entries can be expanded or collapsed with an accessible control. Only the first eligible group starts expanded.
  - Search continues across every eligible group. While searching, groups without matches disappear and groups with matches expand so results are immediately visible; the user may still collapse a matching group. Clearing search restores the non-search expansion state. The modal remains selection-only: it does not gain the Sounds panel's Preview, Copy or Insert actions.
- **Key and scale**: a root note (C to B, with sharps or flats) and a scale. *(Default: C major.)*
- **Chord mode** toggle, with a **Triads / 7ths** choice. *(Default: off, triads.)*
- **Octave** down and up, showing the current range (for example "C3–B4").
- **Recording controls**: tempo, bars, grid, metronome on/off, and Record (see [Recording](#recording)).
- **The keyboard**: at least **two octaves** on a typical laptop-width editor, and more when the drawer is wider.

### Scales

- The scale list covers at least: major, natural minor, harmonic minor, melodic minor, dorian, phrygian, lydian, mixolydian, locrian, major pentatonic, minor pentatonic, blues, and chromatic. The names match what Strudel's `scale()` accepts, so the user can use the same names in code.
- **Seeing the scale:**
  - Keys in the scale are visibly marked, and the **root** keys are marked differently. Keys outside the scale are dimmed but still playable when chord mode is off.
  - The marking never relies on colour alone, so it works for colour-blind users and in both themes.
  - The scale's notes are also written out as text, for example "D minor: D E F G A Bb C", with an accessible description.
- Each key shows its note name. *(Assumption: the name appears on in-scale keys and on C keys at minimum. Engineering may show it on all keys when there is room.)*
- Chromatic marks every key as in the scale.

### Playing

- **Pointer:** pressing a key sounds it for as long as it is held, with the selected sound. Releasing the key ends the note. Dragging across keys plays each key in turn (glissando). Touch works the same way, and several fingers can hold several keys.
- **Computer keyboard:** when the keyboard area has focus, a fixed key map plays one octave and a bit more. *(Assumption: the common DAW layout. `A S D F G H J K L` play white keys, `W E T Y U O P` play black keys, and `Z` / `X` shift the octave.)* Several keys can be held at once to play a chord by hand.
  - The key map is shown in a small, dismissable hint.
  - The computer keys act **only** while the keyboard area has focus. Typing in the editor, chat or any input never plays a note, and Keys never captures keys elsewhere.
  - A visible focus state shows when the keyboard is "live".
- Pressed keys light up on screen while they sound, including when they're played from the computer keyboard.
- **Chord mode:**
  - Pressing an **in-scale** key plays the diatonic chord built on that degree of the chosen scale: a triad, or a seventh chord with **7ths** selected. For example, in C major the D key plays D minor (D F A).
  - Every key of the chord lights up. Each in-scale key is labelled with its chord symbol (for example "Dm"), and the Roman numeral is shown too *(assumption: as secondary text, e.g. "ii")*.
  - Keys **outside** the scale are disabled in chord mode and say why. Chromatic scale disables chord mode, with a note that chord mode needs a scale.
  - The chord is voiced from the pressed key upward, in the current octave. Inversions and voicing options are non-goals.
- **Latency:** a note must start quickly enough to feel immediate when played. Engineering sets a budget, measures it and records it. Recorded **timing** is taken from when the key was pressed, not when sound came out, so audio latency never shifts a recording.
- **Sound loading:** the first note with a new sound may take a moment while it downloads, as with previews. The Sound control shows that it is loading. If the sound can't load, Keys says so in plain text and keeps working with the previously selected sound.
- **Curated sample instruments:** `jvbass` behaves like every other Keys sound: it supports held notes, hand-played and chord-mode chords, recording, take playback and insertion. Its inclusion does not make the rest of the Dirt samples group available. Adding another sample-set exception is a separate product decision.
- **Audio blocked:** if the browser needs a click to start audio, the same "Click to start audio" rule as Create applies.

### Playing alongside the track

- *(Assumption)* The user can play keys freely **while** the current file is playing from Create, to try ideas over the track. Keys sound on top of it; they don't stop it.
- Starting a **recording** stops the file's playback. In v1, recording is against the metronome only. Recording in time with the playing track is an open question ([Open product questions](#open-product-questions)).
- Previews in the Sounds tab follow their existing "one sound at a time" rule against both Create playback and Keys.

### Recording

Recording is **live**: the user plays in real time against a metronome for a fixed number of bars, and the notes are snapped to a grid.

**Settings, chosen before recording:**

| Setting | Choices | Default |
|---|---|---|
| Tempo (BPM) | 40–240 | The file's tempo when it states one in the code standard's form (`setcpm(<bpm>/4)`), otherwise 120 |
| Bars | 1, 2, 4, 8 | 2 |
| Grid | 1/4, 1/8, 1/16, 1/8 triplet, 1/16 triplet | 1/16 |
| Metronome | on / off | on |

*(Assumption: 4/4 only. Other time signatures are a non-goal.)* Tempo is read from the file's text only. Nothing in the file is evaluated to find it.

**Taking a recording:**

1. **Record** starts a **one-bar count-in** with the metronome's clicks. Beat 1 is accented, and the count is also shown visually ("4, 3, 2, 1"), so the count-in works with the metronome off.
2. Recording then runs for the chosen number of bars. A progress indicator shows the current bar and beat. The metronome clicks if it's on.
3. Everything the user plays is captured: single notes, chords from chord mode, and chords held by hand. Notes played during the count-in that land within half a grid step of the downbeat count as the first beat. Anything earlier is ignored.
4. Recording stops by itself at the end of the last bar. **Stop** ends it early and keeps what was played so far, padded with rests to the full number of bars. **Cancel** (or Escape) throws it away.
5. While recording, the sound, scale, chord mode, octave and settings can't be changed. Octave shift keys still work.

**Snapping to the grid:**

- Each note's **start** snaps to the nearest grid step.
- Notes that start on the same step become a **chord** (a stack) in the output.
- Each note's **length** snaps to whole grid steps (at least one) and ends no later than the next onset. A held note becomes a longer note in the code, not a series of repeats.
- Gaps become rests.
- *(Assumption)* In v1 the recording is written as **one part**: a single line of notes and chords. A note held under a new onset (one hand holding a chord while the other plays a melody) is shortened to that onset. True overlapping voices are a non-goal for v1.

**The take:**

After recording, the drawer shows the **take**:

- a short summary, for example "2 bars · 120 BPM · 1/16 grid · 14 notes";
- the code it will insert, **as text** (read-only);
- **Play take**, which plays the take once in the selected sound at the recorded tempo, through the sandboxed player, then stops. *(Assumption: plays once rather than looping.)* It stops Create playback while it plays;
- **Insert**, **Re-record** and **Discard**.

Only one take exists at a time. A new recording replaces it, and the replace is confirmed if the take hasn't been inserted. Takes live only in the open app's memory. They're lost on reload and never saved anywhere unless inserted.

A recording with no notes in it shows "Nothing was recorded" and offers Re-record. It has no Insert.

### Inserting a take

**Insert** follows Create's shared insert rules ([Create workspace § Inserting and opening](../create-workspace/README.md#inserting-and-opening)):

- it goes in **at the cursor**, or in place of the selection; a mid-line cursor starts the insert on a new line;
- one Insert is **one undo step**;
- it marks the file as having unsaved changes;
- it **never plays**;
- afterwards the editor has focus, with the cursor at the end of the inserted code.

**What is inserted:** valid, standalone Strudel code in the [code standard](../code-standard/README.md)'s form (quotes, names, comma-ended lines where they apply), for example:

```js
// Keys: 2 bars, 120 BPM, 1/8 grid, piano, D minor
note("<[d3 ~ f3 a3@2 ~ c4 a3] [[d3,f3,a3]@4 [c3,e3,g3]@4]>").s("piano")
```

*(Illustrative: bar 1 is a melody with a rest and a held note, and bar 2 is two chord-mode chords, i and VII, each held for half a bar.)*

- **One bar is one cycle**, consistent with `setcpm(<bpm>/4)`. A multi-bar take is written so that it plays each bar in turn and then repeats.
- Notes are written as **note names with octaves** (`d3`, `bb4`). A chord is written as a stack of its notes (`[d3,f3,a3]`), so the take plays **exactly** what was heard, whichever way it was played.
- *(Assumption)* The comment line records the bars, tempo, grid, sound and scale. It never contains anything that identifies the user or any source audio.
- Insert **doesn't** add or change a `setcpm(...)` line. If the take's tempo differs from the file's stated tempo (or the file states none), the take's summary says so before Insert, for example "Your file is at 96 BPM; this take was recorded at 120 BPM and will play at the file's tempo". It doesn't block Insert.
- Exact notation (`@` lengths, `~` rests, `<...>` per bar, grouping) is engineering's choice, as long as it evaluates in Streusel's player and reproduces the snapped take. Playback highlighting (#97) then lights up the inserted notes while they play.

### Accessibility

- Every control has an accessible name. The keyboard is reachable with Tab, and its keys can be played from the keyboard alone through the key map (above).
- Each on-screen key exposes its note name (and chord symbol in chord mode) to assistive technology.
- The count-in, recording progress and take summary are announced politely, without a flood of per-note announcements.
- Scale and root marking never relies on colour alone.
- Everything works in light and dark themes.

## Non-goals

- **MIDI hardware** input (Web MIDI), MIDI file import/export, or audio input.
- **Step entry**, editing a take note by note, a piano-roll editor, or turning existing code back into keys.
- **Recording over the playing track** (in time with it), looping/overdub, multiple takes or layers, or several parts per recording.
- Velocity, aftertouch, sustain pedal, pitch bend, or effects on the keyboard sound (filter, reverb, ADSR controls).
- Drum pads, drum-machine banks, or unapproved one-shot and sample-set sounds on the keys. `jvbass` is the sole curated Dirt exception (#113).
- Time signatures other than 4/4, swing, or tempo changes within a take.
- Chord inversions, voicing choices, non-diatonic chord picking, or writing takes as `chord("…").voicing()` / scale degrees (`n(...).scale(...)`). See open questions.
- Microtonal or custom scales, or tuning other than 12-TET.
- Saving takes on their own: a take becomes saved material only by inserting it and saving the track or a Pattern.
- Letting the Create agent see, hear or trigger the keyboard or takes. The agent sees an inserted take only as part of the file, as with any edit.
- Changes to the Sounds catalog, audio conversion, saved tracks or AI.

## Acceptance criteria

**Drawer**

1. A **Keys** toggle in Create's editor toolbar opens and closes a drawer below the editor that spans the editor's width. The page doesn't scroll, the editor stays usable, and the drawer can be resized by dragging and from the keyboard within a minimum and maximum. Its open state and height survive a reload.
2. At phone width the drawer is a dismissable bottom sheet with at least one octave and octave shift. Nothing scrolls sideways.
3. Closing the drawer, or leaving Create, stops all Keys sound and any recording. An un-inserted take prompts before it is discarded.

**Sound, scale and playing**

4. The sound list shows only pitched catalog sounds and is searchable (case-insensitive, partial). Sounds use collapsible, accessible group sections in catalog order, with the group label and eligible-sound count; only the first group starts expanded. Search hides empty groups and expands matching groups, and clearing it restores the prior non-search expansion state. Searching for `jvbass` finds it under Dirt samples; choosing it supports held notes, chords, recording, take playback and insertion like any other Keys sound. No other Dirt entry is shown or accepted. A sound that fails to load is reported in text, and the previous sound keeps working.
5. Choosing a root and scale marks in-scale keys and the root distinctly, without relying on colour alone. It also writes the scale's notes as text. Every listed scale name is accepted by Strudel's `scale()` (checked by a test).
6. Pressing and holding a key with the pointer, touch or the mapped computer key sounds that note until release, and lights the key. Several held keys sound together. Computer keys play notes only while the keyboard area has focus: typing in the editor, chat or any input never plays a note (checked by a test).
7. In chord mode, each in-scale key plays its diatonic triad, or seventh chord with 7ths selected, and is labelled with the chord symbol. Out-of-scale keys are disabled and explain why. Chromatic disables chord mode. Unit tests cover the chord for every degree of at least major, natural minor, harmonic minor and dorian.
8. Note-start latency from key press is measured in a real browser and stays within a budget that engineering records.
9. Keys can sound while the file is playing, without stopping it. A Sounds-tab preview still follows its one-sound-at-a-time rule.

**Recording**

10. Record runs a one-bar count-in (audible when the metronome is on, and always visual), then records for the chosen bars at the chosen tempo, then stops by itself. Stop keeps what was played, and Cancel/Escape discards it. The tempo defaults to the file's `setcpm(<bpm>/4)` value when present, otherwise 120.
11. Given a scripted sequence of key presses and releases with known timings, the take snaps starts and lengths to the chosen grid as described: same-step onsets become a chord, held notes become longer notes, gaps become rests, and overlapping notes are cut at the next onset. Unit tests cover each grid choice, including triplets.
12. Recorded timing comes from key-press times, so adding artificial audio latency in a test doesn't change the take.
13. Play take plays the take once, in the chosen sound at the recorded tempo, through the sandboxed player, and stops Create playback first. An empty take shows "Nothing was recorded" with no Insert.

**Insert**

14. Insert puts the take's code at the cursor, or in place of the selection, as one undo step. It marks the file unsaved, never plays, and leaves focus in the editor after the inserted code.
15. The inserted code evaluates without errors in the player, and its events (notes, chord stacks, lengths and rests per bar) match the snapped take exactly. A headless test checks this for single notes, chords and multi-bar takes.
16. The inserted code is in the code standard's form, with a comment that has no identifying content. It never adds or changes `setcpm`. A tempo mismatch with the file is shown in the take summary before Insert.

**Boundaries**

17. The parent app still contains no pattern evaluator, and the player-sandbox isolation e2e passes. Keys and take playback reach audio only through the opaque-origin player, and only the selected catalog sound name and numbers (or app-generated take code) cross the boundary.
18. Keys makes no request to the Streusel API and sends nothing to the AI. Takes, notes played and settings are never logged and never stored, except for the drawer UI preferences listed in [Privacy and security](#privacy-and-security).
19. Everything in the drawer works with the keyboard alone, every control has an accessible name, and it works in light and dark themes.
20. Create's Play-enabled startup time stays within its existing budget. The Keys sound path loads only when the drawer is first opened.

## Privacy and security

- **Sandbox stays non-negotiable.** Every sound Keys makes, from live notes and chords to the metronome *(engineering's choice where the metronome sounds)* and take playback, comes from the opaque-origin player ([architecture.md § Running untrusted code](../../../system-docs/engineering/architecture.md); [player-sandbox.md](../../../system-docs/engineering/player-sandbox.md)). The parent app never evaluates pattern code. Live notes need a low-latency way to sound a note in the player. Whether that is a new protocol message, a dedicated Keys player frame, or something else is **engineering's decision**. It must keep the existing rules: Zod-validated, typed messages; a sound name validated against the trusted catalog; only numbers for notes and timing; nothing else from app state.
- **No new external hosts.** Sounds come from the same pinned sample hosts the player already allows. The player's CSP is unchanged.
- **Catalog validation remains mandatory.** `jvbass` must still be present in the trusted catalog before Keys can use it. The parent sends only its catalog group and name plus the existing bounded numbers; the opaque-origin player independently accepts or rejects it. How the curated exception is represented in shared schemas and player checks is **engineering's decision**.
- **No server involvement.** Keys calls no Streusel API. Takes are kept only in the open app's memory and are never written to the server, browser storage or logs. Uploaded audio is unaffected and stays temporary.
- **No AI involvement.** Nothing about Keys reaches the local AI endpoint or Anthropic. The provider key stays on the local server ([Server-managed Create AI](../server-managed-create-ai/README.md)). An inserted take is part of the file, so it reaches the agent only when the user sends a chat turn, like any other edit.
- **New browser storage.** Only non-sensitive UI preferences: whether the drawer is open, its height, and *(assumption)* the last sound, root, scale, chord mode, octave, tempo, bars, grid and metronome settings. Engineering adds them to the browser-storage table in [configuration-and-secrets.md](../../../system-docs/security/configuration-and-secrets.md). No takes or played notes are stored.
- **Keyboard capture.** Computer-key playing is limited to the focused keyboard area, so Keys never captures typing meant for the editor, chat or other inputs.

## Decisions and assumptions

- **Decision (operator, 2026-11-23):** Keys lives in a **bottom drawer in Create**, under the editor at the editor's width, toggled from the toolbar. It is not a side-panel tab and not a separate page.
- **Decision (operator, 2026-11-23):** patterns are made by **live recording** against a metronome and snapped to a grid, rather than by step entry.
- **Decision (operator, 2026-11-23):** chords come from **chord mode based on the chosen scale**: one key plays that degree's diatonic chord. Holding several keys by hand also works.
- **Decision (product):** inserted takes are written as exact note names with chord stacks, so they play exactly what was heard, and one bar is one cycle under `setcpm(<bpm>/4)`.
- **Decision (operator, 2026-11-24, #113):** `jvbass` is a pitched Keys sound even though it comes from Dirt samples. It is a narrow curated exception: `piano` remains the default, and no other Dirt entry becomes available without a separate product decision.
- **Decision (operator, 2026-11-24, #113):** the Keys sound dialog uses the Sounds panel's collapsible group presentation and search behavior, but remains a picker without Preview, Copy or Insert actions.
- **Assumptions** are marked inline. The main ones are: drawer closed by default and remembered; 2 bars, 1/16 grid, 120 BPM (or the file's tempo), metronome on and C major by default; 4/4 only; one-bar count-in; one part per take; overlapping notes cut at the next onset; keys can sound over the playing track, but recording stops it; Play take plays once; settings remembered as UI preferences; DAW-style computer key map.
- **For engineering, not product:**
  - how live notes reach the player with low latency, whether by protocol, a dedicated frame or a pre-warmed sound;
  - where the metronome sounds;
  - the timing source for capture;
  - the latency budget and how it's measured;
  - how pitched sounds are identified in the catalog;
  - the exact mini-notation for takes;
  - drawer component, sizes and the key map's final layout;
  - the order of work and how to split it into PRs.

## Open product questions

1. Should a later version **record in time with the playing track** (and loop/overdub), instead of against the metronome only?
2. Should chord-mode takes be written as chord names (`chord("<Dm G>").voicing()`, the code standard's preferred harmony form) or scale degrees (`n(...).scale("D:minor")`), at the cost of not reproducing the exact voicing?
3. Should **MIDI keyboards** (Web MIDI) be supported later? That adds a browser permission prompt.
4. Should the Create agent be able to read the current key/scale from Keys, for example "write a bassline for what I just recorded"?
5. Should Insert offer to wrap the take as a named value (`const melody = …`) in the file's instrument groups, per the code standard, instead of a standalone line?

## Risks

- **Latency through the sandbox.** Live playing needs sound in milliseconds. Today the player only receives whole evaluations and previews. If the sandboxed path can't sound a note fast enough, the feature feels broken. Engineering should spike this first.
- **Timing accuracy.** Main-thread jank (CodeMirror, chat streaming) can delay key events and skew the snapped take. The capture timing source needs care and tests.
- **Chord and scale correctness.** Wrong diatonic chords, or scale names that Strudel spells differently, would teach users wrong music. They need test coverage against Strudel's own `scale()`.
- **Keyboard capture conflicts.** Mis-scoped key handling could play notes while the user types code, or block editor shortcuts.
- **Screen space.** Editor, drawer, visual area and side panel compete for height on laptops. The drawer's minimum and maximum, and the ability to close it, must keep the editor usable.
