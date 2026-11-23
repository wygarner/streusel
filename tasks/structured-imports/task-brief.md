---
title: Structured imports — chord names, song sections and instrument parts
type: enhancement
issue: 66
status: implementation-in-progress
---

# Task brief: Structured imports

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Structured imports](../../docs/product-docs/features/structured-imports/README.md). The plan meets all 13 acceptance criteria.
- Issue: [#66](https://github.com/wygarner/streusel/issues/66) (`enhancement`, open)
- Product and plan PR: [#67](https://github.com/wygarner/streusel/pull/67) into `develop`. It links #66 without closing it.
- **Depends on:** [#68 Streusel code standard](../code-standard/task-brief.md). PR 3 below renders through #68's E2/E3 form and starts only after #68's PR 3 (`enhancement/68-pattern-gen-standard`) has merged.
- System contracts:
  - [architecture.md](../../docs/system-docs/engineering/architecture.md): conversion pipeline (the worker returns note events, not code), no audio retention, observability, untrusted code;
  - [stack.md](../../docs/system-docs/engineering/stack.md): conversion models row, licences, offline weights, branch model;
  - [job-queue.md](../../docs/system-docs/engineering/job-queue.md): lifecycle, `stage` CHECK constraint, result validation against the generated JSON Schema, upload deletion;
  - [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md): unchanged (no new variables);
  - [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md): unchanged by this task.
- Package contracts:
  - `packages/shared/src/notes.ts`, `jobs.ts` and `schema/conversion-result.schema.json`;
  - [packages/pattern-gen/README.md](../../packages/pattern-gen/README.md);
  - `workers/convert/src/streusel_convert/ml.py` and `contract.py`;
  - [workers/convert/tests/README.md](../../workers/convert/tests/README.md).

## Outcome

New imports are laid out as lettered sections played by an arrangement. Current worker results contain `drums`, `bass`, and neutrally labelled `other`; the additive contract and renderer remain forward-compatible with `guitar` and `piano`. Chordal material is written as chord names played in the original strum rhythm where it can be read. There is no vocal part. The upload flow, limits, progress, auto-save, naming and audio deletion are unchanged.

## Engineering decisions

| # | Decision | Reason |
|---|---|---|
| E1 | **Split of work.** The **worker** does what needs audio: four-stem separation, skipping vocal transcription, section boundaries with repeat groups, and the first downbeat. **pattern-gen** (pure TS, browser and CI) does everything derivable from note events: chord naming, strum rhythm, section letters and variants, and rendering. It also safely handles future guitar/piano results. | This keeps architecture.md's rule that the worker returns note events, not code. Most musical logic stays unit-testable with JSON fixtures and needs no ML image. |
| E2 | **Keep separation model `htdemucs`** (Demucs 4.1.0). The attempted `htdemucs_6s` four-minute CPU benchmark was stopped after more than 780 seconds while still separating, versus the 151-second end-to-end baseline and 226.5-second stop threshold. #81 owns further profiling, alternative models and optional GPU investigation. | Current conversions remain CPU-capable and keep the existing checkpoint/setup path. Mixed guitar, keys and pads remain honestly labelled `other`; the worker does not make low-confidence instrument claims. |
| E3 | **Vocals.** The worker still separates vocals, so they don't bleed into other stems, but **never transcribes them**. No `vocals` notes are emitted. pattern-gen ignores any `vocals` notes in older results. | Product decision: no vocal transcription. |
| E4 | **`ConversionResult` contract (additive and backward compatible).** `PitchedNoteEvent.stem` becomes `['bass','vocals','other','guitar','piano']`; `vocals` is kept so results stored before the upgrade still validate. New optional fields: `downbeatSec: number ≥ 0 | null`, and `sections: [{ startSec, endSec, group }]` (at most 64 items, `group` an integer 0–25, ordered, non-overlapping, `endSec > startSec`). The JSON Schema is regenerated. `STEMS` in `jobs.ts` adds `guitar` and `piano`. | Old in-flight results and the new worker both validate during a rollout, in either order. There is no version field: absent `sections` means one section. |
| E5 | **Stage.** Structure analysis runs inside the existing `transcribing` stage. **No new stage.** | `jobs.stage` has a CHECK constraint (`0001_jobs.ts`), so a new stage would need a migration. The cold isolated pass measured 24.3% of the historical job and the warm pass 7.5%; #82 tracks reducing cold initialization or adding a forward-compatible stage. |
| E6 | **Section detection (worker).** `detect_structure(mix, sr, tempo, drum_hits)` in a new `structure.py`. It uses librosa beat tracking, with the downbeat phase chosen by the kick-onset strength on beat 1 (4/4 assumed). It computes bar-synchronous chroma and MFCC features, a self-similarity novelty curve with boundaries snapped to bars and a minimum of 4 bars per section, and segment clustering into repeat groups by mean feature similarity. On an exception or fewer than 8 bars, it returns one section spanning the track, and the job still succeeds. | AC 1 and 10. Section detection is the only analysis that needs the audio itself. |
| E7 | **Instrument mapping (pattern-gen).** Current results map `bass` → `bass`, `other` → `other`, and `drums` → the drums object. Additive `piano` → `keys` and `guitar` → E8 remain supported for stored or future results but are not emitted by this worker. | Fixed names with a neutral fallback; no guessing from the mixed `other` stem. |
| E8 | **Forward-compatible rhythm/lead split (pattern-gen `structure/roles.ts`).** If a future or stored result contains guitar notes, deterministic onset/register rules can split confident rhythm and lead roles; ambiguous material stays `guitar`. | Keeps the additive PR 1 contract useful without claiming that current conversions perform guitar separation. #81 owns the upstream separation path. |
| E9 | **Chord naming (`structure/chords.ts`).** Chordal parts are `rhythmGuitar`, `keys`, and `other` when it is mostly chordal by the E8 test. They are split into windows at strum clusters, merged while the pitch-class set is stable. Each window is scored against the templates for major, minor, 7, maj7, m7, sus2, sus4, dim and aug over 12 roots, weighted by duration. The slash bass is the lowest `bass` note in the window when it isn't the root. A window below the confidence threshold (best score < 0.6 of the window's pitch-class weight) keeps its notes. | AC 5, with the notes fallback for AC 10. |
| E10 | **Strum rhythm (`structure/strums.ts`).** Strum onsets are the chordal clusters quantized to the 16th grid. Each bar renders as chord names plus a rhythm (`chord("<…>").voicing().struct("x ~ x x …")` or equivalent). A run of identical rhythms is written once (`!n`). The fallback to harmonic rhythm (chords held with `@n`) applies when a bar has onsets off the grid by more than ¼ cell in more than 25% of cases, or more than 12 onsets. | AC 6: keep the strum rhythm where possible. |
| E11 | **Section letters and variants (`structure/sections.ts`).** With `downbeatSec`, the grid's bar 0 starts at the first downbeat. A pickup before it becomes a partial first bar of the first section. Each repeat group gets a letter in order of first appearance. If an occurrence's rendered bars differ from the group's first occurrence in more than 25% of bars, it gets a variant name (`B2`). Rendering follows #68 E3 (section objects, the `song` list, `play()` mix lines, colours, volume sliders, `.pianoroll()`). | AC 1, 2, 8 and 11. |
| E12 | **The estimates comment** is #68's import header (`@details … Sections, instruments and chords are estimates.`). No filename, title or artist ever appears. | Product privacy rule. |

## Ordered subtasks (narrow → wide)

### PR 1: contract (`enhancement/66-contract`)

1. `packages/shared/src/notes.ts` and `jobs.ts`: E4. Regenerate the schema with `pnpm schema`. Add shared tests for v1 and new-shape results and for bounds on `sections`.
2. `packages/pattern-gen`: accept the new stems and ignore `vocals`. Until PR 3, render `guitar` and `piano` as extra pitched blocks in whatever output form is on `develop` (today's stem blocks, or #68's form once its PR 3 has merged). Add fixtures for the new stems.
3. `workers/convert/tests/test_contract.py`: validate new-shape and v1 results against the regenerated schema.

### PR 2: worker (`enhancement/66-worker-structure`)

1. `ml.py`: keep `htdemucs`; set `PITCHED_STEMS = ("bass", "other")` so vocals are separated but never transcribed. Do not change the required checkpoint.
2. `structure.py` (new): E6, with `downbeatSec` and `sections` added to the result. A failure falls back to one section (logged per the table below).
3. Tests:
   - `tests/fixtures.py` gets `synth_form()`: a synthesized 120 BPM track with form A B C B C D C E, 8 bars each, distinct progressions and drum density per section;
   - `test_structure.py` runs `detect_structure` on the mix directly, without Demucs, and checks boundaries within one bar, matching groups, the fallback, and short clips;
   - `test_ml.py` (ML target) runs end to end with no `vocals` notes and only the current worker stems emitted.
4. Measure the 4-minute benchmark (stack.md method). Record runtime, image size and the structure-analysis share in the PR and in stack.md. Record the rejected `htdemucs_6s` lower bound and link #81.

### PR 3: rendering (`enhancement/66-pattern-gen-structure`)

Starts after #68 PR 3 has merged.

1. `packages/pattern-gen/src/structure/{roles,chords,strums,sections}.ts` (E8–E11) and `render.ts` and `generate.ts` integration.
2. Fixtures (synthetic `ConversionResult`s with ±10 ms jitter):
   - known form;
   - known progressions, including slash chords and sevenths;
   - known strum patterns;
   - sustained chords;
   - an unreadable rhythm;
   - rhythm plus lead guitar;
   - a single guitar role;
   - a vocals-only v1 result;
   - a clip with no structure;
   - empty.
3. Tests:
   - AC 1–3, 5–7, 9 and 10 by headless evaluation and event comparison;
   - chord root and quality on at least 90% of bars;
   - strum onsets within one cell on at least 90%, with no extra strums;
   - muting (every field and mix line commented out still evaluates);
   - `checkStandard(kind:'import')`;
   - AC 11 line count, compared with the pre-change snapshot for the same fixture.
4. Real-recording check (AC 13): the operator runs three to five of their own recordings locally and records pass or fail notes in `tasks/structured-imports/real-recordings.md`, with no filenames, titles or audio.
5. Docs: the pattern-gen README, the architecture.md pipeline diagram (stems list, structure step), and the product doc status. The final ready-to-merge PR **closes #66** only after PR 2 and AC 13 pass; while those are pending, rendering PR #80 remains a draft with `Refs #66`.

No web change is expected. Imports already call `generatePattern` (`apps/web/src/features/convert/useConversion.ts`). If the bundle grows noticeably, record it.

## Preserved contracts and privacy promises

- **Upload deletion:** the worker deletes the upload in `finally` and both one-hour sweeps run unchanged. Structure analysis works on in-memory arrays inside the job and writes nothing to disk except the existing temporary stem WAVs in `TemporaryDirectory`.
- **Queue lifecycle, leases and heartbeats** are unchanged. Analysis runs within the heartbeat-protected job. Check that the 4-minute job stays well inside the lease cadence.
- **Result validation:** the worker validates results against the regenerated schema before `complete`. A schema failure is still `worker_failed`.
- **No AI and no network:** weights come from the image and `HF_HUB_OFFLINE=1` stays.
- **Existing imports** are never rewritten (they are code files). Old job results still validate and render.
- **Sandbox:** imports remain untrusted code that runs only in the player.

## Success criteria

- Product doc acceptance criteria 1–13 are met. AC 13 is a recorded manual check.
- Worker image builds for `linux/amd64` and `linux/arm64`.
- The runtime change versus the current 151 s benchmark is recorded. If it is more than 50% slower, stop and route the trade-off to `/product` before merging PR 2.

## Test plan and commands

GitHub Actions is unavailable because of billing. **Each PR must include local output** from these commands in place of green CI.

```sh
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck
pnpm --filter @streusel/shared test && pnpm schema && git diff --exit-code packages/shared/schema
pnpm --filter @streusel/pattern-gen test
pnpm --filter @streusel/web test                       # PR 1/3: conversion flow still renders and saves
# Worker, db tests (contract, queue, deletion):
docker compose -f deploy/compose.dev.yml up -d && pnpm --filter @streusel/api migrate
(cd workers/convert && uv run ruff check . && uv run pytest)
# Worker, ML tests (Linux image; structure, separation, end to end):
docker build -f workers/convert/Dockerfile --target test -t streusel-worker-test . && docker run --rm streusel-worker-test
# Release-path check after PR 2:
docker compose build worker && EXPECT_RELEASE=<sha> pnpm smoke
```

## Database migration plan

**No migration.** `result` is jsonb, and the new fields are optional within it. `stage` values are unchanged (E5), so the CHECK constraint stands. Rollout in either order is safe: an old worker writes v1-shape results that the new pattern-gen renders, and the new worker writes results that pass the regenerated schema. The schema ships with the worker image, in the same PR as any code that emits the new fields.

## Logging and alerting

| Failure/outcome | Where handled | User sees | Safe log fields |
|---|---|---|---|
| Structure analysis throws, or the clip is too short | `structure.py`, caught in `convert()` | One-section import, job succeeds | `{ job_id, stage: 'transcribing', event: 'structure_fallback' }` at info. Never section counts, chords or features |
| Required `htdemucs` weights missing or failing to load | Worker startup and model readiness | Job fails `worker_failed` (existing path) | Existing worker failure log: job_id, stage, status, error code |
| Result fails the schema | `contract.py` (existing) | `worker_failed` | Existing |
| Chord, strum or role fallback in pattern-gen | Browser, `structure/*.ts` | Notes or held chords in the code | None. No logging of musical content |

No new containment switch. Alerting: none (stack.md).

## Branches and PRs

| # | Branch | Into | Scope | Issue linkage | Status |
|---|---|---|---|---|---|
| Product + plan | `enhancement/66-structured-imports-product-brief` | `develop` | Product doc, product brief, this task brief | PR [#67](https://github.com/wygarner/streusel/pull/67), `Refs #66` | merged |
| 1 | `enhancement/66-contract` | `develop` | Shared schema, JSON Schema, pattern-gen stem acceptance, contract tests (and the matching section checks in `contract.py`) | PR [#75](https://github.com/wygarner/streusel/pull/75), `Refs #66`; independent of #68 | merged |
| 2 | `enhancement/66-worker-structure` | `develop` | Four-stem worker with no vocal transcription, structure analysis, worker tests, stack.md and benchmark | PR [#83](https://github.com/wygarner/streusel/pull/83), `Refs #66`; after PR 1 | in review; six-stem path deferred to #81 |
| 3 | `enhancement/66-pattern-gen-structure` | `develop` | Roles, chords, strums, sections, rendering, fixtures, real-recording notes, docs | Draft PR [#80](https://github.com/wygarner/streusel/pull/80), `Refs #66`; blocked on PR 2 and AC 13 | rendering complete; draft |

Don't use closing keywords in PRs 1–2, even negated ones.

## Risks and review focus

- **Instrument scope.** Current four-stem separation cannot identify guitar or keys independently. It stays neutral rather than guessing; #81 investigates whether instrument-specific separation can meet runtime, quality, privacy and cost requirements.
- **Synthetic tuning bias.** Like today's thresholds, the E6 and E8–E10 thresholds are tuned on synthesized fixtures. AC 13 must actually run before closing.
- **Runtime and image size** (E2, E5). These are measured in PR 2, with the stop rule above.
- **`arrange` and repeated sections.** #68's task brief flags that a section's repeat must restart at bar 1. PR 3's equivalence test (AC 8) proves it.
- **Schema drift.** The worker image's schema and the shared package must change together. Review that `pnpm schema` output is committed in PR 1 and that the worker image copies it.
