// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(95.5/4)

// Drums: one part per line
const drums = {
  kick: s("<[bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~]!2>"),
  clap: s("<[~ ~ ~ ~ cp ~ ~ ~ ~ ~ ~ ~ cp ~ ~ ~]!2>"),
}

// Bass
const bass = note("<[a1@8 e2@8]!2>").s("sawtooth")

// Other
const other = note("<[[a3,c#4,e4]@16]!2>").s("triangle")

// Mix: one line per instrument. Comment a line out to mute that instrument.
stack(
  stack(...Object.values(drums)).color("orange").gain(slider(0.8, 0, 1)),
  bass.color("dodgerblue").gain(slider(0.8, 0, 1)),
  other.color("silver").gain(slider(0.8, 0, 1)),
).pianoroll()
