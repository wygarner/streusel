// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(95.5/4)

// Section A
const A = {
  drums: {
    kick: s("<[bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~]!2>"),
    clap: s("<[~ ~ ~ ~ cp ~ ~ ~ ~ ~ ~ ~ cp ~ ~ ~]!2>"),
  },
  bass: note("<[a1@8 e2@8]!2>").s("sawtooth"),
  // Chords: A
  other: chord("<[A@16]!2>").voicing().struct("<[x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~]!2>").s("triangle"),
}

// Arrangement: section, length in bars. To hear one section alone, replace song with [[bars, A]].
const song = [[2, A]]
const group = (g) => g === undefined ? silence : Object.getPrototypeOf(g) === Object.prototype ? stack(...Object.values(g)) : g
const play = (part) => arrange(...song.map(([bars, section]) => [bars, group(part(section))]))

// Mix: one line per instrument. Comment a line out to mute it everywhere.
stack(
  play((section) => section.drums).color("orange").gain(slider(0.8, 0, 1)),
  play((section) => section.bass).color("dodgerblue").gain(slider(0.8, 0, 1)),
  play((section) => section.other).color("silver").gain(slider(0.8, 0, 1)),
).pianoroll()
