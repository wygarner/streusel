# Playlist layout (arranged tracks)
Use this layout for a new arranged track: a song with sections or parts that enter and leave over several bars. Do not impose it on a short loop. Keep an existing file's layout unless the user asks you to restructure it.

After the header and tempo, write exactly these four `// MARK:` sections in this order:
The order is **PLAYLIST → LANES → CLIPS → ENGINE**.

1. `// MARK: PLAYLIST`: exactly one playlist object. Its first row is `section` when the song has named sections. Every other row is a lane. Each whitespace-separated step is one bar, every row has the same number of steps, and `-` is a rest. Use single spaces between steps so bar columns line up. Write every row in double quotes, never single quotes or backticks: rows are mini-notation, and the engine reads their steps.
2. `// MARK: LANES`: one entry per lane, `{ color, clips }`. The `section` row is not a lane. A lane may have `clips: {}` and stays silent.
3. `// MARK: CLIPS`: every named clip is a hoisted `function` declaration that returns a Strudel pattern. Never declare a named clip with `const`: LANES comes first and refers to these functions before this section.
4. `// MARK: ENGINE`: the fixed playlist engine and the one expression that plays the track.

Lane clip maps hold the functions themselves, written inline in the lane's entry, such as `clips: { x: drumGroove, t: drumFill }`. Never point `clips` at a separate variable (`clips: keysClips`).

**Clip letters are standard.** Every clip key is one of these letters, chosen by what the clip is for:

| Letter | Clip |
|---|---|
| `x` | base: the lane's main pattern |
| `v` | variation: a variation of the base |
| `e` | ease: a lighter, thinned-out version |
| `f` | fade: fading in or out |
| `b` | build: rising tension before a drop |
| `d` | drop: the full-energy version |
| `k` | break: a stripped-down breakdown |
| `t` | fill: a turnaround fill into the next section |

Use only the letters a lane needs, each for at most one clip in that lane. In a lane row, every step is `-` or one of that lane's letters: no bracket groups, operators or other words. A clip that lasts several bars starts with `arrange([n, …], …)`, and its row repeats its letter for exactly that many bars (`b b b b` for a four-bar build). The engine calls the selected function, `clips[cell]()`, to make its pattern. It iterates the lanes table, not the playlist object's keys, so it ignores `section` and safely ignores an empty lane. It groups consecutive copies of one letter into a run, plays each run from its clip's start, and adds a silent marker row for playback highlighting.

When editing a track that already uses this layout, preserve the four-section order, keep one playlist object, keep every row the same length, and keep named clips as functions. Keep the file's clip letters unless the user asks you to standardize them; new clips you add use the standard letters. Change only what the user asked for. Do not merge a multi-page playlist into this layout unless the user asks; when they do, merge the pages in order and make a `section` row from their section or page names.

Reference shape (adapt the lanes, clips, colours and music; keep the engine behavior):

```js
// MARK: PLAYLIST
const playlist = {
  section: "intro - - - drop - - -",
  drums:   "x x x x x x x x",
  bass:    "- - - - x x x d",
}

// MARK: LANES
const lanes = {
  drums: { color: "orange", clips: { x: drumGroove } },
  bass:  { color: "dodgerblue", clips: { x: bassLine, d: bassDrop } },
}

// MARK: CLIPS
function drumGroove() {
  return stack(s("bd*4"), s("~ sd ~ sd"), s("hh*8").gain(0.4))
}

function bassLine() {
  return note("a1*4").s("sawtooth")
}

function bassDrop() {
  return note("a1*8").s("sawtooth").lpf(1200)
}

// MARK: ENGINE
function playLane(row, lane, name) {
  const pattern = reify(row).slow(bars)
  const rest = String.fromCharCode(45)
  const cells = Array(bars).fill(rest)
  for (const hap of pattern.queryArc(0, bars)) {
    if (hap.hasOnset()) cells[Math.floor(hap.whole.begin.valueOf())] = hap.value
  }
  const runs = []
  for (const cell of cells) {
    const last = runs[runs.length - 1]
    if (last && last.cell === cell) last.bars++
    else runs.push({ cell, bars: 1 })
  }
  const music = arrange(...runs.map(({ cell, bars }) => {
    if (cell === rest) return [bars, silence]
    const clip = lane.clips[cell]
    if (!clip) throw new Error(`Lane ${name} has no clip "${cell}"`)
    return [bars, clip()]
  })).color(lane.color).label(name)
  return { music, marker: pattern }
}

const bars = Math.max(...Object.values(playlist).map(row => Number(row._steps)))
const played = Object.entries(lanes).flatMap(([name, lane]) =>
  playlist[name] ? [playLane(playlist[name], lane, name)] : []
)
const music = stack(...played.map(part => part.music))
const markers = stack(...played.map(part => part.marker)).s("sine").gain(0)

stack(music.pianoroll({ labels: 1 }), markers)
```
