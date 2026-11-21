# Drums
Steps below are 16ths in a 4/4 bar (1–16). In mini-notation one bar is s("bd*4") for four quarters, or 16 steps in "[...]".
- Four-on-the-floor (house, techno, disco): kick on every beat (bd*4); clap or snare on beats 2 and 4 ("~ cp ~ cp"); open hats on the offbeats ("[~ oh]*4"); closed hats in 8ths or 16ths.
- Backbeat (rock, pop, hip-hop, boom-bap): kick on 1 and around 3 (often with a syncopated extra kick), snare on 2 and 4. Boom-bap: 85–95 BPM, swung hats, ghost snares. Half-time: snare only on beat 3.
- Breakbeats (amen-style, jungle, drum & bass at 160–175 BPM): syncopated kicks and snares, snare on 2 and 4 with ghost notes around it; chop and shuffle with "<...>" and ".ply()".
- Trap (130–150 BPM, felt in half time): sparse 808 kick, snare or clap on beat 3, hi-hat 8ths with 16th and 32nd rolls ("hh*8" with "[hh hh hh]" triplets or "hh*16" bursts).
- Dembow (reggaeton, ~95 BPM): kick on every beat, snare on the 3+3+2 figure "~ ~ ~ sd ~ ~ sd ~" in each half bar.
- UK garage and shuffle: two-step kick (1 and the "a" of 2), shuffled hats with swing.
- Funk: syncopated kick, snare on 2 and 4 with ghost notes, busy 16th hats with accents.
- Roles: kick anchors the pulse, snare or clap marks the backbeat, closed hats drive the subdivision, open hats lift the offbeat, percussion and toms add colour, crash marks section starts.
- Feel: accents and ghost notes with .velocity("1 .5 .8 .5") or .gain(); swing with .swingBy(1/3, 4) (16ths) or .swing(4); humanise a little with .velocity(perlin.range(.7, 1)).
- Variation: change something every 4 or 8 bars: a fill ("<[...] [...] [...] [fill]>"), a dropped kick, an open hat. Euclidean rhythms (bd(3,8), cp(5,8,2)) and polyrhythms (stacking "x*3" over "x*4") are good for percussion.
- Banks: pick a drum machine that suits the genre (808 for trap and hip-hop, 909 for house and techno, 707/606/LinnDrum for 80s and disco). Find it with search_sounds and use only its listed drums.
