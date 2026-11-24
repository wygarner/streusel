---
title: New tracks start with a four-on-the-floor groove, a slider and a piano roll
type: enhancement
issue: 93
status: approved
---

# Product brief: new-track starter code

**Source request (operator, 2026-11-23):** "on new tracks: It should start with a 4 on the floor, sliders, and visualizer, following the code guidelines". Follow-up answer: kick plus offbeat hats.

**Problem:** a new track starts with `setcps(120/60/4)` and a plain `stack` of kick, snare and hats. It has no sliders and no visual, and it doesn't follow the [Streusel code standard](../../docs/product-docs/features/code-standard/README.md) that the rest of Streusel's code follows.

**Outcome:** a new track, on first load and after **New**, starts from code that follows the standard (§10, the "New track" row), as below. It plays a four-on-the-floor house groove, has a volume slider, and shows a labelled piano roll as soon as the user presses Play.

```js
// @details Written with Streusel Create.
setcpm(120/4)

// Drums: a four-on-the-floor kick with offbeat hats.
// Write your own pattern here, or convert audio on Imports.
const drums = {
  kick: s("bd*4").gain(slider(0.8, 0, 1)),
  hats: s("[~ hh]*4").gain(slider(0.6, 0, 1)),
}

// Mix: one line per instrument. Comment a line out to mute it.
stack(
  stack(...Object.values(drums)).color("orange").label("drums"),
).pianoroll({ labels: 1 })
```

## Acceptance criteria

1. The editor starts with exactly this code on first load and after New.
2. It passes `checkStandard({ kind: 'create', labels: true })` and plays a kick on every beat and a hat on every offbeat.
3. Pressing Play shows the piano roll and a draggable slider, as for any standard code.
4. The starter still counts as "no unsaved changes". Dragging the slider or editing the code makes the track unsaved, as any edit does.

**Non-goals:** changing saved tracks, imports or the agent's output; a choice of starter templates.

**Update (operator, 2026-11-23, #95):** the kick and the hats each have their own volume slider, replacing the single drums slider.

**Update (operator, 2026-11-24, #111):** the starter becomes a fuller groove. The kick is a TR-909 (`.bank("RolandTR909")`) and the hats a D-70 (`.bank("RolandD70")`). Each has gain, speed, pan, lpf, hpf, room, delay, shape and crush sliders. A `jvbass` line (`note("<[a1 ~ ~ ~ ~ ~ ~ ~]>")`) has the same sliders with `lpq` in place of `speed`, and is mixed as a blue `bass` line. That makes 27 sliders. Every slider starts inside its range: the requested kick `speed` 0.48 (range 0.5–2) and `hpf` 0 (range 20–2000) start at 0.5 and 20, the values their thumbs showed (#109). Playback highlighting (#97) lights `bd`, `hh` and `a1`. The exact code is `STARTER_CODE` in `apps/web/src/App.tsx`, and it replaces the code above; acceptance criteria 1–4 still apply.

**Risks:** the starter sets the tempo at 120 BPM, as today. A user who expects a blank page can select all and delete.
