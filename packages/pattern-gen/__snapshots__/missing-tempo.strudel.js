// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(99.95/4)

// Drums: one part per line
const drums = {
  kick: s("<[bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~]!4>"),
  hihat: s("<[~ ~ hh ~ ~ ~ hh ~ ~ ~ hh ~ ~ ~ hh ~]!4>"),
}

// Mix: one line per instrument. Comment a line out to mute that instrument.
stack(
  stack(...Object.values(drums)).color("orange").gain(slider(0.8, 0, 1)),
).pianoroll()
