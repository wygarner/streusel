// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(120/4)

// Drums: one part per line
const drums = {
  kick: s("<[bd ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~]>"),
  snare: s("<[~ ~ sd ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~]>"),
  hihat: s("<[~ ~ ~ ~ hh ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~]>"),
  openhat: s("<[~ ~ ~ ~ ~ ~ oh ~ ~ ~ ~ ~ ~ ~ ~ ~]>"),
  clap: s("<[~ ~ ~ ~ ~ ~ ~ ~ cp ~ ~ ~ ~ ~ ~ ~]>"),
  tom: s("<[~ ~ ~ ~ ~ ~ ~ ~ ~ ~ lt ~ ~ ~ ~ ~]>"),
  crash: s("<[~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ cr ~ ~ ~]>"),
  ride: s("<[~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ rd ~]>"),
}

// Mix: one line per instrument. Comment a line out to mute that instrument.
stack(
  stack(...Object.values(drums)).color("orange").gain(slider(0.8, 0, 1)),
).pianoroll()
