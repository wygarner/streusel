// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(110/4)

// Drums: one part per line
const drums = {
  kick: s("<[bd ~ ~ ~ ~ ~ bd ~ bd ~ ~ ~ ~ ~ ~ ~]!3 [bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~] [bd ~ ~ ~ ~ ~ bd ~ bd ~ ~ ~ ~ ~ ~ ~]!4>"),
  snare: s("<[~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~]!8>"),
}

// Bass
const bass = note("<[c2@4 ~ ~ ~ ~ g2@4 ~ ~ ~ ~]!3 [d2@4 ~ ~ ~ ~ g2@4 ~ ~ ~ ~] [c2@4 ~ ~ ~ ~ g2@4 ~ ~ ~ ~]!4>").s("sawtooth")

// Mix: one line per instrument. Comment a line out to mute that instrument.
stack(
  stack(...Object.values(drums)).color("orange").gain(slider(0.8, 0, 1)),
  bass.color("dodgerblue").gain(slider(0.8, 0, 1)),
).pianoroll()
