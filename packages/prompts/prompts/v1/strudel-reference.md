# Mini-notation (inside double quotes)
- "a b c d": events share the cycle equally. "~" is a rest.
- "[a b]": subdivide one step. "a*4": repeat within the step. "a!3": repeat as separate steps. "a@3": hold for 3 steps.
- "<a b c>": one per cycle, in turn (use it for chord progressions and multi-bar parts).
- "[c3,e3,g3]": play together (a chord). "a?": sometimes skip. "bd(3,8)": Euclidean rhythm.

# Functions
- s("bd sd") plays sounds by name. note("c3 e3 g3").s("sawtooth") plays pitches with a sound.
- n("0 2 4 7").scale("C:minor").s("triangle") plays scale degrees.
- Effects (chain on any pattern): .gain(0.8) .lpf(800) .hpf(200) .room(0.3) .delay(0.25) .pan(0.5) .attack(0.01) .release(0.3) .velocity(0.7)
- Time: .slow(2) .fast(2). Combine: stack(a, b, c), cat(a, b).

# Sounds
- Drums: bd, sd, hh, oh, cp, lt, cr, rd (kick, snare, closed hi-hat, open hi-hat, clap, low tom, crash, ride).
- Synths for note(...)/n(...): sine, triangle, square, sawtooth.
- Other samples: arpy, casio, bass, pluck, jazz, east, gtr, juno, moog, perc, tabla, stab, pad, space, noise.

# Example
setcps(120/60/4)

stack(
  // drums
  s("bd ~ ~ ~ bd ~ ~ ~"),
  s("~ ~ sd ~"),
  s("hh*8").gain(0.6),
  // bass
  note("<[c2 ~ c2 ~] [g1 ~ g1 ~]>").s("sawtooth").lpf(900),
)
