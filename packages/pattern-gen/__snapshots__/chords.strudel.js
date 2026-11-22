// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(90/4)

// Other
const other = note("<[[c4,e4,g4]@8 [a3,c4,e4]@8] [[f3,a3,c4]@8 [g3,b3,d4]@8]>").s("triangle")

// Mix: one line per instrument. Comment a line out to mute that instrument.
stack(
  other.color("silver").gain(slider(0.8, 0, 1)),
).pianoroll()
