---
title: "Create editor: lane card on lane names; edit, slide, audition and loop a clip from it"
type: enhancement
issue: 219
status: ready for engineering
---

# Product brief: lane card controls

**Source request (operator, 2026-12-03), summarized:** from the lane card, the user wants to edit code, use sliders, play and pause code, and turn looping on or off. A follow-up the same day asked that hovering a lane name in the playlist object (`kick`, `clap`, `hats`) shows the same lane card.

**Durable product doc:** [Create editor navigation §10](../../docs/product-docs/features/create-editor-navigation/README.md#10-edit-slide-audition-and-loop-from-the-lane-card-219), acceptance criteria 31–38. Builds on §9 (the lane card, #213), the code standard's sliders (#68) and the seek bar (#173, #176).

**Issue:** [#219](https://github.com/wygarner/streusel/issues/219)

**Relevant system docs:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (message protocol, sliders, one sound at a time), [stack.md](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md).

## Problem and outcome

The lane card shows what a step letter's clip is, but it is read-only. To change a clip, the user goes to its definition and loses the playlist row. To hear a clip on its own, they have to edit the arrangement.

After this change, the user can do all of this without leaving the card:

- edit the clip's code and the code of its instruments;
- drag their sliders;
- play the clip alone and pause it;
- loop the clip or play it once.

## Scope

- Hovering a lane name in a playlist page opens the lane card at the lane list, with no row marked current. It replaces the §8 card for lane names. Cmd/Ctrl+click and F12 are unchanged.
- Editable definition at clip and instrument levels. It is the same document text, with the same undo history, unsaved state and change marks.
- Slider controls in the card, matching the editor's.
- Play/Pause to audition one clip alone (clip rows and the clip level), with the file's tempo and the names it uses.
- A Loop toggle for auditions: off means one bar, on means repeat. It is kept while Create is open and not stored.
- Status, errors, disabled states and accessibility as in §10.

## Non-goals

- Auditioning an instrument alone, a whole lane or several clips together.
- Soloing or muting lanes in the playing track.
- Loop ranges other than the whole clip.
- Track transport in the card.
- Tempo or volume controls in the card.
- Storing the loop setting.
- Any change to the seek bar's Loop section.

## Decisions already made

- **Classified as an enhancement** of Create editor navigation. It is §10 of the existing feature doc, not a new feature directory.
- **Play auditions the shown clip alone, not the track** (operator, 2026-12-03).
- **Hovering a lane name shows the lane card** (operator, 2026-12-03).
- **Loop applies to the auditioned clip** (operator, 2026-12-03), separate from Loop section (#176).
- Two #213 non-goals are now in scope: editing from the card and auditioning a clip. §9's rules "never changes the code" and "typing closes the card" give way to §10 for the card itself.

## Assumptions (to confirm or correct)

- A lane-name card marks no row as current. A lane whose clips can't be listed keeps the §8 card.
- An audition stops the track, as a sound preview does today. The track's Play stops an audition.
- Closing the card stops the audition. The card stays open while it has focus during an audition.
- One pass is one playlist step, which is one bar (one cycle).
- Pause then Play continues from the held place, using the current code.
- Loop is off by default. A toggle during an audition applies at the end of the pass.
- The whole definition is shown, scrolling, while editing. The 8-line cap is dropped.
- The card's code is read-only while an AI change streams.
- Playback highlighting in the card is nice to have.

## Open questions

1. **Product:** should an audition pause the track and resume it afterwards, instead of stopping it (assumed: stop)?
2. **Product:** should an audition keep playing after the card closes (assumed: no)?
3. **Engineering:** how the clip's code is put together from editor text (the clip, the names it uses, the tempo) and sent to the player within the sandbox contract. One option is a new message, or a variant of `evaluate`. Another is extending `loop` to whole-clip looping. Either way the parent never evaluates code and only editor text crosses.
4. **Engineering:** how to make an editable code view inside the card. Options include a nested CodeMirror view bound to a range of the main document. It must keep one undo history and keep slider widgets working.

## Risks

- **Hover precedence on lane names:** the lane card must replace the §8 card cleanly, without both showing.
- **Two editors on one text:** keeping the card's code, the main editor, undo, change marks and slider positions in sync. A buggy sync could corrupt the document.
- **Hover stability with focus:** the card must not close while the user types or drags in it, but must still close predictably.
- **Building a runnable clip:** a clip can depend on names that need other definitions, or on the playlist's own code. Leaving out too much or too little gives errors or wrong sound.
- **One sound at a time:** auditions, the track, previews and Keys could fight over the player, or leave the seek bar showing a wrong state.
- **Sandbox boundary:** a new playback path must not send anything but editor text, nor evaluate in the app.
