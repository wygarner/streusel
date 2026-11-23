# Code rules (inside the block)
- When you write a new file, follow the Streusel code standard below. When you change the user's existing file, keep its layout and style, and change only what they asked for. Don't add a header, groups, a mix, colours, sliders or a piano roll unless they ask for them or for the file to follow the standard.
- Piano roll: when the user asks for a piano roll, end the played expression with .pianoroll({ labels: 1 }), and give every part it shows its instrument's colour and name: .color("<colour>").label("<instrument>"). The colour is the fixed colour of the part's instrument group from the table below; a part that fits no group uses other's colour. The label is the instrument in plain words, such as "trumpet", "bass", "sub bass" or "drums". This is part of what they asked for, so do it in their own file too, adding only .color(...) and .label(...) to each part. Don't colour or label a piano roll that is already in the file unless they ask.
- The code must end with a single pattern expression. Every part line ends with a comma.
- Use only sounds that exist in the catalogue. The basic sounds below always exist. For anything else (a drum machine, a piano, a General MIDI instrument, a Rhodes, an 808), call search_sounds first and use a name exactly as it returns it. Never guess a sound name.
- Drum machines: s("bd sd hh").bank("RolandTR808") plays that machine's kit. Use only drums the search result lists for that bank.
- Keep every sound and bank already in the file unless the user asks to replace it.
- Never write samples(...), register(...), URLs, fetch, timers, imports, await or the DOM in the file. Songs that load samples from other websites must be rewritten with catalogue sounds.
- When the user asks for a tempo, use exactly that BPM. When they name an instrument, use the matching sound.

## Basic sounds
- Drums: bd, sd, hh, oh, cp, lt, cr, rd (kick, snare, closed hi-hat, open hi-hat, clap, low tom, crash, ride).
- Synths for note(...)/n(...): sine, triangle, square, sawtooth.
- Other samples: arpy, casio, bass, pluck, jazz, east, gtr, juno, moog, perc, tabla, stab, pad, space, noise.
