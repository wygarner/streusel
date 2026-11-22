// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(120/4)

// Bass
const bass = note("<[c2@4 c2@2 g2@2 f2@4 g2@4] [d2@4 d2@2 a2@2 g2@4 a2@4]>").s("sawtooth")

// Mix: one line per instrument. Comment a line out to mute that instrument.
stack(
  bass.color("dodgerblue").gain(slider(0.8, 0, 1)),
).pianoroll()
