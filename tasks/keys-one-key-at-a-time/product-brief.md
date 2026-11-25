---
title: "Keys: option to play one key at a time"
type: enhancement
issue: 125
status: ready-for-engineering-planning
---

# Product brief: One key at a time on Keys

**Source request (operator, 2026-11-25), summarized:** add an on/off option to Keys that stops several keys sounding at the same time. When it is on, pressing a key while another is still held stops the sound of the earlier key.

**Durable product doc:** [Keys virtual keyboard](../../docs/product-docs/features/virtual-keyboard/README.md), especially Layout of the drawer, Playing (One key at a time), acceptance criteria 24–26, Non-goals, and Privacy and security.

**Issue:** [#125](https://github.com/wygarner/streusel/issues/125)

**Relevant system docs:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (Keys protocol), [stack.md](../../docs/system-docs/engineering/stack.md), and [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) (browser-storage table).

## Classification

`enhancement`: Keys already plays held notes and chords (#100). This adds an optional playing mode to that existing behavior.

## Problem and intended outcome

Keys always lets held keys ring together. That suits chords, but when someone plays a bassline or a lead, an earlier key that is still held (often by accident, or during a fast passage played across pointer and computer keys) keeps sounding under the next note. It muddies what they hear, and capture records overlapping notes they didn't mean to play.

After this enhancement, the user can turn on **One key at a time**. Each new key press cuts off whatever Keys was sounding, so playing and the captured clip sound like a single line.

## Scope

- A **One key at a time** toggle in the Keys drawer settings, beside chord mode. It is off by default and remembered in this browser with the other Keys UI preferences.
- When it is on:
  - A new key press immediately stops every sound Keys is currently playing from live keys (a held note, a chord held by hand, or a chord-mode chord) and plays the new key, or its chord in chord mode.
  - Only the sounding key or keys are lit.
  - The rule covers pointer, touch and computer keys **together**.
  - Releasing the newer key doesn't bring back a still-held earlier key. Releasing a key that was already cut off does nothing. Pressing it again plays it.
  - Glissando works as it does today.
  - Capture records a cut-off note as released at the moment it was cut off.
- Turning the option on or off takes effect from the next key press. Keys already held keep sounding.
- When it is off, nothing changes from today.

## Non-goals

- Last-note priority (bringing back a still-held earlier key). This is open question 1.
- Legato, glide or portamento between notes, or a choice of which note wins (lowest, highest).
- Applying the rule to clip playback, the metronome, Sounds-tab previews or the playing file.
- Changing clips that were captured earlier.
- Any change to the sound catalog, chord mode's chords, capture length, Insert or Save as pattern.

## Acceptance criteria

1. The drawer has a **One key at a time** toggle with an accessible name and on/off state. It works from the keyboard, is off by default and survives a reload.
2. With it on, holding a key and pressing a second one stops the first key's sound and light within the latency budget already recorded for Keys (acceptance criterion 8 in the product doc). This holds for every combination of pointer, touch and computer keys.
3. With it on in chord mode, pressing a second key stops the whole first chord and plays the second key's chord.
4. With it on, releasing the second key while the first is still held leaves silence. The first key doesn't sound again.
5. With it on, a scripted capture of overlapping presses records each cut-off note as released at the next press. The snapped clip and the inserted code have no overlapping notes from it.
6. Turning it on while keys are held doesn't cut them off, and the next press follows the rule.
7. With it off, several held keys still sound together and capture is unchanged. Existing Keys tests keep passing.
8. Sustaining sample sounds (`jvbass`) are cut off cleanly too: no retrigger or hanging note (see the #113 sustain fixes).
9. Sandbox and privacy criteria 20–22 still hold: no new message content beyond the existing note and stop numbers, nothing logged, and only the boolean preference added to browser storage.

## Privacy and security

- **No new data.** The setting is a non-sensitive boolean UI preference. Engineering adds it to the browser-storage table in [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md).
- **Sandbox unchanged.** Every sound still comes from the opaque-origin player. Cutting off a note uses whatever stop path Keys already has, or an extension of it. That choice is engineering's, but it must keep the existing rules: Zod-validated typed messages, numbers only, and the sound name validated against the catalog.
- No server, AI or logging involvement. Uploaded audio and the provider key are unaffected.

## Decisions

- **Operator (2026-11-25):** Keys gets an optional mode in which a new key press stops the earlier key's sound.
- **Product:** the label is **One key at a time**. It sits beside chord mode, is off by default and is remembered like the other Keys settings.
- **Product:** a chord-mode chord counts as one key. Pressing the next key stops the whole chord.
- **Product:** the rule covers all input sources together.

## Assumptions

- No last-note priority. Releasing the newest key leaves silence.
- Toggling applies from the next key press. Keys held at the time aren't cut off.
- Capture records the cut-off time as the release, so clips match what was heard.
- The setting is remembered as a UI preference (like chord mode), not reset each time the drawer opens.

## For engineering, not product

- Where the rule is enforced (in the drawer's note state, the Keys player path, or both), and whether cutting off a note reuses the existing note-off message.
- How a cut-off is reflected in the capture buffer.
- Whether a cut-off note needs a short release to avoid clicks.
- The storage key name and how a missing value falls back to off.

## Open questions

1. Should a later version offer **last-note priority**, so releasing the newest key brings back a still-held earlier key, as many monophonic synths do?

## Risks

- **Clicks or hanging notes.** An abrupt stop can click, and a missed note-off can leave a note ringing. This matters most for sustaining samples like `jvbass`, which already needed two sustain fixes (#117, #118).
- **Mixed-input edge cases.** Pointer, touch and computer keys are tracked separately today. A key cut off from one source must not be re-stopped or relit when that source releases it.
- **Discoverability.** Users who hear notes cut off may not realise the option is on. The toggle's visible state in the drawer is the mitigation.
