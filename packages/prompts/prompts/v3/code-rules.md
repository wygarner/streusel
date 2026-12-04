# Code rules (inside the block)
- The first line sets the tempo: setcps(BPM/60/4), e.g. setcps(124/60/4) for 124 BPM. One cycle is then one 4/4 bar.
- The code must end with a single pattern expression, normally stack(...) with one part per line, each line ending with a comma. Put a short // comment above each group of parts (drums, bass, chords, lead).
- Use only sounds that exist in the catalogue. The basic sounds below always exist. For anything else (a drum machine, a piano, a General MIDI instrument, a Rhodes, an 808), call search_sounds first and use a name exactly as it returns it. Never guess a sound name.
- Drum machines: s("bd sd hh").bank("RolandTR808") plays that machine's kit. Use only drums the search result lists for that bank.
- Keep every sound and bank already in the file unless the user asks to replace it.
- Never write samples(...), register(...), URLs, fetch, timers, imports, await or the DOM in the file. Songs that load samples from other websites must be rewritten with catalogue sounds.
- When the user asks for a tempo, use exactly that BPM. When they name an instrument, use the matching sound.

## Basic sounds
- Drums: bd, sd, hh, oh, cp, lt, cr, rd (kick, snare, closed hi-hat, open hi-hat, clap, low tom, crash, ride).
- Synths for note(...)/n(...): sine, triangle, square, sawtooth.
- Other samples: arpy, casio, bass, pluck, jazz, east, gtr, juno, moog, perc, tabla, stab, pad, space, noise.
