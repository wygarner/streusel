---
title: "Create: show the visual below the side panel"
type: enhancement
issue: 128
status: ready-for-engineering-planning
---

# Product brief: Visual below the side panel

**Source request (operator, 2026-11-30), summarized:** in Create, render visualizations below the side panel instead of below the Keys drawer. The operator then accepted engineering's recommendations for the hidden panel, phone width, height and the audio-start bar.

**Durable product docs:** [Create workspace § Visual area](../../docs/product-docs/features/create-workspace/README.md#visual-area) (the main spec, with acceptance criteria 27–32), [Code standard](../../docs/product-docs/features/code-standard/README.md) §8 and criterion 4, and [Keys](../../docs/product-docs/features/virtual-keyboard/README.md) (Opening the drawer).

**Issue:** [#128](https://github.com/wygarner/streusel/issues/128)

**Relevant system docs:** [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (Visuals and sliders), [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code), [stack.md](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) (browser-storage table).

## Classification

`enhancement`: Create already shows Strudel visuals (#68). This changes where they appear.

## Problem and intended outcome

The visual sits under the editor and the Keys drawer, so on a laptop all three compete for height in one column. With Keys open and a piano roll playing, little code is visible.

After this enhancement, the visual uses the side panel's column on desktop. The editor column is left to the code and Keys.

## Scope

- **Desktop, side panel shown:** the visual is at the bottom of the side panel's column, under the tab content and at the panel's width. The tab content shrinks to make room and still scrolls on its own. The visual is the same whichever tab is selected.
- **Desktop, side panel hidden:** the visual is below the editor and the Keys drawer, as today.
- **Phone width:** as today, below the editor and the Keys drawer. It isn't in the panel sheet.
- **Height:** as today. No resize handle and no stored preference.
- **Uninterrupted playback:** changing the panel's visibility or width, switching tabs, opening or closing Keys, or crossing the phone breakpoint never stops, restarts or re-evaluates the track. The visual keeps drawing at its new place and size.
- **Audio-start bar:** "Click to start audio" stays under the editor, whether or not the panel is shown.
- **No visual:** nothing extra is shown, and Stop gives the space back.

## Non-goals

- Resizing, hiding, detaching or full-screening the visual.
- A user choice of position.
- Changing which visuals are supported, how they draw, or their four-row limit for inline forms.
- Visuals for the Sounds tab or Keys sounds.
- Changing the panel's width limits, its tabs, or the Keys drawer's sizes.

## Acceptance criteria

1. On desktop with the panel shown, playing a track with any supported visual shows it under the panel's tab content, at the panel's width. The editor and the Keys drawer, open or closed, keep the height they have without a visual.
2. The selected tab's content still scrolls above the visual, and its controls, including the chat input, stay reachable. The page doesn't scroll.
3. On desktop with the panel hidden, and at phone width, the visual shows below the editor and the Keys drawer, as before.
4. While a track with a visual plays, hiding, showing or resizing the panel (pointer and keyboard), switching tabs, opening or closing Keys, and crossing the phone breakpoint in both directions do not stop or restart playback. The visual keeps drawing, without staying stretched or cut off.
5. Stop removes the visual and gives the tab content its space back. A track without a visual shows nothing extra in either place.
6. "Click to start audio" appears under the editor and works with the panel shown, hidden, and at phone width.
7. Keyboard focus order and the panel's and Keys drawer's accessible names are unchanged. The visual takes no pointer events, as today.
8. The player-sandbox isolation e2e passes unchanged, and nothing new is stored or logged.

## Privacy and security

- **Sandbox unchanged.** Visuals still draw only in the opaque-origin player. Its sandbox attributes, CSP and messages stay as they are.
- **No new data.** Nothing new is stored, logged or sent to the API or the AI provider. Uploaded audio is unaffected.

## Decisions

- **Operator (2026-11-30):** the visual is shown below the side panel instead of below Keys. This replaces the 2026-11-22 "below the editor" decision on desktop with the panel shown.
- **Operator (2026-11-30):** with the panel hidden, or at phone width, the visual stays below the editor and Keys.
- **Operator (2026-11-30):** same height as today, and the audio-start bar stays under the editor.

## Assumptions

- The visual is visible on every panel tab, not attached to one.
- Opening a page other than Create stops playback and clears the visual, as today.

## For engineering, not product

- How the frame changes place without being reloaded. The visual is the player's own iframe, which also makes the sound, and moving an iframe to another parent element reloads it.
- How canvases follow size changes while playing, including during a panel drag.
- How the frame lines up with the space reserved for it, and how stacking with dialogs and the phone sheet is kept correct.

## Open questions

None.

## Risks

- **Interrupted playback.** A reloaded iframe cuts off the sound. Criterion 4 must be tested in a real browser.
- **Narrow visuals.** The panel can be as narrow as 280 px, so piano-roll labels may be hard to read. The user can widen or hide the panel.
- **Less room in the panel.** On short screens the chat and lists lose up to 240 px while a visual plays.
