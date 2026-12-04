# Structured imports real-recording check

**Status:** Passed (operator-reported, 2026-11-23). Three recordings were converted on a stack built from the rendering branch with the merged four-stem worker (#83). Current conversions emit drums, bass and `other` only; guitar and keys separation is out of scope (#81).

Before #66 is released, the operator runs three to five recordings they have the rights to convert and records one anonymous row per recording. Do not include filenames, titles, artists, audio, chord progressions, or other identifying musical content.

| Recording | Result | Sections useful? | Instruments useful? | Chords useful? | Anonymous notes |
|---|---|---|---|---|---|
| 1 | Pass | Yes | Yes | Yes | Operator-reported; no further notes |
| 2 | Pass | Yes | Yes | Yes | Operator-reported; no further notes |
| 3 | Pass | Yes | Yes | Yes | Operator-reported; no further notes |

Pass requires all recordings to complete, with the estimates useful enough to locate repeated sections, identify the main instrument roles, and edit the harmony. Any failure remains a release blocker and is routed back to product rather than tuned only against synthetic fixtures.
