// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(90/4)

// Section A
const A = {
  // Chords: C, Am, F, G
  other: chord("<[C@8 Am@8] [F@8 G@8]>").voicing().s("triangle"),
}

// Arrangement: section, length in bars. To hear one section alone, replace song with [[bars, A]].
const song = [[2, A]]
const group = (g) => g === undefined ? silence : Object.getPrototypeOf(g) === Object.prototype ? stack(...Object.values(g)) : g
const play = (part) => arrange(...song.map(([bars, section]) => [bars, group(part(section))]))

// Mix: one line per instrument. Comment a line out to mute it everywhere.
stack(
  play((section) => section.other).color("silver").gain(slider(0.8, 0, 1)),
).pianoroll()
