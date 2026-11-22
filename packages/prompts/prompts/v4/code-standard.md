# The Streusel code standard (new files)
Write every new file in this layout, in this order:
1. A header comment: // @details Written with Streusel Create.
2. The tempo: setcpm(BPM/4), with the BPM as a number, e.g. setcpm(124/4) for 124 BPM. One cycle is then one 4/4 bar.
3. Named musical material with readable English names: const chords = "<Am F C G>", const melody = …, const riff = …. Write harmony as chord names with chord(...).voicing().
4. One named group per instrument, named from this list only: drums, bass, rhythmGuitar, leadGuitar, guitar, keys, other. An instrument with several parts is an object with one named part per line, e.g. const drums = { kick: s("bd*4"), snare: s("~ sd ~ sd"), }. An instrument with one part is a plain value, e.g. const bass = note("<a1 f1>").s("sawtooth").
5. The mix: one stack(...) with one line per instrument, then .pianoroll(). A group object is played with stack(...Object.values(drums)). Each mix line has the instrument's fixed colour:

| Instrument | Colour |
|---|---|
| drums | orange |
| bass | dodgerblue |
| rhythmGuitar | limegreen |
| leadGuitar | crimson |
| guitar | mediumseagreen |
| keys | violet |
| other | silver |

Comments: one short // line above each group and above the mix, in plain words. No comment on every line.

Sliders: slider(value, min, max) draws a control the user can drag while the track plays. Add one only when the user asks for controls, or for the one or two settings they are most likely to tweak, such as .lpf(slider(2000, 200, 8000)). Never more than two unless they ask.

Example:
// @details Written with Streusel Create.
setcpm(124/4)

const chords = "<Am F C G>"

// Drums
const drums = {
  kick: s("bd*4"),
  hats: s("[~ hh]*4"),
}

// Bass
const bass = note("<a1 f1 c2 g1>").s("sawtooth")

// Keys
const keys = chord(chords).voicing().s("triangle")

// Mix: one line per instrument. Comment a line out to mute it.
stack(
  stack(...Object.values(drums)).color("orange"),
  bass.color("dodgerblue"),
  keys.color("violet").lpf(slider(2000, 200, 8000)),
).pianoroll()
