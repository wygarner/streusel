---
title: "Create: seek bar with pause and resume"
type: enhancement
issue: 173
status: in review
---

# Product brief: Create seek bar

**Source request (operator, 2026-12-01), summarized:** add a seek bar with pause and resume to Create. It followed a question about moving through a long arrangement by its sections.

**Durable product doc:** [Create seek bar](../../docs/product-docs/features/create-seek-bar/README.md) (the full spec and acceptance criteria 1–16). Also [Create workspace § Seek bar](../../docs/product-docs/features/create-workspace/README.md#seek-bar).

**Issue:** [#173](https://github.com/wygarner/streusel/issues/173)

**Relevant system docs:** [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (protocol, `clock`, highlighting), [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code), [stack.md](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md).

## Problem and outcome

Create plays only from the beginning and can't pause, so working on a late section of a long track means waiting for it or editing the code. Afterwards, the user can see the position, jump to a bar or named section, and pause and resume in place, with the code untouched.

## Scope

- **Pause** and **Resume** in the toolbar, and a **Paused** state.
- A **seek bar** row between the toolbar and the editor: position, pointer, touch and keyboard seeking by bar.
- **Sections** from one `// Song map:` comment line, read as text.

## Non-goals

Section looping, seeking within a bar, stopping at the end, waveforms, detecting sections, generating song maps in imports or the agent, saving the position, and any change to Keys' clip transport or previews.

## User-visible requirements

1. Pause holds the position. Resume continues there with the editor's current code. Stop returns to bar 1.
2. Seeking works while stopped, playing and paused, snaps to bars, and moves every part together.
3. A valid song map sets the bar's length and its sections, and choosing a section seeks to its start. Without one, the bar spans 64 bars and grows.
4. Seeking and pausing never touch the file, undo history or unsaved state, and nothing is stored.
5. Highlights, visuals, sliders and Keys' bar alignment stay correct after a seek or resume.

Acceptance criteria: 1–16 in the durable doc.

## Assumptions, decisions, questions and risks

- **Decision (operator):** build a seek bar with pause and resume.
- **Assumptions:** see the durable doc. Those that would change the work most are the song-map comment, Resume using the editor's current code, and no stop at the last bar.
- **Open questions:** the form of the song map; whether imports and the agent should write it; what happens at the last bar. Each has a default, so none blocks planning.
- **Risks:** seeking depends on Strudel scheduler internals; a seek may desynchronize highlights, visuals or Keys alignment; a song map can disagree with the music.
