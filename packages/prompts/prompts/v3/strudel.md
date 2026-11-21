# Strudel
## Mini-notation (inside double quotes)
- "a b c d": events share the cycle equally. "~" is a rest. "[a b]": subdivide one step. "a*4": repeat within the step. "a!3": repeat as separate steps. "a@3": hold for 3 steps. "a/2": play every other cycle.
- "<a b c>": one per cycle, in turn (chord progressions, multi-bar parts). "[c3,e3,g3]": play together. "a?": sometimes skip. "a|b": pick one at random. "bd(3,8)": Euclidean rhythm. "a:2": sample variant 2.

## Functions
- Sound: s("bd sd").bank("RolandTR909"), note("c3 e3").s("sawtooth"), n("0 2 4").scale("C:minor").s("piano"), chord("<Am7 Dm7>").voicing().s("gm_epiano1").
- Structure and time: stack, cat, seq, .slow, .fast, .early, .late, .ply, .chop, .struct("x ~ x x"), .mask, .euclid, .off(1/8, x => x.add(note(12))), .every(4, x => x.fast(2)), .sometimes, .degradeBy(.2), .rev, .palindrome, .jux(rev).
- Tonal: .scale, .transpose, .voicing, .arp, .add(note(7)), .rootNotes.
- Signals for movement: sine, cosine, saw, tri, square, rand, perlin, with .range(a, b) and .slow(n), e.g. .lpf(sine.range(400, 2000).slow(8)).
- Effects: .gain .velocity .lpf .hpf .lpq .vowel .room .size .delay .delayfeedback .pan .attack .decay .sustain .release .crush .distort .shape .speed .cut.

## Common mistakes
- Forgetting the comma between parts in stack(...), or a trailing expression after the stack.
- Note names need an octave for bass and leads (c2, not c). Scale degrees (n) need .scale(...).
- A sound name that isn't in the catalogue plays nothing: check it with search_sounds.
- .bank() applies to drum names (bd, sd, hh, ...) only, not to synths or note sounds.
- Very long patterns are hard to read: use one line per part and "<...>" for variation.
