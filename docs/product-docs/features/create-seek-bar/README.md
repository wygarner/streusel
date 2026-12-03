# Create seek bar: pause, resume and jump to a section

**Issues:** [#173](https://github.com/wygarner/streusel/issues/173), [#176](https://github.com/wygarner/streusel/issues/176) (section looping)  
**Status:** Implemented (#173, #176). Product brief: [tasks/create-seek-bar/product-brief.md](../../../../tasks/create-seek-bar/product-brief.md)  
**Builds on:** [Create workspace](../create-workspace/README.md) (#46), [Playback highlighting](../playback-highlighting/README.md) (#97), [Player sandbox](../../../system-docs/engineering/player-sandbox.md)

> **Changed 2026-12-03 (operator, ad-hoc):** the seek bar above the editor is **removed in every track**. Seeking, the position and Loop section now live in the [playlist section](../create-playlist-section/README.md)'s sticky header (§3 there): the **section row is the seek strip**, and the header's top-left corner holds **Loop section** and the position (`11/24 0:12`, with the full "Bar 11 of 24 · verse · 0:12" as its tooltip and the strip's accessible value). Sections and bar counts come from the playlist's `section` row, not from a `// Song map:` comment, which is no longer read. A track without a playlist section has Play, Pause, Resume and Stop but **no seeking or section looping**. Everything below about Pause, Resume, Stop, seeking semantics and looping still applies; where it mentions the bar, the song map or section buttons, read the header strip and the `section` row.
>
> - **Seeking:** click a bar on the section row, or drag along it (the sound changes when the drag ends). The strip is a keyboard slider: ←/→ one bar, Page Up/Down eight, Home/End.
> - **Progress:** the section row fills up to the playing position, with a playhead line at its edge, and scrolls sideways with the rows.
> - **Which sections are shown:** always the editor's playlist, also while playing.

## User problem and outcome

Create can play a track only from the beginning, and Stop always goes back there. In a five-minute arrangement, hearing the second drop means waiting minutes for it or editing the code to shift the song. There is no pause.

**Outcome:** Create shows where the track is, lets the user jump to any bar or named section, and lets them pause and carry on from the same place. The code doesn't change.

## Target user

The person arranging or studying a track longer than a short loop in Create, who wants to work on one part of it at a time.

## Terms

- **Bar:** one Strudel cycle, as elsewhere in Streusel. Bars are numbered from 1 on screen.
- **Position:** the bar being heard, or the bar the next Play starts from.
- **Song map:** the track's section names and lengths, when the code declares them ([below](#song-map)).

## Product behavior

### Play, Pause, Resume and Stop

| State | Controls | What they do |
|---|---|---|
| Stopped | **Play** | Plays the editor's code from the position (bar 1 unless the user moved it) |
| Playing | **Update**, **Pause**, **Stop** | Update applies the editor's code at the current position, as today. Pause holds the position. |
| Paused | **Resume**, **Stop** | Resume plays the editor's code from the held position |

- **Stop** always ends playback and returns the position to bar 1, or to the looped section's first bar ([below](#looping-a-section)).
- **Pause** starts no new notes. Notes and reverb or delay tails already sounding may ring out. *(Assumption.)*
- **Resume includes edits made while paused**, because it plays what the editor holds, as Play does. If that code has an error, the error shows as today, nothing plays, and the track stays paused at its position.
- The status reads **Paused** while paused.
- **While paused**, the piano roll or other visual and the highlighted code stay as they were at the pause. Highlights still never mark edited text (#97).
- Anything that stops Create's playback today (leaving Create, a sound preview, playing a Keys clip) also ends a pause and returns the position to bar 1. Opening another track or New ends a pause too. *(Assumption.)*
- If the browser needs a click to start audio, the chosen position is kept and used once audio starts.
- Where Play is disabled today (for example, while Keys records), Resume is disabled too, with the same reason.

### Seek bar

- **Where:** one row between the toolbar and the editor, at every width. It is shown whenever the editor has code. *(Assumption: always on, no setting.)*
- **Position text:** the bar and, when known, the section, for example **Bar 61 of 154 · drop**. Elapsed time is also shown once the player has reported the tempo, calculated at the current tempo.
- **Seeking:** dragging, clicking the bar or using the keyboard moves the position to the **start of a bar**. During a drag, the text shows the target bar, and the sound changes only when the drag ends.
  - **Playing:** playback jumps there and continues, without a restart or re-evaluation. Edits not yet applied with Update stay unapplied.
  - **Paused:** the position moves, nothing sounds, and Resume starts there.
  - **Stopped:** the next Play starts there.
- **Everything moves together:** after a seek, every part plays what it would have played on reaching that bar from bar 1, including masks, fades and other slow changes. Two exceptions: notes that began before the target bar don't start partway through, and effect tails from before the jump may ring out.
- **Tempo changes written into the pattern** may not be in effect after a seek past them. *(Accepted limit.)*
- **No side effects on the file:** seeking and pausing never change the code, cursor, selection, scrolling, undo history or unsaved state. The position isn't saved, put in the URL or kept across a reload.

### Song map

- A track declares its sections in **one comment line**, bars after each name, separated by `|`:

  ```js
  // Song map: intro 30 | build 30 | drop 20 | breakdown 10 | build2 10 | drop2 40 | outro 14
  ```

- The bar then spans the total number of bars and shows each section in proportion, with its name where it fits and always as its accessible name and tooltip. Choosing a section's name seeks to its first bar.
- **Reading it never runs code.** The line is read as plain text. The first matching line is used. A line that can't be read (a missing or non-positive whole number, an empty name, more than 64 sections, or more than 10,000 bars) is ignored, with no error. Names are shown as text, cut to 40 characters.
- **Which map is shown:** while playing, the map of the code that is playing. While stopped or paused, the editor's.
- **After the last bar,** the sound is unchanged: Strudel patterns keep cycling. The displayed position wraps to bar 1. Choosing a bar always seeks to its first pass. *(Assumption: no stop at the end.)*
- **If the map shrinks** past a held position, the position moves to bar 1.
- **Without a song map,** the bar spans 64 bars and doubles when playback goes past the end. Text reads **Bar 12**, with no total. *(Assumption.)*

### Looping a section

*Added 2026-12-01 (Wyatt), [#176](https://github.com/wygarner/streusel/issues/176).* Details below are assumptions to be confirmed by approving the implementation.

- **Loop section** is a toggle at the left of the seek bar, shown when there is a song map. While it is on, the section the track is in repeats until it is turned off.
- **Playing:** it applies at once, without a restart or re-evaluation, and the track keeps its place. The loop point is exactly in time. Turning it off plays on from that place into the next section. Within about 0.35 s of the loop point, the change may apply one pass later.
- **Stopped or paused:** the next Play or Resume starts at the position and loops its section.
- **Seeking moves the loop** to the section it lands in.
- **Stop, or anything that stops playback,** returns to the looped section's first bar, and looping stays on. **Open and New** turn it off.
- **When the song map changes,** the loop becomes the section the position is in. Without a readable map nothing loops, and looping comes back with the map.
- **Past the last bar,** turning it on first returns to the same displayed bar in the first pass.
- Each pass plays exactly the same content, random choices included. Notes and tails may ring over the loop point.
- Its name is "Loop section", its pressed state is exposed, and turning it on or off is announced once.
- Nothing is stored, and the code isn't changed.

### Keyboard and accessibility

- The seek bar is a slider with the accessible name "Position", and its value text matches the position text. Left/Right moves one bar, Page Up/Down eight bars, Home/End to the first/last bar.
- Section buttons, Pause and Resume are reachable and named. Sections aren't told apart by colour alone.
- The moving position isn't announced continuously. Pause, resume and seeks are announced once.
- At phone width nothing scrolls sideways. Section names that don't fit are dropped from view, not squeezed.
- No new global keyboard shortcuts. *(Assumption.)*

## Non-goals

- A loop range other than one section.
- Seeking within a bar, or audible scrubbing.
- Stopping automatically at the end of the song.
- Showing a waveform.
- Working out sections from the code's `arrange`, masks or labels, or from audio.
- Writing song maps into imports, or teaching the Create agent to write them (open question 2).
- Changes to Keys' clip transport, the Sounds page or previews.
- Saving the position.

## Acceptance criteria

1. While a track plays, Pause stops new notes within 0.4 s (Strudel has already scheduled up to 0.35 s ahead; changed from 0.3 s during implementation), the status reads Paused, and the bar stops moving. Resume continues from the paused bar, not bar 1.
2. Edits made while paused are heard after Resume. With an error in them, the error shows, nothing plays, and the track stays paused at the same bar.
3. Stop, while playing or paused, returns the position to bar 1, and Play starts there.
4. While stopped, seeking to bar 61 and pressing Play starts at bar 61.
5. While playing, seeking to bar 61 jumps there without re-evaluating, within 0.5 s of releasing the drag. Unapplied edits stay unapplied.
6. While paused, seeking makes no sound, and Resume starts at the new bar.
7. In a test track with masks and a 30-bar fade, what plays after seeking to a bar matches what plays on reaching it from bar 1.
8. The song map above gives 154 bars and seven sections in proportion. Choosing "drop" seeks to bar 61, and the position text reads "Bar 61 of 154 · drop".
9. A malformed song map is ignored without an error. A name containing HTML is shown as text.
10. Without a song map the bar spans 64 bars and doubles when playback passes the end.
11. Update while playing keeps the position, as today. Sliders, highlights and visuals follow the new position after a seek.
12. After a seek or a resume, a Keys clip captured over the track still aligns to the track's bar line (#119).
13. Leaving Create, a sound preview, a Keys clip, Open and New each end a pause and return the position to bar 1.
14. Seeking and pausing leave the code, cursor, selection, scroll, undo history and unsaved state unchanged.
15. The bar works by pointer, touch and keyboard as described, and nothing scrolls sideways at phone width.
16. The player-isolation e2e passes, the app still contains no pattern evaluator, and nothing new is stored, sent to the server or logged.
17. With Loop section on, a section repeats in time, with the content it has in the song, until turned off. Turning it on or off doesn't evaluate.
18. Turning it off continues into the next section from the same place.
19. Seeking to another section loops that one. Stop returns to the looped section's first bar, and Play loops it again. Open and New turn it off.
20. A piano roll shows the loop coming round.

## Privacy and security

- **The sandbox boundary is unchanged.** Pattern code runs only in the opaque-origin player. Seeking and pausing may send the player only numbers and fixed commands, never anything new from the app.
- **Positions and tempo from the player are untrusted.** The app validates them, and a wrong one can only make the bar display the wrong place.
- **Section names come from untrusted code.** They are read as bounded text and never treated as HTML or run.
- **No new data.** Nothing is stored, logged or sent to the API or the AI provider. The song map and code are never logged.

## Decisions and assumptions

- **Decision (operator, 2026-12-01):** add a seek bar with pause and resume to Create.
- **Assumptions (product, to be confirmed by approving this document):** the song-map comment is the only source of sections; seeks snap to bars; Resume plays the editor's current code; playback keeps cycling after the last bar; the others are marked inline.
- **For engineering:** how the player seeks and pauses, the messages it needs, how position is kept in time with the sound, what "already sounding" means for Pause, and where the parser lives.

## Open product questions

1. Is the `// Song map:` comment the right way to declare sections? The alternative, reading them from a label pattern such as `"<intro!30 build!30>"`, needs no new line in tracks that have one, but is harder to read reliably.
2. Should imports and the Create agent write the song map for tracks with sections? (Assumption: not in this change.)
3. Should playback stop or loop at the last bar? (Assumption: neither.)

## Risks

- **Strudel has no seek in the scheduler Streusel uses.** Pause exists upstream, but seeking relies on internals that an upgrade could change.
- **Wrong sense of position.** A song map that doesn't match the music labels the wrong bars. Streusel can't check it.
- **Clock consumers.** Keys' bar alignment, highlights and visuals all read the playing position, and a jump could leave one of them behind.
- **Tempo changes** inside patterns make elapsed time approximate.
