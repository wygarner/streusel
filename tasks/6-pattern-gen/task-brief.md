---
title: Pattern generation from conversion results
type: new-feature
issue: 6
status: awaiting-plan-approval
---

# Task brief: Pattern generation from conversion results

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Pattern generation](../../docs/product-docs/features/pattern-gen/README.md)
- Issue: [#6](https://github.com/wygarner/streusel/issues/6)
- Contracts: [architecture.md § Conversion pipeline](../../docs/system-docs/engineering/architecture.md#conversion-pipeline), [job-queue.md § Contract](../../docs/system-docs/engineering/job-queue.md), `packages/shared/src/notes.ts`

## Summary

Add `packages/pattern-gen` (`@streusel/pattern-gen`): a pure TypeScript library that turns a `ConversionResult` into readable Strudel source, plus a headless evaluator that runs Strudel source and returns scheduled events without audio. Nothing in this task touches the API, worker, database, or web app. #7 consumes the generator. #8's eval harness consumes the evaluator.

## Subtasks (narrow → wide)

### 1. Package scaffold

- `packages/pattern-gen/package.json`: name `@streusel/pattern-gen`, `type: module`, `build`/`typecheck`/`test` scripts like `packages/shared`.
- Two entry points in `exports`, so a bundle can take the generator without the evaluator:
  - `.` → the generator (depends only on `@streusel/shared`).
  - `./headless` → the evaluator (depends on `@strudel/core`, `@strudel/mini`, `@strudel/transpiler`).
- Pin exact versions: `@strudel/core` / `@strudel/mini` / `@strudel/transpiler` `1.2.6` (all AGPL-3.0-or-later, which matches the repo's license).
- `tsconfig.json` / `tsconfig.build.json` extending `tsconfig.base.json`; `vitest` like the other packages.
- CI needs no change: the `ts` path filter already covers `packages/**`.

### 2. Generator (`src/generate.ts`, `src/tempo.ts`, `src/quantize.ts`, `src/render.ts`)

Public API:

```ts
export interface GeneratedPattern {
  code: string;
  bpm: number;
  tempoSource: 'result' | 'derived' | 'fallback';
}
export function generatePattern(result: ConversionResult): GeneratedPattern;
```

Input is a `ConversionResult` that has already been validated against the shared zod schema. `generatePattern` calls `ConversionResult.parse` again anyway, so a bad input throws one typed error (`PatternGenError`) instead of producing broken code. #7 shows that error as the recoverable pattern-generation failure.

**Tempo**
- `result.tempoBpm` when non-null → `tempoSource: 'result'`.
- Otherwise derive from the onsets: take inter-onset intervals between distinct onsets (across all stems), keep those in 0.1–2 s, build a histogram of candidate BPMs folded into 70–180 BPM, and choose the peak. Derive only when there are at least 8 distinct onsets and the peak bin holds at least 25% of the intervals → `'derived'`.
- Otherwise 120 BPM → `'fallback'`.
- Round to 2 decimal places. Emit `setcps(<bpm>/60/4)` as the first line, so one cycle = one 4/4 bar = 16 grid cells.

**Quantize**
- Cell length = `60 / bpm / 4` seconds. Cell index = `Math.round(startSec / cell)`. Bar = `floor(index / 16)`. Step = `index % 16`.
- The bar count is `ceil(durationSec / (16 * cell))`, at least 1, so trailing silence is kept and the loop length matches the audio.
- Pitched duration in cells = `max(1, round((endSec - startSec) / cell))`, cut short at the next onset in the same stem and at the end of the bar (notes do not tie across bars in v1).
- Velocity is not rendered in v1. The product doc only requires onsets and pitches; adding `.velocity()` patterns would double the line count. Recorded as a known limitation in the package README.

**Render**
- Layout:

  ```js
  setcps(120/60/4)

  stack(
    // drums
    s("<[bd ~ ~ ~ bd ~ ~ ~ …] …>"),
    s("<[~ ~ ~ ~ sd ~ ~ ~ …] …>"),
    // bass
    note("<[c2@2 ~ g1 …] …>").s("sawtooth"),
    // vocals
    …
    // other
    …
  )
  ```

  One comment header per stem, in the order `drums, bass, vocals, other` (the `STEMS` order from `@streusel/shared`). Each pattern is on its own line and ends with a trailing comma, so commenting out any single line or whole block leaves valid code. A stem with no events is left out. With no events at all, the output is `setcps(...)` plus `silence` and a comment saying the conversion found no notes. This is valid, silent, editable code.
- Drums: one `s(...)` line per **non-empty** hit type, in `DRUM_HITS` order. Sample map (Strudel default bank names): `kick→bd, snare→sd, hihat→hh, openhat→oh, clap→cp, tom→lt, crash→cr, ride→rd`. Put the map in `src/drums.ts` and type it as `Record<DrumHit, string>`, so a new `DrumHit` fails the typecheck until it is mapped.
- Pitched: one `note(...)` line per stem. Note names are lowercase with sharps and octave (`c#3`; MIDI 60 = `c4`, Strudel's convention). Notes that share a quantized onset render as a chord `[c3,e3,g3]`, with the chord's length = the longest member. Sustains use `@n`. Default sounds: bass `.s("sawtooth")`, vocals and other `.s("triangle")`. The user can change them.
- Bars: each line is `"<bar1 bar2 …>"`, one `[...]` sequence of 16 cells per bar. A run of identical consecutive bars is written `[...]!n`. This is the only compression in v1. It applies only to complete identical bars, so it is equivalent by construction, and subtask 4's tests prove that.
- Wrap long lines at bar boundaries (one bar per source line inside the `<…>` when a line has more than 4 bars) so a diff of the generated code stays readable.

### 3. Headless evaluator (`src/headless.ts`, exported from `./headless`)

```ts
export interface HeadlessEvent { cycleStart: number; cycleEnd: number; value: Record<string, unknown> }
export interface HeadlessResult { cps: number | null; events: HeadlessEvent[] }
export async function evaluateHeadless(code: string, opts: { cycles: number }): Promise<HeadlessResult>;
```

- Transpile with `@strudel/transpiler` and evaluate with `@strudel/core`'s `evaluate`, with `@strudel/mini` registered. Never import `@strudel/webaudio` or `superdough`. No `AudioContext` is created, and a test asserts `globalThis.AudioContext` is never touched.
- Capture `setcps` with a local stub that records the value instead of driving a scheduler. Return it as `cps`.
- Query `pattern.queryArc(0, cycles)` and return onsets only (`hap.hasOnset()`), sorted by start time.
- Errors (parse or runtime) are rethrown as `HeadlessEvalError` with the original message. The function never logs.
- **Trust boundary:** this function runs arbitrary code in the current JS realm. It is for Node/CI (tests, #8's eval harness) only. It must never be imported by the web app's parent bundle (#7 enforces this with a lint rule). State this in the module's doc comment and in the package README.

### 4. Tests and fixtures

- `packages/pattern-gen/fixtures/*.json`: hand-written `ConversionResult`s that each pass `ConversionResult.parse`. At least: `drums-basic` (kick/snare/hihat at 120 BPM), `drums-all-hits` (all eight hit types), `bass-line`, `chords`, `repeated-bars` (8 bars, with runs of identical bars), `missing-tempo` (tempoBpm null, steady 100 BPM onsets → derived), `sparse-no-tempo` (3 onsets → fallback 120), `empty`, `multi-stem` (all four stems).
- `src/generate.test.ts`:
  - Snapshot the generated code for every fixture (`toMatchFileSnapshot` into `__snapshots__/<fixture>.strudel.js`, so each review sees real source).
  - Round trip for every fixture: `generatePattern` → `evaluateHeadless(code, { cycles: barCount })` → every input onset matches an event within ± one cell (convert seconds ↔ cycles at the generated bpm), with the matching pitch (`note` name → MIDI) or drum sample. Chords keep every member. No extra events.
  - Drum lines use only the eight mapped sample names.
  - `repeated-bars`: the compressed output and an uncompressed render (an internal `{ compress: false }` option used only by tests) produce identical event lists over all bars.
  - Commenting out each stem block and each individual line still evaluates.
  - `missing-tempo` → `tempoSource: 'derived'`, bpm within ±2 of 100. `sparse-no-tempo` → `'fallback'`, 120. `empty` → evaluates to zero events.
  - Invalid input → `PatternGenError`.
- `src/headless.test.ts`: cps capture, event query over N cycles, error wrapping, no `AudioContext` access.
- Commands: `pnpm --filter @streusel/pattern-gen test`, `pnpm --filter @streusel/pattern-gen typecheck`, `pnpm lint`.

### 5. Docs

- `packages/pattern-gen/README.md`: API, output layout, drum map, tempo rules, known limitations (velocity dropped, no cross-bar ties), and the headless trust boundary.
- `architecture.md` § Conversion pipeline: link the package README. No principle changes.

## Files likely to change

`packages/pattern-gen/**` (new), `pnpm-lock.yaml`, `docs/system-docs/engineering/architecture.md` (one link).

## Contracts that must not change

- `@streusel/shared` types and the generated `conversion-result.schema.json`. This task reads `ConversionResult` and must not edit it.
- No API, worker, queue, or migration changes.
- Generated code is untrusted. Nothing here runs it in a browser; #7's sandboxed player does that.

## Success criteria

Product doc acceptance criteria 1–6, shown by the tests above: snapshots for every fixture category, green round trips within ± one 16th cell, the drum map limited to the eight names, compressed = expanded, the evaluator exported from `./headless` with no audio, and valid silent output for empty input.

## Database migration

None.

## Logging and alerting

None. This is a pure library with no logger. Errors are thrown as typed errors (`PatternGenError`, `HeadlessEvalError`) for the caller to handle. The library never logs input events, code, or filenames (it never sees filenames).

## Branches and PRs

| Purpose | Branch | PR target | Status |
|---|---|---|---|
| Task brief (this doc) | `docs/6-pattern-gen-task-brief` | `develop` | Open, awaiting approval |
| Implementation | `new-feature/6-pattern-gen` (re-cut from `develop`: the product-brief branch of the same name is already merged) | `develop`, `Closes #6` | Not started |
