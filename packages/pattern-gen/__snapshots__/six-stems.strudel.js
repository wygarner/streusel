// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(120/4)

// Drums: one part per line
const drums = {
  kick: s("<[bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~]!2>"),
  snare: s("<[~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~]!2>"),
}

// Bass
const bass = note("<[e2@7 ~ ~ ~ ~ ~ ~ ~ ~ ~]!2>").s("sawtooth")

// Guitar
const guitar = note("<[[e3,g3,b3]@7 ~ [e3,g3,b3]@7 ~]!2>").s("square")

// Keys
const keys = note("<[[c4,e4,g4]@15 ~]!2>").s("triangle")

// Mix: one line per instrument. Comment a line out to mute that instrument.
stack(
  stack(...Object.values(drums)).color("orange").gain(slider(0.8, 0, 1)),
  bass.color("dodgerblue").gain(slider(0.8, 0, 1)),
  guitar.color("mediumseagreen").gain(slider(0.8, 0, 1)),
  keys.color("violet").gain(slider(0.8, 0, 1)),
).pianoroll()
