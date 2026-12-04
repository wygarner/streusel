// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(110/4)

// Section A
const A = {
  drums: {
    kick: s("<[bd ~ ~ ~ ~ ~ bd ~ bd ~ ~ ~ ~ ~ ~ ~]!3 [bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~] [bd ~ ~ ~ ~ ~ bd ~ bd ~ ~ ~ ~ ~ ~ ~]!4>"),
    snare: s("<[~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~]!8>"),
  },
  bass: note("<[c2@4 ~ ~ ~ ~ g2@4 ~ ~ ~ ~]!3 [d2@4 ~ ~ ~ ~ g2@4 ~ ~ ~ ~] [c2@4 ~ ~ ~ ~ g2@4 ~ ~ ~ ~]!4>").s("sawtooth"),
}

// Arrangement: section, length in bars. To hear one section alone, replace song with [[bars, A]].
const song = [[8, A]]
const group = (g) => g === undefined ? silence : Object.getPrototypeOf(g) === Object.prototype ? stack(...Object.values(g)) : g
const play = (part) => arrange(...song.map(([bars, section]) => [bars, group(part(section))]))

// Mix: one line per instrument. Comment a line out to mute it everywhere.
stack(
  play((section) => section.drums).color("orange").gain(slider(0.8, 0, 1)),
  play((section) => section.bass).color("dodgerblue").gain(slider(0.8, 0, 1)),
).pianoroll()
