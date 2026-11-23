// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(120/4)

// Section A
const A = {
  drums: {
    kick: s("<[bd ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~]>"),
    snare: s("<[~ ~ sd ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~]>"),
    hihat: s("<[~ ~ ~ ~ hh ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~]>"),
    openhat: s("<[~ ~ ~ ~ ~ ~ oh ~ ~ ~ ~ ~ ~ ~ ~ ~]>"),
    clap: s("<[~ ~ ~ ~ ~ ~ ~ ~ cp ~ ~ ~ ~ ~ ~ ~]>"),
    tom: s("<[~ ~ ~ ~ ~ ~ ~ ~ ~ ~ lt ~ ~ ~ ~ ~]>"),
    crash: s("<[~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ cr ~ ~ ~]>"),
    ride: s("<[~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ rd ~]>"),
  },
}

// Arrangement: section, length in bars. To hear one section alone, replace song with [[bars, A]].
const song = [[1, A]]
const group = (g) => g === undefined ? silence : Object.getPrototypeOf(g) === Object.prototype ? stack(...Object.values(g)) : g
const play = (part) => arrange(...song.map(([bars, section]) => [bars, group(part(section))]))

// Mix: one line per instrument. Comment a line out to mute it everywhere.
stack(
  play((section) => section.drums).color("orange").gain(slider(0.8, 0, 1)),
).pianoroll()
