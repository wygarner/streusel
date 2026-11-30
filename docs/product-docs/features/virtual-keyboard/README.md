# Keys: a virtual keyboard for playing and recording patterns in Create

> **Status:** Implemented ([#100](https://github.com/wygarner/streusel/issues/100)): music logic (#103), player audio (#104), the drawer with playing (#105), and recording, takes and Insert (#106). Enhancement [#113](https://github.com/wygarner/streusel/issues/113) adds `jvbass` as a curated pitched sound. Enhancement [#119](https://github.com/wygarner/streusel/issues/119), implemented in #122 (clip model, protocol and player), #123 (capture and the clip editor) and the note timeline and track bar alignment PR, replaces count-in recording with always-on 30-second capture and a trimmable clip. Enhancement [#125](https://github.com/wygarner/streusel/issues/125) (specified, not yet implemented) adds a **One key at a time** option. Open product points are listed in each PR: chord mode for pentatonic and blues, the phone sheet, and that Keys' tempo follows the file rather than being remembered.
> **Brief:** [tasks/virtual-keyboard/product-brief.md](../../../../tasks/virtual-keyboard/product-brief.md)
> **Builds on:** [Create workspace](../create-workspace/README.md) (#46), [Sounds page and catalog](../strudel-sound-parity/README.md) (#41), [Code standard](../code-standard/README.md) (#68), [Playback highlighting](../playback-highlighting/README.md) (#97)

## User problem and outcome

In Create, every note has to be typed as Strudel code, or come from the AI or an audio import. Someone with a musical idea has to know note names, octave numbers and mini-notation, and work out the rhythm in text, before they hear anything. People who think with their hands lose the idea on the way to the code. They also can't easily answer "which notes are in D minor?" or "what does the iv chord sound like with this sound?".

**Outcome:** Create gets a **Keys** drawer under the editor with an on-screen piano keyboard. The user:

1. picks a pitched sound from the same catalog as the Sounds tab;
2. picks a key and a scale, and sees which keys belong to it;
3. plays single notes, or turns on **chord mode** so that one key plays the scale's chord on that note;
4. plays freely while Keys **captures the last 30 seconds**; pressing **Record** turns that into a clip, which the user trims on its code, hears back, and inserts into the file at the cursor as ordinary Strudel code, or saves as a pattern (#119).

The result is plain code in the editor. The user can edit it, play it, save it as a Pattern, or ask the agent to build on it.

## Target user

The operator writing tracks in Create on their own localhost Streusel, mainly on a desktop or laptop with a mouse, trackpad and computer keyboard. They may play an instrument a little, but they don't need to know Strudel's syntax to use Keys.

## Product behavior

### Opening the drawer

- The editor toolbar gains a **Keys** toggle, with an icon, a label and an accessible name. It opens and closes a drawer **below the editor**. A playing track's visual is never between the two: it is below the side panel, or below the drawer when the panel is hidden or at phone width ([Create workspace § Visual area](../create-workspace/README.md#visual-area), #128; always below the drawer until that is implemented). The drawer spans the editor's width, not the side panel's.
- While the drawer is open, the editor still scrolls and stays usable above it. The page itself still never scrolls.
- The drawer has a sensible default height, enough for the controls and one row of keys. *(Assumption: about 180–220 px. Engineering tunes this.)* The user can resize it within a minimum and maximum, by dragging and from the keyboard, like the side panel's handle.
- *(Assumption)* Whether the drawer is open, and its height, are remembered in this browser as UI preferences. The drawer is closed on first use.
- Closing the drawer, leaving Create or hiding it at phone width stops any sound and clears the capture buffer. If a clip is open and hasn't been inserted or saved, closing asks first.
- **Phone width:** the drawer opens as a bottom sheet over the editor and can be dismissed. It shows fewer keys (at least one octave) with octave shift buttons. Nothing scrolls sideways.

### Layout of the drawer

From left to right, or wrapped at narrow widths:

- **Sound**: the selected sound's name, plus a control that opens a **dialog** (a modal, so the drawer never clips it; #107) with a searchable list of **pitched** sounds from the catalog. Escape or Cancel closes it, and focus returns to the control. That means synths, piano, General MIDI, VCSL instruments, wavetables, and the curated Dirt instrument `jvbass` (#113). `jvbass` appears under the Dirt samples group, so its source is clear. Drum-machine banks and other Dirt or one-shot sample sets aren't listed. *(Default: `piano`.)*
  - The list uses the same grouped disclosure layout as the Create **Sounds** panel: groups stay in catalog order, each header shows its label and eligible-sound count, and its entries can be expanded or collapsed with an accessible control. Only the first eligible group starts expanded.
  - Search continues across every eligible group. While searching, groups without matches disappear and groups with matches expand so results are immediately visible; the user may still collapse a matching group. Clearing search restores the non-search expansion state. The modal remains selection-only: it does not gain the Sounds panel's Preview, Copy or Insert actions.
- **Key and scale**: a root note (C to B, with sharps or flats) and a scale. *(Default: C major.)*
- **Chord mode** toggle, with a **Triads / 7ths** choice. *(Default: off, triads.)*
- **One key at a time** toggle (#125). *(Default: off.)* See [Playing](#playing).
- **Octave** down and up, showing the current range (for example "C3–B4").
- **Recording controls**: the capture indicator, tempo, grid, metronome on/off, and Record (see [Recording](#recording)). When a clip is open, the clip editor takes this area (engineering and design choose the exact layout).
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
- Pressed keys light up on screen while they sound (with **One key at a time** on, only the sounding key), including when they're played from the computer keyboard.
- **Chord mode:**
  - Pressing an **in-scale** key plays the diatonic chord built on that degree of the chosen scale: a triad, or a seventh chord with **7ths** selected. For example, in C major the D key plays D minor (D F A).
  - Every key of the chord lights up. Each in-scale key is labelled with its chord symbol (for example "Dm"), and the Roman numeral is shown too *(assumption: as secondary text, e.g. "ii")*.
  - Keys **outside** the scale are disabled in chord mode and say why. Chromatic scale disables chord mode, with a note that chord mode needs a scale.
  - The chord is voiced from the pressed key upward, in the current octave. Inversions and voicing options are non-goals.
- **Latency:** a note must start quickly enough to feel immediate when played. Engineering sets a budget, measures it and records it. Recorded **timing** is taken from when the key was pressed, not when sound came out, so audio latency never shifts a recording.
- **Sound loading:** the first note with a new sound may take a moment while it downloads, as with previews. The Sound control shows that it is loading. If the sound can't load, Keys says so in plain text and keeps working with the previously selected sound.
- **One key at a time (#125):** an on/off option for playing single lines, such as basslines and leads, where a held key shouldn't keep ringing under the next one.
  - When it is **on**, pressing a key while Keys is still sounding stops that earlier sound immediately and plays the new key. Only the newest key is lit. The earlier sound can be a held single note, a chord held by hand, or a chord-mode chord. The new key's chord in chord mode plays as usual.
  - The rule covers **every input together**: pointer, touch and the computer keys. A second finger, or a computer key pressed while the mouse holds a key, cuts off the first.
  - Releasing the newer key **doesn't bring back** the earlier key, even if it is still physically held. *(Assumption: no "last-note priority".)* Releasing a key that was already cut off does nothing. Pressing it again plays it again.
  - Dragging across keys (glissando) works as before.
  - Turning the option on while keys are held doesn't cut them off. It applies from the next key press. *(Assumption.)* Turning it off lets keys sound together again from the next press.
  - Capture records a cut-off note as **released at the moment it was cut off**, so a clip plays back exactly what was heard and has no overlapping notes from this source.
  - It doesn't change clip playback, the metronome, Sounds-tab previews or the playing file. Clips captured earlier keep their notes.
  - When it is **off**, Keys behaves as before: several held keys sound together.
- **Curated sample instruments:** `jvbass` behaves like every other Keys sound: it supports held notes, hand-played and chord-mode chords, capture, clip playback and insertion. Its inclusion does not make the rest of the Dirt samples group available. Adding another sample-set exception is a separate product decision.
- **Audio blocked:** if the browser needs a click to start audio, the same "Click to start audio" rule as Create applies.

### Playing alongside the track

- *(Assumption)* The user can play keys freely **while** the current file is playing from Create, to try ideas over the track. Keys sound on top of it; they don't stop it.
- Capture runs whether or not the file is playing, so ideas played over the track are captured too (#119). When a clip's notes were played while the file was playing, the clip's default start boundary snaps to the **track's bar line** (see [Pressing Record](#pressing-record)). Looping or overdubbing in time with the track stays a non-goal. Playing a clip in the clip editor stops the file's playback.
- Previews in the Sounds tab follow their existing "one sound at a time" rule against both Create playback and Keys.

### Recording

> **Enhancement [#119](https://github.com/wygarner/streusel/issues/119):** Record no longer starts a count-in and a fixed number of bars. Keys **always captures the last 30 seconds** of playing, and **Record** turns that capture into a **clip**. The user trims the clip by playing, pausing, scrubbing and sliding its boundaries on the clip's code, then inserts it or saves it as a pattern. Brief: [tasks/keys-capture-record/product-brief.md](../../../../tasks/keys-capture-record/product-brief.md).

#### Always-on capture

- While the Keys drawer is open, Keys keeps a **rolling buffer of the last 30 seconds** of what the user plays: single notes, chord-mode chords, and chords held by hand, with each note's pitch, press time and release time. Anything older than 30 seconds drops out.
- The buffer holds **note events only**, never audio. Keys never uses the microphone.
- Capture continues whether or not the file is playing, while the metronome is on or off, and while a clip is open (see below). Playing over the track doesn't stop it.
- The buffer lives **only in the open app's memory**. It is never sent to the server, written to browser storage or logged. It is cleared when the drawer closes, when the user leaves Create, at phone-width dismissal, and on reload.
- A small, always-visible **capture indicator** in the drawer (for example "● Last 30 s") shows that capture is on and how much of the buffer is filled. It is announced once when the drawer opens, not on every note. 
- **Pause capture and Clear** (operator, 2026-11-24):
  - **Pause capture** is a toggle beside the indicator. While capture is paused, nothing new is added to the buffer, the indicator reads "Capture paused" without relying on colour alone, and the change is announced. Notes already in the buffer stay there, but they still age out after 30 seconds, so a buffer paused for 30 seconds or more ends up empty. Resuming starts capturing again.
  - **Clear** empties the buffer immediately, with no confirmation, and is announced. It doesn't affect an open clip.
  - *(Assumption)* Pause isn't remembered: capture is on every time the drawer opens. Closing the drawer still stops and clears the buffer.
- **Settings** stay in the drawer, but they no longer have to be chosen before playing:

| Setting | Choices | Default |
|---|---|---|
| Tempo (BPM) | 40–240 | The file's tempo when it states one in the code standard's form (`setcpm(<bpm>/4)`), otherwise 120 |
| Grid | 1/4, 1/8, 1/16, 1/8 triplet, 1/16 triplet | 1/16 |
| Metronome | on / off | off *(assumption: off now that there is no count-in. When on, it clicks continuously at the tempo so the user can play in time)* |

The **Bars** setting and the count-in are removed. *(Assumption: 4/4 only.)* Tempo is read from the file's text only. Nothing in the file is evaluated to find it.

#### Pressing Record

- **Record** takes a snapshot of the buffer as it is at that moment and opens the **clip editor** in the drawer. Keys never stops the file's playback when Record is pressed.
- The new clip's **initial boundaries** depend on the track:
  - **If the file was playing when the clip's first note was played** (operator, 2026-11-24), the start boundary snaps to the **track's bar line** at or before that note. Bar 1 of the clip then lines up with a bar of the track, and notes keep their position within the bar, so a pickup lands where it was played. The tempo defaults to the file's playing tempo. *(Assumption: the start of a track cycle is its bar line, consistent with one bar being one cycle under `setcpm(<bpm>/4)`.)* The end boundary is still the last note's release.
  - **Otherwise**, the boundaries are the first note's start and the last note's release. Leading and trailing silence is left out.
  - Either way, the user can then move both handles freely. Moving the start boundary off the bar line makes it the new downbeat.
  - *(Assumption)* Changing the tempo in the clip editor drops the alignment with the track, and the clip then snaps from its start boundary.
- If nothing was played in the last 30 seconds, Record shows "Nothing played in the last 30 seconds" and doesn't open an editor.
- Record is a single press. Keys and the computer key map keep playing (and keep feeding the buffer) while the clip editor is open, but **the open clip doesn't change**. To capture newer playing, the user presses Record again, which replaces the open clip and asks first if it hasn't been inserted or saved.
- The sound, scale, chord mode and octave can be changed at any time. A clip keeps the sound it was captured with. *(Assumption)* Changing the sound picker while a clip is open doesn't change the clip.

#### The clip editor

The clip editor shows:

- a **summary**, for example "4 bars · 120 BPM · 1/16 grid · piano · 14 notes";
- a **note timeline** (operator, 2026-11-24): the whole 30-second snapshot drawn as note blocks, with pitch going up and time going right, bar and beat lines at the editor's tempo, and the region outside the boundaries dimmed. It has its own **start and end handles** and a **playhead**. It is for viewing, trimming and seeking only: notes can't be moved, resized, added or deleted there. Each block shows its note name to assistive technology on focus or hover. Pitch is not shown by colour alone;
- the clip's **code** (the "recording syntax"), read-only and written in the same form as an inserted clip (see [Inserting a take](#inserting-a-take)), with a **start handle** and an **end handle** placed on it. The code's handles and the timeline's handles are **the same two boundaries**: moving one moves the other;
- **transport** controls: **Play / Pause**, **Stop** (return to the start boundary), **Loop** (on by default), and a **scrub** position;
- the **Tempo** and **Grid** settings, so they can be adjusted for this clip;
- **Insert**, **Save as pattern** and **Discard**.

**Trimming on the code:**

- The start and end handles sit **on the code text**, between note and rest tokens. Dragging a handle, or moving it with the arrow keys when it has focus, moves the boundary **one grid step at a time**. The tokens outside the boundaries are visibly excluded (dimmed), and the summary updates as the handles move.
- Handles can't cross each other. The clip is always at least one grid step long.
- Handles move only within the 30-second snapshot. Material outside it can't be recovered.
- **The start boundary is the downbeat.** Snapping is measured from it: the note at the start boundary falls on beat 1 of bar 1. Notes that start within half a grid step **before** the start boundary count as starting on it. *(Assumption)*
- A note that starts inside the clip but is held past the end boundary is cut at the end boundary. A note that starts before the start boundary (outside the half-step tolerance) is left out, even if it's still held.
- The clip's length is rounded **up to whole bars** in the inserted code, padded with rests, so one bar stays one cycle. The summary shows the rounded bar count. *(Assumption)*
- Changing tempo or grid re-snaps the clip from its raw timings and rewrites the code live. Re-snapping can move token positions, so the handles keep their **time** positions and are placed on the nearest grid step in the new code.

**Play, pause and scrub:**

- **Play** plays the trimmed clip from the scrub position through the sandboxed player, in the clip's sound at the editor's tempo. With **Loop** on (operator, 2026-11-24, the default), playback wraps from the end boundary back to the start boundary until Pause or Stop. The loop length is the clip's rounded length in whole bars, so it loops exactly as the inserted code will repeat. With Loop off, playback stops at the end boundary and returns to the start boundary. Play stops Create's playback, as Play take did before.
- **Pause** holds the position. **Play** resumes from it.
- The **scrub** position is shown on the code as the currently playing token is highlighted, matching Create's [playback highlighting](../playback-highlighting/README.md) (#97). The user moves it by clicking a token in the code, or with a scrub control (a slider spanning start to end boundary) from the pointer or keyboard. Scrubbing while paused doesn't play sound. *(Assumption: no audible "scrub" while dragging.)*
- Moving a boundary while looping takes effect from the next pass at the latest, without stopping playback. *(Engineering may apply it sooner.)*
- On the timeline, the playhead shows the position, and clicking anywhere inside the boundaries moves it there. Moving the start boundary past the scrub position moves the scrub position with it.

**Snapping to the grid** (unchanged rules, applied to the trimmed clip):

- Each note's **start** snaps to the nearest grid step, measured from the start boundary.
- Notes that start on the same step become a **chord** (a stack) in the output.
- Each note's **length** snaps to whole grid steps (at least one) and ends no later than the next onset. A held note becomes a longer note in the code, not a series of repeats.
- Gaps become rests.
- The clip is written as **one part**: a single line of notes and chords. A note held under a new onset is shortened to that onset.

**One clip at a time.** Only one clip is open at a time, and it lives only in memory. **Discard** (or Escape while the editor has focus) closes it without touching the buffer. Closing the drawer with an un-inserted, unsaved clip asks first. A clip is lost on reload.

**Save as pattern** saves the trimmed clip's code through Create's existing **Save as pattern** flow ([Create workspace § Patterns tab](../create-workspace/README.md#patterns-tab)), with the same naming, uniqueness and validation rules. It is the only way a clip is stored on its own, and only when the user explicitly saves it. Saving doesn't close the clip, so the user can still insert it.

### Inserting a take

A clip from the clip editor (#119) is inserted exactly as a take was. "Take" in this section means the trimmed clip, and its tempo is the clip editor's tempo.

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
- The capture indicator, clip summary and boundary changes are announced politely, without a flood of per-note announcements.
- The clip's start and end handles, scrub control and transport are reachable with Tab and operable from the keyboard alone (arrow keys move a handle one grid step). Each handle announces its position as bar, beat and step.
- Scale and root marking never relies on colour alone.
- Everything works in light and dark themes.

## Non-goals

- **MIDI hardware** input (Web MIDI), MIDI file import/export, or audio input.
- **Step entry**, editing a take note by note, an editable piano roll (the clip timeline is view, trim and seek only), or turning existing code back into keys.
- Looping or overdubbing **in time with the playing track**, aligning to the track beyond the clip's default start bar line, multiple clips or layers, or several parts per clip.
- For **One key at a time** (#125): last-note priority (bringing back a still-held earlier key), legato or glide between notes, a choice of which note wins, or applying the rule to clip playback or the file.
- A capture window other than 30 seconds, a user setting for its length, remembering a paused state, or keeping the buffer across reloads (#119).
- Editing a clip note by note, splitting it, or keeping more than one boundary pair (one contiguous region per clip). Audible scrubbing while dragging.
- Velocity, aftertouch, sustain pedal, pitch bend, or effects on the keyboard sound (filter, reverb, ADSR controls).
- Drum pads, drum-machine banks, or unapproved one-shot and sample-set sounds on the keys. `jvbass` is the sole curated Dirt exception (#113).
- Time signatures other than 4/4, swing, or tempo changes within a take.
- Chord inversions, voicing choices, non-diatonic chord picking, or writing takes as `chord("…").voicing()` / scale degrees (`n(...).scale(...)`). See open questions.
- Microtonal or custom scales, or tuning other than 12-TET.
- Storing the capture buffer or clips anywhere other than through an explicit **Save as pattern** or by inserting and saving the track.
- Letting the Create agent see, hear or trigger the keyboard or takes. The agent sees an inserted take only as part of the file, as with any edit.
- Changes to the Sounds catalog, audio conversion, saved tracks or AI.

## Acceptance criteria

**Drawer**

1. A **Keys** toggle in Create's editor toolbar opens and closes a drawer below the editor that spans the editor's width. The page doesn't scroll, the editor stays usable, and the drawer can be resized by dragging and from the keyboard within a minimum and maximum. Its open state and height survive a reload.
2. At phone width the drawer is a dismissable bottom sheet with at least one octave and octave shift. Nothing scrolls sideways.
3. Closing the drawer, or leaving Create, stops all Keys sound and clears the capture buffer. An open clip that hasn't been inserted or saved prompts before it is discarded.

**Sound, scale and playing**

4. The sound list shows only pitched catalog sounds and is searchable (case-insensitive, partial). Sounds use collapsible, accessible group sections in catalog order, with the group label and eligible-sound count; only the first group starts expanded. Search hides empty groups and expands matching groups, and clearing it restores the prior non-search expansion state. Searching for `jvbass` finds it under Dirt samples; choosing it supports held notes, chords, capture, clip playback and insertion like any other Keys sound. No other Dirt entry is shown or accepted. A sound that fails to load is reported in text, and the previous sound keeps working.
5. Choosing a root and scale marks in-scale keys and the root distinctly, without relying on colour alone. It also writes the scale's notes as text. Every listed scale name is accepted by Strudel's `scale()` (checked by a test).
6. Pressing and holding a key with the pointer, touch or the mapped computer key sounds that note until release, and lights the key. Several held keys sound together. Computer keys play notes only while the keyboard area has focus: typing in the editor, chat or any input never plays a note (checked by a test).
7. In chord mode, each in-scale key plays its diatonic triad, or seventh chord with 7ths selected, and is labelled with the chord symbol. Out-of-scale keys are disabled and explain why. Chromatic disables chord mode. Unit tests cover the chord for every degree of at least major, natural minor, harmonic minor and dorian.
8. Note-start latency from key press is measured in a real browser and stays within a budget that engineering records.
9. Keys can sound while the file is playing, without stopping it. A Sounds-tab preview still follows its one-sound-at-a-time rule.

**Capture and clips (#119)**

10. While the drawer is open, every note and chord played (pointer, touch, computer keys, chord mode) is kept in an in-memory rolling buffer of the last 30 seconds, including while the file is playing. Notes older than 30 seconds are dropped. A capture indicator is visible the whole time. A scripted test that plays for over 30 seconds shows the buffer holds exactly the last 30 seconds, and a test confirms nothing from it reaches browser storage, the network or logs. Pause capture stops new notes from entering the buffer (existing notes still age out), and the indicator says so in text. Clear empties the buffer at once without touching an open clip. Reopening the drawer starts with capture on and an empty buffer.
11. Record snapshots the buffer and opens the clip editor without stopping the file, with boundaries at the first note's start and the last note's release. With nothing played in the last 30 seconds, it shows "Nothing played in the last 30 seconds" and opens nothing. Notes played after Record don't change the open clip. Pressing Record again replaces the clip after confirming when it hasn't been inserted or saved. When the clip's first note was played while the file was playing, the start boundary defaults to the track's bar line at or before that note, and a test with a known track position checks it. Otherwise it defaults to the first note.
12. The clip editor shows the clip's code with start and end handles on it. Dragging a handle, or moving it with the arrow keys, moves the boundary one grid step at a time. Excluded tokens are visibly dimmed, handles can't cross, and the summary (bars, BPM, grid, sound, notes) updates live. A note timeline shows the whole snapshot as note blocks with bar and beat lines, the dimmed outside region, the playhead, and handles that are the same boundaries as the code's: moving either moves both. The timeline can't edit notes.
13. Play plays the trimmed clip from the scrub position to the end boundary through the sandboxed player, in the clip's sound at the editor's tempo, stopping Create playback first. Pause holds the position and Play resumes from it. Clicking a token or using the scrub control moves the position, and the playing token is highlighted. Loop is on by default: playback wraps from the end boundary to the start boundary at the clip's whole-bar length until Pause or Stop, and boundary changes apply by the next pass without stopping. With Loop off, playback stops at the end boundary.
14. Given a scripted sequence of key presses and releases with known timings and chosen boundaries, the clip snaps starts and lengths to the chosen grid **measured from the start boundary**: same-step onsets become a chord, held notes become longer notes, gaps become rests, overlapping notes are cut at the next onset, notes are cut at the end boundary, and the length rounds up to whole bars. Unit tests cover each grid choice, including triplets, and changing tempo or grid re-snaps from raw timings.
15. Captured timing comes from key-press times, so adding artificial audio latency in a test doesn't change the clip.
16. Save as pattern saves exactly the trimmed clip's code through the existing Patterns flow and its validation, without closing the clip. Discard or Escape closes the clip and leaves the buffer intact.

**Insert**

17. Insert puts the take's code at the cursor, or in place of the selection, as one undo step. It marks the file unsaved, never plays, and leaves focus in the editor after the inserted code.
18. The inserted code evaluates without errors in the player, and its events (notes, chord stacks, lengths and rests per bar) match the snapped take exactly. A headless test checks this for single notes, chords and multi-bar takes.
19. The inserted code is in the code standard's form, with a comment that has no identifying content. It never adds or changes `setcpm`. A tempo mismatch with the file is shown in the take summary before Insert.

**Boundaries**

20. The parent app still contains no pattern evaluator, and the player-sandbox isolation e2e passes. Keys and clip playback reach audio only through the opaque-origin player, and only the selected catalog sound name and numbers (or app-generated clip code) cross the boundary.
21. Keys makes no request to the Streusel API except through the existing Save as pattern flow when the user explicitly saves a clip, and sends nothing to the AI. The capture buffer, clips, notes played and settings are never logged and never stored, except for that explicit save and the drawer UI preferences listed in [Privacy and security](#privacy-and-security). A test confirms the buffer isn't written to browser storage.
22. Everything in the drawer works with the keyboard alone, every control has an accessible name, and it works in light and dark themes.
23. Create's Play-enabled startup time stays within its existing budget. The Keys sound path loads only when the drawer is first opened.

**One key at a time (#125)**

24. The drawer has a **One key at a time** toggle with an accessible name and on/off state. It works from the keyboard, is off by default and survives a reload.
25. With it on, holding a key and pressing a second one stops the first key's sound and light within the latency budget recorded for criterion 8. This holds for every combination of pointer, touch and computer keys, and for a chord-mode chord, where the whole chord stops. Releasing the second key doesn't sound the first key again.
26. With it on, a scripted capture of overlapping presses records each cut-off note as released at the next press. The clip and the inserted code have no overlapping notes from it. With it off, held keys still sound together and capture is unchanged (existing tests keep passing).

## Privacy and security

- **Sandbox stays non-negotiable.** Every sound Keys makes, from live notes and chords to the metronome *(engineering's choice where the metronome sounds)* and clip playback, comes from the opaque-origin player ([architecture.md § Running untrusted code](../../../system-docs/engineering/architecture.md); [player-sandbox.md](../../../system-docs/engineering/player-sandbox.md)). The parent app never evaluates pattern code. Live notes need a low-latency way to sound a note in the player. Whether that is a new protocol message, a dedicated Keys player frame, or something else is **engineering's decision**. It must keep the existing rules: Zod-validated, typed messages; a sound name validated against the trusted catalog; only numbers for notes and timing; nothing else from app state.
- **No new external hosts.** Sounds come from the same pinned sample hosts the player already allows. The player's CSP is unchanged.
- **Catalog validation remains mandatory.** `jvbass` must still be present in the trusted catalog before Keys can use it. The parent sends only its catalog group and name plus the existing bounded numbers; the opaque-origin player independently accepts or rejects it. How the curated exception is represented in shared schemas and player checks is **engineering's decision**.
- **Server involvement only on explicit save.** Keys calls no Streusel API except when the user explicitly chooses **Save as pattern** on a clip, which uses the existing Patterns flow and stores only the clip's generated code under the user's chosen name (#119). The always-on 30-second capture buffer and open clips are kept only in the open app's memory and are never written to the server, browser storage or logs. They hold note events (pitch and timing), never audio, and Keys never uses the microphone. A visible indicator shows when capture is on. Uploaded audio is unaffected and stays temporary.
- **No AI involvement.** Nothing about Keys reaches the local AI endpoint or Anthropic. The provider key stays on the local server ([Server-managed Create AI](../server-managed-create-ai/README.md)). An inserted take is part of the file, so it reaches the agent only when the user sends a chat turn, like any other edit.
- **New browser storage.** Only non-sensitive UI preferences: whether the drawer is open, its height, and *(assumption)* the last sound, root, scale, chord mode, octave, tempo, grid and metronome settings, plus the **One key at a time** setting (#125). Engineering adds them to the browser-storage table in [configuration-and-secrets.md](../../../system-docs/security/configuration-and-secrets.md). The capture buffer, clips and played notes are not stored there.
- **Keyboard capture.** Computer-key playing is limited to the focused keyboard area, so Keys never captures typing meant for the editor, chat or other inputs.

## Decisions and assumptions

- **Decision (operator, 2026-11-23):** Keys lives in a **bottom drawer in Create**, under the editor at the editor's width, toggled from the toolbar. It is not a side-panel tab and not a separate page.
- **Decision (operator, 2026-11-23):** patterns are made by **live recording** against a metronome and snapped to a grid, rather than by step entry.
- **Decision (operator, 2026-11-23):** chords come from **chord mode based on the chosen scale**: one key plays that degree's diatonic chord. Holding several keys by hand also works.
- **Decision (product):** inserted takes are written as exact note names with chord stacks, so they play exactly what was heard, and one bar is one cycle under `setcpm(<bpm>/4)`.
- **Decision (operator, 2026-11-24, #113):** `jvbass` is a pitched Keys sound even though it comes from Dirt samples. It is a narrow curated exception: `piano` remains the default, and no other Dirt entry becomes available without a separate product decision.
- **Decision (operator, 2026-11-24, #119):** Keys **always captures the last 30 seconds** of playing. **Record** turns the capture into a clip that can be inserted or saved. Before inserting, the user trims the clip by scrubbing, pausing, playing and sliding its start and end boundaries **on the clip's code**. This replaces the count-in and fixed-bar flow.
- **Decision (operator, 2026-11-24, #119 follow-up):** the clip editor also shows a **note timeline**, with the same boundaries as the code. Clip playback **loops** between the boundaries. A clip played over the running track defaults its start to the **track's bar line**. Capture can be **paused** and **cleared**.
- **Decision (operator, 2026-11-25, #125):** Keys has an optional **One key at a time** mode. When it is on, a new key press stops the earlier key's sound.
- **Decision (operator, 2026-11-24, #113):** the Keys sound dialog uses the Sounds panel's collapsible group presentation and search behavior, but remains a picker without Preview, Copy or Insert actions.
- **Assumptions** are marked inline. The main ones are: drawer closed by default and remembered; 1/16 grid, 120 BPM (or the file's tempo), metronome off and C major by default; 4/4 only; one part per clip; overlapping notes cut at the next onset; capture is memory-only, can be paused or cleared, and is on again every time the drawer opens; without the track playing, the clip starts trimmed to its first and last notes; the start boundary is the downbeat; clips round up to whole bars; clip playback stops Create playback; changing a clip's tempo drops its alignment with the track; Save as pattern reuses the existing flow; settings remembered as UI preferences; DAW-style computer key map.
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

1. Should a later version **loop or overdub in time with the playing track**? (#119 already aligns a clip's default start to the track's bar line.)
2. Should chord-mode takes be written as chord names (`chord("<Dm G>").voicing()`, the code standard's preferred harmony form) or scale degrees (`n(...).scale("D:minor")`), at the cost of not reproducing the exact voicing?
3. Should **MIDI keyboards** (Web MIDI) be supported later? That adds a browser permission prompt.
4. Should the Create agent be able to read the current key/scale from Keys, for example "write a bassline for what I just recorded"?
5. Should Insert offer to wrap the take as a named value (`const melody = …`) in the file's instrument groups, per the code standard, instead of a standalone line?
6. Should **One key at a time** offer last-note priority, so releasing the newest key brings back a still-held earlier key, as many monophonic synths do (#125)?

## Risks

- **Latency through the sandbox.** Live playing needs sound in milliseconds. Today the player only receives whole evaluations and previews. If the sandboxed path can't sound a note fast enough, the feature feels broken. Engineering should spike this first.
- **Trimming on code.** Handles on code text can be fiddly, and re-snapping (tempo or grid changes) moves tokens around under them. Usability needs a real-browser check (#119).
- **Always-on capture is unexpected.** Users may not realise playing is being kept. The indicator, Pause and Clear, memory-only storage and clearing on close are the mitigation (#119).
- **Track alignment needs the track's position.** Aligning to the track's bar line needs the playing file's cycle timing from the user-code player, which Keys doesn't use today. Engineering decides how to get it safely (numbers only) (#119).
- **Timing accuracy.** Main-thread jank (CodeMirror, chat streaming) can delay key events and skew the snapped take. The capture timing source needs care and tests.
- **Chord and scale correctness.** Wrong diatonic chords, or scale names that Strudel spells differently, would teach users wrong music. They need test coverage against Strudel's own `scale()`.
- **Keyboard capture conflicts.** Mis-scoped key handling could play notes while the user types code, or block editor shortcuts.
- **Screen space.** Editor and drawer compete for height on laptops, as does the visual area when the side panel is hidden (#128). The drawer's minimum and maximum, and the ability to close it, must keep the editor usable.
