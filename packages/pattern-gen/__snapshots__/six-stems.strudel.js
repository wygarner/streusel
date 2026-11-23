// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(120/4)

// Section A
const A = {
  drums: {
    kick: s("<[bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~]!2>"),
    snare: s("<[~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~]!2>"),
  },
  bass: note("<[e2@7 ~ ~ ~ ~ ~ ~ ~ ~ ~]!2>").s("sawtooth"),
  guitar: note("<[[e3,g3,b3]@7 ~ [e3,g3,b3]@7 ~]!2>").s("square"),
  // Chords: C/E
  keys: chord("<[C@16]!2>").voicing().struct("<[x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~]!2>").s("triangle"),
}

// Arrangement: section, length in bars. To hear one section alone, replace song with [[bars, A]].
const song = [[2, A]]
const group = (g) => g === undefined ? silence : Object.getPrototypeOf(g) === Object.prototype ? stack(...Object.values(g)) : g
const play = (part) => arrange(...song.map(([bars, section]) => [bars, group(part(section))]))

// Mix: one line per instrument. Comment a line out to mute it everywhere.
stack(
  play((section) => section.drums).color("orange").gain(slider(0.8, 0, 1)),
  play((section) => section.bass).color("dodgerblue").gain(slider(0.8, 0, 1)),
  play((section) => section.guitar).color("mediumseagreen").gain(slider(0.8, 0, 1)),
  play((section) => section.keys).color("violet").gain(slider(0.8, 0, 1)),
).pianoroll()
