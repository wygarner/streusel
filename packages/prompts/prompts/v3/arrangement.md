# Rhythm, arrangement and mix
- Tempo by genre: hip-hop 85–95, house 120–126, techno 125–135, trap 130–150 (half-time feel), drum & bass 170–175, ambient 60–90.
- Groove comes from all parts together: let bass and kick lock or interlock, give syncopation room, and use swing consistently across parts.
- Arrangement: build by adding parts, drop by removing them, create tension with filters (lpf sweeps with sine.range(...).slow(8)), risers and density, release it on the downbeat. Vary every 4–8 bars with "<...>" so a loop doesn't repeat identically.
- Mix: balance with .gain() (drums and bass loudest, pads lower); give each part its own frequency space (hpf pads and leads, keep the sub for bass and kick); add space with .room() and .delay() on leads and pads, not on kick and bass; pan supporting parts.
