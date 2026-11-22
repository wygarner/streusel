# @streusel/pattern-gen

Turns a `ConversionResult` (note events from the conversion worker) into readable Strudel code, and evaluates Strudel code headlessly for tests and the AI eval harness. Pure TypeScript, no server, no audio.

Product behaviour: [docs/product-docs/features/pattern-gen](../../docs/product-docs/features/pattern-gen/README.md).

## Entry points

| Import | What | Where it may run |
|---|---|---|
| `@streusel/pattern-gen` | `generatePattern(result) → { code, bpm, tempoSource }`, `PatternGenError`, `DRUM_SAMPLES`, `checkStandard(code, { kind })` | Browser (parent app) and Node. Never executes code |
| `@streusel/pattern-gen/headless` | `evaluateHeadless(code, { cycles }) → { cps, events }`, `HeadlessEvalError` | **Node only** (tests, CI, eval harness) |

### Headless trust boundary

`evaluateHeadless` registers the same function scope as the browser player (`@strudel/core`, `@strudel/mini`, `@strudel/tonal`), without audio. It runs arbitrary JavaScript in the current realm and registers Strudel's functions on `globalThis`. It must never be imported into the web app's parent bundle: in the browser, patterns run only inside the opaque-origin player (architecture.md § Running untrusted code). It never creates an `AudioContext`. `setcps`/`setcpm` are stubbed to record the tempo. Calls are serialized.

Strudel's visuals (`pianoroll`, `punchcard`, `scope`, `spectrum`, `spiral`, `pitchwheel` and their inline `_` forms) are no-op methods on `Pattern.prototype` that return the pattern unchanged, and `slider(v, …)` / `sliderWithID(id, v, …)` return `v`. So code that follows the code standard evaluates to the same events, and `@strudel/draw` is never imported in Node.

## Output

The output follows the [Streusel code standard](../../docs/product-docs/features/code-standard/README.md) (#68):

```js
// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(120/4)

// Drums: one part per line
const drums = {
  kick: s("<[bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~]!2>"),
  snare: s("<[~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~]!2>"),
}

// Bass
const bass = note("<[a1@8 e2@8]!2>").s("sawtooth")

// Mix: one line per instrument. Comment a line out to mute that instrument.
stack(
  stack(...Object.values(drums)).color("orange").gain(slider(0.8, 0, 1)),
  bass.color("dodgerblue").gain(slider(0.8, 0, 1)),
).pianoroll()
```

- One cycle = one 4/4 bar = 16 sixteenth-note cells. The fixed `@details` header comes first, then `setcpm(bpm/4)`.
- One named group per instrument, in the order `drums`, `bass`, `guitar`, `keys`, `other`. Stems map to instruments: `guitar` → `guitar` (until #66 splits rhythm from lead), `piano` → `keys`. Instruments with no notes are left out.
  - Drums are an object with one `hit: s(...)` field per non-empty hit type. Commenting out a field mutes that part; an empty object is silence. Map: kick `bd`, snare `sd`, hihat `hh`, openhat `oh`, clap `cp`, tom `lt`, crash `cr`, ride `rd`.
  - A pitched instrument is one `note(...)` value. Sharps, MIDI 60 = `c4`. Notes on the same cell form a chord `[c4,e4,g4]`. Sustains use `@n` cells. Default sounds (built-in synths, always available): bass `sawtooth`, guitar `square`, keys and other `triangle`.
- **Vocals are never rendered**: Streusel doesn't transcribe them (#66). Vocal notes in older results are dropped.
- The mix `stack(...)` has one line per instrument with its fixed colour (`INSTRUMENT_COLORS`) and a volume `slider(0.8, 0, 1)`. Each line ends with a comma, so commenting one out mutes that instrument and leaves valid code. The mix ends with `.pianoroll()`.
- Each bar is one element of `<…>`. A run of identical bars is written `bar!n`, and a fully silent bar is `~`. With more than 4 elements, the string becomes a multi-line backtick string, one element per line.
- An empty result produces the header, `setcpm(...)`, a comment, and `silence.pianoroll()`.

## Code standard check

`checkStandard(code, { kind: 'import' | 'create' })` returns `{ ok, failures: [{ code, detail }] }` for the [Streusel code standard](../../docs/product-docs/features/code-standard/README.md) (#68). Plan: [task brief E10](../../tasks/code-standard/task-brief.md). It reads text only and never evaluates, so it is browser-safe. Commented-out code is ignored.

| Failure | Rule |
|---|---|
| `header` | The leading comments include `@details …` |
| `tempo` | `setcpm(<bpm>/4)` |
| `instruments` | At least one instrument group named from `INSTRUMENTS` (`@streusel/shared`): `const drums = …`, a section field `drums: …`, or `play("drums")` |
| `mix` | At least one mix line with `.color(…)` |
| `color` | Each mix line's colour is its instrument's `INSTRUMENT_COLORS` entry |
| `pianoroll` | The code ends with `.pianoroll(…)` |
| `sliders` | `import` only: every mix line has a `slider(…)` |

`detail` names instruments and colours only, never a copy of the code. Every non-empty generated import passes `checkStandard(kind: 'import')` (tested per fixture). An empty one has no instruments to group or mix.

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

Fixtures in `fixtures/` are `ConversionResult`s with ±10 ms timing jitter. `__snapshots__/*.strudel.js` holds the generated code for review. Round-trip tests check that every input onset comes back within one 16th cell with the right pitch or sample, and that no extra events appear.
