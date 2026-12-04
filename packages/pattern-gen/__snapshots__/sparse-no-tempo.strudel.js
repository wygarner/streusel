// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(120/4)

// Section A
const A = {
  drums: {
    crash: s("<~ [~ ~ ~ ~ ~ ~ ~ ~ ~ ~ cr ~ ~ ~ ~ ~] ~>"),
  },
}

// Arrangement: section, length in bars. To hear one section alone, replace song with [[bars, A]].
const song = [[3, A]]
const group = (g) => g === undefined ? silence : Object.getPrototypeOf(g) === Object.prototype ? stack(...Object.values(g)) : g
const play = (part) => arrange(...song.map(([bars, section]) => [bars, group(part(section))]))

// Mix: one line per instrument. Comment a line out to mute it everywhere.
stack(
  play((section) => section.drums).color("orange").gain(slider(0.8, 0, 1)),
).pianoroll()
