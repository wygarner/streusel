# @streusel/pattern-gen

Turns a `ConversionResult` (note events from the conversion worker) into readable Strudel code, and evaluates Strudel code headlessly for tests and the AI eval harness. Pure TypeScript, no server, no audio.

Product behaviour: [docs/product-docs/features/pattern-gen](../../docs/product-docs/features/pattern-gen/README.md).

## Entry points

| Import | What | Where it may run |
|---|---|---|
| `@streusel/pattern-gen` | `generatePattern(result) → { code, bpm, tempoSource }`, `PatternGenError`, `DRUM_SAMPLES`, `checkStandard(code, { kind, labels? })`, and the [Keys](#keys-virtual-keyboard-100) music logic | Browser (parent app) and Node. Never executes code |
| `@streusel/pattern-gen/headless` | `evaluateHeadless(code, { cycles }) → { cps, events }`, `HeadlessEvalError` | **Node only** (tests, CI, eval harness) |

### Headless trust boundary

`evaluateHeadless` registers the same function scope as the browser player (`@strudel/core`, `@strudel/mini`, `@strudel/tonal`), without audio. It runs arbitrary JavaScript in the current realm and registers Strudel's functions on `globalThis`. It must never be imported into the web app's parent bundle: in the browser, patterns run only inside the opaque-origin player (architecture.md § Running untrusted code). It never creates an `AudioContext`. `setcps`/`setcpm` are stubbed to record the tempo. Calls are serialized.

Strudel's visuals (`pianoroll`, `punchcard`, `scope`, `spectrum`, `spiral`, `pitchwheel` and their inline `_` forms) are no-op methods on `Pattern.prototype` that return the pattern unchanged, and `slider(v, …)` / `sliderWithID(id, v, …)` return `v`. So code that follows the code standard evaluates to the same events, and `@strudel/draw` is never imported in Node.

## Output

The output follows the [Streusel code standard](../../docs/product-docs/features/code-standard/README.md) (#68):

```js
// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(120/4)

// Section A
const A = {
  drums: {
    kick: s("<[bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~]!2>"),
    snare: s("<[~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~]!2>"),
  },
  bass: note("<[a1@8 e2@8]!2>").s("sawtooth"),
  // Chords: Am, F
  rhythmGuitar: chord("<[Am@8 F@8]!2>").voicing().s("square"),
}

// Section B
const B = {
  drums: {
    kick: s("<[bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~]!2>"),
  },
  bass: note("<[f1@8 g1@8]!2>").s("sawtooth"),
  // Chords: F, G
  rhythmGuitar: chord("<[F@8 G@8]!2>").voicing().s("square"),
}

// Arrangement: section, length in bars. To hear one section alone, replace song with [[bars, A]].
const song = [[2, A], [2, B], [2, A]]
const group = (g) => g === undefined ? silence : Object.getPrototypeOf(g) === Object.prototype ? stack(...Object.values(g)) : g
const play = (part) => arrange(...song.map(([bars, section]) => [bars, group(part(section))]))

// Mix: one line per instrument. Comment a line out to mute it everywhere.
stack(
  play((section) => section.drums).color("orange").gain(slider(0.8, 0, 1)),
  play((section) => section.bass).color("dodgerblue").gain(slider(0.8, 0, 1)),
  play((section) => section.rhythmGuitar).color("limegreen").gain(slider(0.8, 0, 1)),
).pianoroll()
```

- One cycle = one 4/4 bar = 16 sixteenth-note cells. The fixed `@details` header comes first, then `setcpm(bpm/4)`.
- Each distinct section is written once as `A`, `B`, `C`… in order of first appearance. The readable `song` list plays occurrences in order; a repeat differing in more than 25% of its bars becomes `B2`, `B3` and so on. A detected pickup occupies the partial bar before the first downbeat.
- Each section lists only the instruments present, in the order `drums`, `bass`, `rhythmGuitar`, `leadGuitar`/`guitar`, `keys`, `other`. Piano maps to keys. Guitar is split into chordal attacks and a high single-note line only when both roles are confident; otherwise it stays `guitar`. The current four-stem worker emits only drums, bass and other, so `rhythmGuitar`, `leadGuitar`, `guitar` and `keys` (as in the example above) appear only for stored or future results that carry guitar or piano notes (#81).
  - Drums are an object with one `hit: s(...)` field per non-empty hit type. Commenting out a field mutes that part; an empty object is silence. Map: kick `bd`, snare `sd`, hihat `hh`, openhat `oh`, clap `cp`, tom `lt`, crash `cr`, ride `rd`.
  - Bass, lead and fallback parts use `note(...)`; sharps and durations retain the previous 16th-grid rules. Chordal guitar, keys and other use supported chord names (major, minor, 7, maj7, m7, sus2, sus4, dim, aug and slash bass). Readable attacks use a separate `.struct(...)` rhythm; sustained, overly dense or off-grid material holds each chord. An unnameable part falls back to its notes.
- Strudel 1.2.6 cannot voice slash syntax directly. The readable `// Chords:` catalogue retains the slash name, the playable chord uses its root name, and the separately rendered bass part supplies the inversion.
- **Vocals are never rendered**: Streusel doesn't transcribe them (#66). Vocal notes in older results are dropped.
- The short `group`/`play` helper turns missing section parts into silence and restarts every repeated section at bar 1. The mix has one line per song-wide instrument with its fixed colour and volume slider; commenting it out mutes that instrument everywhere.
- Each bar is one element of `<…>`. A run of identical bars is written `bar!n`, and a fully silent bar is `~`. With more than 4 elements, the string becomes a multi-line backtick string, one element per line.
- An empty result produces the header, `setcpm(...)`, a comment, and `silence.pianoroll()`.

## Code standard check

`checkStandard(code, { kind: 'import' | 'create' })` returns `{ ok, failures: [{ code, detail }] }` for the [Streusel code standard](../../docs/product-docs/features/code-standard/README.md) (#68). Plan: [task brief E10](../../tasks/code-standard/task-brief.md). It reads text only and never evaluates, so it is browser-safe. Commented-out code is ignored. With `labels: true` (the Create agent from prompt v5, #84), every mix line also needs a non-empty `.label("…")` and the piano roll `{ labels: 1 }`, reported as `label`. Imports never pass it.

| Failure | Rule |
|---|---|
| `header` | The leading comments include `@details …` |
| `tempo` | `setcpm(<bpm>/4)` |
| `instruments` | At least one instrument group named from `INSTRUMENTS` (`@streusel/shared`): a top-level constant or a section field such as `drums: …` |
| `mix` | At least one mix line with `.color(…)` |
| `color` | Each mix line's colour is its instrument's `INSTRUMENT_COLORS` entry |
| `pianoroll` | The code ends with `.pianoroll(…)` |
| `sliders` | `import` only: every mix line has a `slider(…)` |
| `label` | `labels: true` only: every mix line has a non-empty `.label("…")`, and the piano roll passes `labels: 1` |

`detail` names instruments and colours only, never a copy of the code. Every non-empty generated import passes `checkStandard(kind: 'import')` (tested per fixture). An empty one has no instruments to group or mix.

## Keys (virtual keyboard, #100)

`src/keys/` holds the pure music logic for Create's Keys drawer. The web app and the sandboxed player import it from the main entry. It never executes code.

| Module | What |
|---|---|
| `scales.ts` | 13 scales (`SCALES`, `SCALE_IDS`), 12 roots (`ROOTS`, one spelling each), `scalePitchClasses`, `inScale`, display spelling (`spellScale`, `pitchName`, `describeScale`), `noteName(midi, root, scale)` (e.g. `bb3`, with the letter's octave, so `e#4` is MIDI 65), and `strudelScaleName` (`D:harmonic:minor`) |
| `chords.ts` | `diatonicChord(midi, root, scale, 'triad' \| 'seventh') → { notes, symbol, numeral, degree }` or `null` outside the scale. `supportsChords(scale)` is true only for seven-note scales: pentatonic, blues and chromatic have no chord mode |
| `quantize.ts` | `quantizeTake(events, { bpm, bars, grid, startAt, endAt })`. Events are key presses and releases in epoch ms, never audio times. Onsets round to the nearest step (up to half a step early counts as the downbeat), same-step onsets stack, lengths round to whole steps (at least 1) and are cut at the next onset or the end. Grids: `1/4`, `1/8`, `1/16`, `1/8t` (12 per bar), `1/16t` (24 per bar); 4/4 only |
| `take-code.ts` | `takeCode(take, { sound, bpm, root, scale })`: a `// Keys: …` comment, then `note("…").s("<sound>")` with one bar per cycle, `~` rests, `@n` lengths and `[a, b, c]` stacks (a shorter note in a stack becomes `a@2 ~@2` inside it). Multi-bar takes use `<[bar] [bar] …>`. If a note is held across a bar line, the whole take is one sequence with `.slow(bars)` instead, so that note stays one note. Returns `null` for a take with no notes, and throws for a sound name outside the player protocol's `SoundName` rule |
| `tempo.ts` | `statedBpm(code)`: the BPM in a top-level `setcpm(<n>/4)`, read as text (comments stripped), or `null` |

Tests in `keys.test.ts` cover the following against Strudel itself (headless):
- every root × scale matches `scale()`;
- every spelled note reads back as the same MIDI note;
- inserted takes produce exactly the snapped events, including chords, triplets, 8 bars and a note held across a bar line.

## Tempo

1. `result.tempoBpm` when present (`tempoSource: 'result'`).
2. Otherwise derived from intervals between distinct onsets (0.1–2 s), each folded into one octave (80–160 BPM). The densest ±1.5 BPM neighbourhood wins. Requires at least 8 distinct onsets and a peak holding at least 25% of the intervals (`'derived'`).
3. Otherwise 120 BPM (`'fallback'`).

Rounded to 2 decimal places. A derived tempo may land on half or double the "felt" tempo, but the code still plays every event in the right place.

## Known limitations (v1)

- Velocity is not rendered. The product contract covers onsets and pitches only, and gain patterns would double the line count.
- Notes don't tie across bar lines, and a note is cut short at the next onset in its stem.
- Quantization moves every onset to the nearest 16th. Triplets and swing are flattened.

## Strudel in Node

`@strudel/core` 1.2.6 imports `@kabelsalat/web`, whose `main` is a browser IIFE with no ESM exports. Bundlers read its `module` field, but Node does not. `patches/@kabelsalat__web@0.4.1.patch` (applied by `pnpm install`) adds an `exports` map pointing Node at the ESM build. Drop the patch when upstream fixes it.

## Tests

```sh
pnpm --filter @streusel/pattern-gen test         # snapshots + round trips
pnpm --filter @streusel/pattern-gen exec vitest run -u   # accept intended output changes
```

Fixtures and deterministic builders use `ConversionResult`s with ±10 ms timing jitter. `__snapshots__/*.strudel.js` holds generated code for review. Tests cover section order and restart, variants, guitar roles, chord qualities and slash bass, readable/sustained/unreadable strums, muting, vocal removal, note/drum round trips and fallbacks.
