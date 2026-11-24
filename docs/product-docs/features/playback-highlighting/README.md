# Playback highlighting: the code lights up as it plays

**Issue:** [#97](https://github.com/wygarner/streusel/issues/97)  
**Status:** Implemented in [#99](https://github.com/wygarner/streusel/pull/99) (editor marks follow edits made while playing; see [player-sandbox.md § Playback highlighting](../../../system-docs/engineering/player-sandbox.md#playback-highlighting-97)). Product brief: [tasks/playback-highlighting/product-brief.md](../../../../tasks/playback-highlighting/product-brief.md)  
**Builds on:** [Create workspace](../create-workspace/README.md) (#46), [Code standard](../code-standard/README.md) §8–9 (visuals and sliders), [Player sandbox](../../../system-docs/engineering/player-sandbox.md)

## User problem and outcome

On strudel.cc, while a pattern plays, each note, chord or sound name in the code is outlined at the moment it sounds. Users rely on this to read a pattern, to see which part of a long `stack` is playing, and to find the line to change. In Streusel Create the code is static while it plays, so the user has to work out from the sound which token is which.

**Outcome:** while a track plays in Create, the code that is sounding right now is highlighted in the editor, in time with the music, as on strudel.cc. The untrusted pattern code still runs only in the opaque-origin player.

## Target user

The person writing or studying a Strudel track in Create: by hand, from an import, or with the Create agent. They are often learning what a converted or AI-written pattern does by watching it play.

## Product behavior

- **What lights up.** Each event that plays highlights the place in the code it came from, for as long as that event sounds. At minimum this covers every token inside mini-notation strings: notes (`note("c e g")`), chord symbols (`chord("<Am C>")`), scale degrees (`n("0 2 4")`) and sound names (`s("bd hh")`). Parity rule: whatever strudel.cc 1.2.x highlights for the same code, Streusel highlights too. Code Strudel doesn't highlight, such as plain numeric method arguments, is not highlighted.
- **Timing.** A highlight appears when its event is heard and clears when the event ends, in step with the audio and the piano roll. Several tokens can be highlighted at once (a chord, or a `stack` of parts).
- **Look.** A subtle outline or background on the token, in the editor's theme colours. It stays readable in light and dark themes and never hides the text, the cursor, the selection or the slider controls (#68). *(Assumption: an outline, like strudel.cc. Exact styling is a design detail.)*
- **Always on.** Highlighting runs whenever Create plays. There is no setting in v1. *(Assumption: matches strudel.cc's default. See open question 1.)*
- **Stop and errors.** Stop clears every highlight at once. A failed evaluation shows its error as today and never leaves stale highlights.
- **Editing while playing.** The user can keep typing while the track plays. Highlights must never mark text that didn't produce the sound. Once the code is edited, highlights either follow the text they belong to or stop until the next evaluation (engineering chooses). After the user evaluates again, highlights follow the new code.
- **No side effects on the file.** Highlighting never changes the code, the cursor, the selection, scrolling, the undo history or the track's "unsaved changes" state.
- **Where.** Only Create's editor, the one place that plays code. The Sounds page, the panel's Sounds preview and other panel tabs show no code that plays, so nothing changes there.
- **The music comes first.** On dense or fast patterns, highlights may be thinned or skipped. Audio timing must never suffer because of highlighting.

## Non-goals

- A setting to turn highlighting off, or to change its colour (v1).
- Highlighting in saved-track, pattern or import previews outside the editor.
- Highlighting code that Strudel itself doesn't trace back to a location.
- Scrolling the editor to follow the playing code.
- Adopting `@strudel/codemirror` or running any pattern code in the app.

## Acceptance criteria

1. With `note("c e g b")` playing, each note's token is highlighted in turn, in step with the audio, and only one is highlighted at a time.
2. With `chord("<Am C>").voicing()` playing, the chord symbol that is sounding is highlighted for its whole cycle.
3. With the new-track starter playing (#93), `bd` is highlighted on every beat and `hh` on every offbeat. The sliders still drag normally, and the piano roll still draws.
4. Several parts of a `stack` playing together are highlighted at the same time.
5. Stop clears all highlights immediately. Playing again restores them.
6. Editing the code while it plays never leaves a highlight on text that didn't produce the sound. Evaluating again makes highlights follow the new code.
7. Highlighting doesn't change the file, cursor, selection, undo history or unsaved state, and doesn't scroll the editor.
8. A dense pattern (for example `s("hh*32")` at 180 BPM) plays without audible glitches compared with today.
9. Highlights are readable in light and dark themes.
10. The player stays opaque-origin. Only code positions (numbers) cross from the player to the app, and the evaluator stays out of the app bundle (the existing e2e check still passes).

## Privacy and security

- **The sandbox boundary is unchanged.** Pattern code runs only in the opaque-origin player. The player tells the app *where* in the code to highlight, as numbers, never code text or anything else. This is the same approach sliders already use (#68).
- **No new data.** Nothing is stored, sent to the server, or logged. No audio, uploads, AI keys or chat content are involved.
- **Untrusted input.** Positions come from untrusted code. The app must treat them as untrusted numbers: validate them and ignore any that fall outside the current code.

## Decisions and assumptions

- **Decision (operator, 2026-11-23):** add Strudel-style note and chord highlighting while patterns play, without weakening the sandbox.
- **Assumptions:** marked inline above. The main ones: always on with no toggle, outline styling like strudel.cc, and parity with what Strudel 1.2.x highlights.
- **For engineering, not product:** the message format, how highlights are timed and batched across the iframe boundary, how stale positions are handled after edits, rate limits on dense patterns, the CodeMirror decoration, and how the player gets event locations from Strudel.

## Open product questions

1. Should there be a setting to turn highlighting off (for example for users who find flashing distracting), and should `prefers-reduced-motion` affect it?
2. Should the Create agent or the code standard mention highlighting, for example in the new-track starter's comment? (Assumption: no.)

## Risks

- **Performance.** Dense patterns produce many events per second, each needing a message across the iframe. That could cost CPU or interfere with audio timing.
- **Stale positions while editing.** The playing pattern and the editor text drift apart as soon as the user types.
- **Strudel parity drift.** What Strudel highlights depends on its transpiler version. A Strudel upgrade could change what lights up.
- **Visual noise.** With many parts playing, the editor can get busy. Styling must stay subtle.

## Related constraints

- [Player sandbox](../../../system-docs/engineering/player-sandbox.md): opaque origin, typed `postMessage` protocol, no evaluator in the app
- [Architecture § Running untrusted code](../../../system-docs/engineering/architecture.md)
- [Create workspace](../create-workspace/README.md) · [Code standard](../code-standard/README.md) §8–9
