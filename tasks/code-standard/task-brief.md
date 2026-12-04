---
title: Streusel code standard — comments, named groups, sections, chords, Strudel visuals and sliders
type: enhancement
issue: 68
status: approved
---

# Task brief: Streusel code standard

## Links

- Product brief: [product-brief.md](product-brief.md)
- Durable product doc: [Streusel code standard](../../docs/product-docs/features/code-standard/README.md). The plan meets all nine acceptance criteria.
- Issue: [#68](https://github.com/wygarner/streusel/issues/68) (`enhancement`, open)
- Product and plan PR: [#69](https://github.com/wygarner/streusel/pull/69) into `develop`. It links #68 without closing it.
- Downstream: [#66 structured imports](../structured-imports/task-brief.md), which follows this standard. It is planned after this task and depends on PR 3 below.
- System contracts:
  - [architecture.md](../../docs/system-docs/engineering/architecture.md): untrusted code and the opaque-origin sandbox, AI path, observability;
  - [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md): protocol `v: 1`, CSPs, self-contained player, startup budgets;
  - [stack.md](../../docs/system-docs/engineering/stack.md): Strudel packages, branch model, GitHub Issues;
  - [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md): unchanged (no new variables);
  - [job-queue.md](../../docs/system-docs/engineering/job-queue.md): unchanged.
- Package contracts:
  - [packages/pattern-gen/README.md](../../packages/pattern-gen/README.md): output format and headless trust boundary;
  - [packages/prompts/README.md](../../packages/prompts/README.md): prompt versions, eval checks;
  - [packages/strudel-docs/README.md](../../packages/strudel-docs/README.md): snapshot exclusions;
  - `apps/web/src/protocol/player.ts`.

## Outcome

All Strudel code Streusel writes follows one standard. Create can display Strudel's own visuals below the editor and drive Strudel `slider(...)` controls live. Pattern code still runs only in the opaque-origin player: no `allow-same-origin`, and no evaluator in the app bundle.

## Findings that shape the plan

- `@strudel/draw@1.2.6` is already installed as a transitive dependency. Its `getDrawContext()` creates a `position:fixed` full-window canvas. Inside the player iframe, that canvas *is* the visual area. Making Create's player frame visible below the editor therefore gives visuals a surface without moving code out of the sandbox.
- `@strudel/transpiler@1.2.6`, which the player already uses, rewrites `slider(v, min, max, step)` to `sliderWithID('slider_<offset>', …)`. It returns `widgets` with each slider's source range, value, min, max and step. On strudel.cc, `@strudel/codemirror` supplies `sliderWithID` and the editor widget. Streusel can't load that package in the parent, because it bundles the evaluator. The player supplies `sliderWithID` instead, and the parent's plain CodeMirror draws the control.
- `registerWidgetType` (transpiler) enables the inline `_pianoroll`/`_punchcard`/`_scope`/`_spectrum`/`_spiral`/`_pitchwheel` forms. `scope` and `spectrum` come from `@strudel/webaudio`, which is already loaded.
- `arrange(...)` exists in `@strudel/core@1.2.6`.

## Engineering decisions

| # | Decision | Reason |
|---|---|---|
| E1 | **Standard constants in `packages/shared/src/code-standard.ts`** (re-exported). These are `INSTRUMENTS` (`drums`, `bass`, `rhythmGuitar`, `leadGuitar`, `guitar`, `keys`, `other`), `INSTRUMENT_COLORS` (one CSS named colour each, fixed), `INSTRUMENT_LABELS` (comment words), `HEADER_DETAILS` (`import`, `create`), `VOLUME_SLIDER` (`{ value: 0.8, min: 0, max: 1 }`) and `SLIDER_STEP` (0.01). They are pure data with no runtime dependencies. | pattern-gen, prompts (Markdown kept in step by a test, as with `DRUM_SOUNDS`) and the web share one source. Colours never drift between imports and agent output. |
| E2 | **Generated form (short track, no sections).** In order: the `// @details …` header, then `setcpm(<bpm>/4)`, then named material (`const chords = …`), then one `const` per instrument. A multi-part instrument is an object of named parts (`const drums = { kick: …, snare: … }`). A single-part instrument is a plain value. The track ends with one **mix** `stack(…)`, with one line per instrument: `stack(...Object.values(drums)).color("<c>").gain(slider(0.8, 0, 1)),` or `bass.color("<c>").gain(…),`. A closing `.pianoroll()` follows the mix. The section form is in E3. | Commenting out an object field mutes a part, and commenting out a mix line mutes the instrument everywhere (AC 6). It uses only Strudel and plain JS, so the code still runs unchanged on strudel.cc. |
| E3 | **Section form (used by #66).** Each section is `const A = { drums: { … }, bass: …, … }`. The song order is `const song = [[8, A], [8, B], [8, A]]`, a single line. A visible three-line helper, `const play = (name) => arrange(...song.map(([bars, section]) => [bars, group(section[name])]))` with `group = (g) => g === undefined ? silence : g instanceof Object && !g._Pattern ? stack(...Object.values(g)) : g`, feeds the same mix lines: `play("drums").color(…).gain(slider(…)),`. A comment above the helper explains it. Editing `song` to `[[8, B]]` plays one section. The PR 3 implementer may adjust the helper's exact text if a pinned-version constraint requires it, but must keep it pure Strudel/JS, at most five lines, and must keep the AC 6 muting properties. | This meets #66's lettered sections and readable arrangement plus song-wide one-line muting, without Streusel-only helpers in the player scope. |
| E4 | **Visual surface = Create's player iframe.** Create's `PlayerFrame` gains a `visual` mode. While a visual is active the frame is visible below the editor, at a fixed height (`clamp(120px, 28vh, 240px)`), with `pointer-events-none` except while audio is blocked. Otherwise it stays collapsed (`h-0`) as today. The Sounds page and the Sounds tab frames never show visuals. | Drawing stays inside the opaque origin. The editor keeps most of the height (AC 4). |
| E5 | **Player loads `@strudel/draw@1.2.6` (pinned as a direct `apps/web` dependency).** It is registered in `evalScope`, with the transpiler's widget types registered for the six inline forms. A non-inline call (`.pianoroll()` and the rest) draws on the full-frame canvas, overlaid as on strudel.cc. Inline `_x()` forms each get an equal-height row on the same canvas, at most four rows (more are ignored with one console warning). Stop calls `cleanupDraw` to clear. On a pattern error the last frame freezes. | Strudel's own visuals (operator decision), with one surface. |
| E6 | **Protocol additions (`v: 1`, additive).** Player → parent: `playing` gains optional `visual: boolean`, and a new `{ type: 'sliders', id, sliders: [{ sliderId, from, to, value, min, max, step }] }` is sent after each successful evaluate. It is bounded to 64 sliders, `sliderId` matches `/^slider_\d{1,7}$/`, all numbers are finite, and `from < to ≤ 1_000_000`. Parent → player: `{ type: 'slider', sliderId, value }`, where `value` is a finite number. It is accepted only by Create's frame. The Sounds frames ignore it. | Only a number derived from editor text crosses, which keeps the "only editor text" rule. Player data stays untrusted: it is validated and rendered as numbers only. |
| E7 | **Player `sliderWithID(id, value, min, max)`** returns `ref(() => sliderValues[id] ?? value)`. `slider` messages update `sliderValues[id]` with no re-evaluate, and the next scheduler query hears the change. A new `evaluate` resets `sliderValues` to the values in the code. | This is strudel.cc's behaviour: dragging doesn't restart playback, and re-evaluating keeps the dragged value because the dragged value is written into the code (E8). |
| E8 | **Parent slider widget.** A CodeMirror `ViewPlugin` and `Decoration.widget` render an `<input type="range">` next to each slider's first argument, using the ranges from the last `sliders` message. The ranges are mapped through later document changes and dropped when the edit touches them. Dragging sends `slider` messages, throttled to animation frames, and rewrites the literal as one undo step per drag gesture (`userEvent: 'input.slider'`). The value is formatted to the step's precision. While AI streaming makes the editor read-only, the widgets are disabled. | One undo per gesture keeps history usable. Mapping keeps widgets aligned while the user types elsewhere. |
| E9 | **Headless evaluator stubs.** `ensureScope()` registers `slider`/`sliderWithID` as pure functions that return the value, and adds no-op `Pattern.prototype` methods for the six visuals and their `_` forms. `.color()` is core and already works. `@strudel/draw` is **not** imported in Node. | Pattern-gen tests and the AI eval can evaluate standard code without a DOM, and the headless trust boundary is unchanged. |
| E10 | **Conformance checker `checkStandard(code, { kind: 'import' | 'create' })`** in `@streusel/pattern-gen` (browser-safe, no evaluation). It checks the header tag, `setcpm(<n>/4)`, at least one instrument `const` named from `INSTRUMENTS`, the mix `stack` with `.color()` values matching `INSTRUMENT_COLORS`, a trailing `.pianoroll()`, and for `import`, one `slider(` per mix line. It returns named failures. The pattern-gen snapshot tests and the prompts eval both use it. | One definition of "follows the standard" (AC 1–2). |
| E11 | **Prompt v4.** It adds `prompts/v4/` (v3 plus a new `code-standard.md`, with an updated `code-rules.md` that replaces the "one `stack(...)` with comments" rule) and `AI_PROMPT_VERSIONS += 'v4'` in shared, with the same block types and tools as v3. `buildProviderRequest` gets the v4 settings (same model and limits). The web switches to v4. The eval adds checks 15–18: (15) `checkStandard(kind:'create')` on new-track fixtures, (16) colours match the fixed map, (17) at most two sliders unless the fixture asks for controls, (18) edit fixtures keep the original layout (no header or mix added unless asked). It reports v3 and v4 separately. | The agent follows the standard for new tracks and preserves the user's style on edits. |
| E12 | **Docs snapshot.** Remove `learn/visual-feedback` and `learn/colors` from `EXCLUDED_PAGES` and regenerate `src/content/*`. | AC 9. The agent can then look up visuals. |
| E13 | **Inserts.** `sound-insertion.ts` starters already use double-quoted strings. Add a starter-form test (quotes, no trailing junk). Pattern inserts are unchanged. | AC 3 with no behaviour change. |
| E14 | **Staged rollout.** In order: PR 1 adds standard constants, stubs and the checker, with no output change. PR 2 adds the player and web visuals and sliders. PR 3 changes pattern-gen's import output. PR 4 adds prompt v4, the eval and the docs snapshot. Each PR starts from `develop` after its prerequisite merges, with no nested branches. | Generated code never uses `.pianoroll()` or `slider(` before the player supports them, so every merge is releasable. |

## Ordered subtasks (narrow → wide)

### PR 1: shared constants, headless stubs, checker (`enhancement/68-standard-core`)

1. `packages/shared/src/code-standard.ts`, plus its export in `index.ts`, and unit tests (unique colours, known instruments).
2. `packages/pattern-gen/src/headless.ts`: E9 stubs, plus tests that evaluate `.pianoroll()`, `._scope()`, `slider(0.5,0,1)` and `.color()` code to events with no DOM.
3. `packages/pattern-gen/src/standard.ts`: `checkStandard`, exported from `index.ts`, with good and bad fixtures in `src/standard.test.ts`.
4. README sections for both packages.

### PR 2: visuals and sliders in Create (`enhancement/68-player-visuals-sliders`)

1. `apps/web/package.json`: add `@strudel/draw` `1.2.6` as a direct dependency (lockfile).
2. `apps/web/src/protocol/player.ts`: E6 schemas, with tests for bounds, regex and finite numbers, rejecting oversized arrays.
3. `apps/web/src/player/main.ts`: `evalScope` adds draw; register widget types; `sliderWithID`; the `slider` handler; post `sliders` and `playing.visual`; `cleanupDraw` on stop; inline-row layout (E5).
4. `apps/web/src/features/player/PlayerFrame.tsx` and `usePlayer`: the visual mode (E4). `apps/web/src/features/editor/PatternPanel.tsx` places the frame below the editor.
5. `apps/web/src/features/editor/slider-widgets.ts` (new) and `CodeEditor.tsx`: E8, with unit tests for mapping, undo grouping, read-only and formatting.
6. `apps/web/e2e/visuals.spec.ts` (new): pianoroll makes a non-blank canvas in the frame below the editor; Stop clears it; code without a visual keeps the frame collapsed; a slider drag changes the code literal and the player receives the value without a new `evaluate` (asserted through a test hook in dev builds only), with no restart (no `stopped`/`playing` pair). `e2e/sandbox.spec.ts` must pass unchanged.
7. `docs/system-docs/engineering/player-sandbox.md`: the protocol rows, the visual surface, the new dependency, and new startup and size measurements against the budgets (+500 ms Play-enabled, +150 KB gzip).

### PR 3: imports follow the standard (`enhancement/68-pattern-gen-standard`)

1. `packages/pattern-gen/src/render.ts` and `generate.ts`: E2 form with the header `@details Imported from audio with Streusel. Sections, instruments and chords are estimates.`, then `setcpm`, then instrument consts mapped from today's stems (drums → `drums` object of hit parts; bass → `bass`; `other` → `other`; `vocals` is dropped per #66's decision, recorded in the README), then the mix with colours, volume sliders and `.pianoroll()`.
2. Regenerate the snapshots. Round-trip tests still pass through the headless stubs. `checkStandard(kind:'import')` passes for every fixture. Add muting tests: comment out each field and each mix line, then evaluate.
3. The pattern-gen README output section and the `docs/product-docs/features/pattern-gen` status note.

### PR 4: agent, eval, docs snapshot (`enhancement/68-prompt-v4`)

1. `packages/strudel-docs/scripts/snapshot.mjs` (E12), the regenerated `src/content/*`, and tests.
2. `packages/shared/src/ai.ts`: `v4` in `AI_PROMPT_VERSIONS`.
3. `packages/prompts/prompts/v4/*.md`, `src/v4/system.ts`, `src/index.ts` (v4 settings), regenerated `src/generated/prompts.ts`, and a test that the Markdown colour table matches `INSTRUMENT_COLORS`.
4. `packages/prompts/src/eval/checks.ts` and `fixtures/`: checks 15–18 and new fixtures (a new track with controls, a new track without, an edit that keeps the style). `report.ts` shows per-version results.
5. `apps/web/src/features/ai/*`: switch to `v4`.
6. `apps/web/src/features/editor/sound-insertion.test.ts`: the starter-form test (E13).
7. Docs: the prompts README, the strudel-docs README, the code-standard product doc status. **Closes #68.**

## Preserved contracts and privacy promises

- Pattern code is evaluated only in the player iframe (`sandbox="allow-scripts"`, no `allow-same-origin`). `e2e/sandbox.spec.ts` passes unchanged. ESLint `no-restricted-imports` now also bans `@strudel/draw` outside `src/player/`, and the built app bundle still contains no evaluator.
- Player CSP is unchanged: drawing needs no new sources (canvas only, `style-src 'unsafe-inline'` already present). The app CSP is unchanged.
- Parent → player messages carry only editor-derived data: code text, and now numeric slider values. No keys, tokens or app state.
- No automatic playback: visuals and sliders change nothing until Play. Opening a track, inserts and AI edits still never send `evaluate`.
- `ConversionResult`, the API, the job queue, uploads and Postgres are untouched.
- The AI path (#57), the key and the prompt-envelope rules are unchanged, apart from the new allowed version `v4`.
- Existing saved tracks, imports and patterns are never rewritten.

## Success criteria

- Product doc acceptance criteria 1–9 are demonstrated by the tests below.
- Player budgets hold, measured with the player-sandbox.md method and recorded in PR 2.
- No `.pianoroll(` or `slider(` is generated (PR 3 and PR 4) before PR 2 is on `develop`.

## Test plan and commands

GitHub Actions is unavailable because of billing (since 2026-11-20). **Each PR must include local output** from these commands; that output replaces the green-CI gate.

```sh
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck
pnpm --filter @streusel/shared test
pnpm --filter @streusel/pattern-gen test            # stubs, checker, snapshots, round trips, muting
pnpm --filter @streusel/pattern-gen exec vitest run -u   # PR 3 only: accept intended snapshot changes, review the diff
pnpm --filter @streusel/strudel-docs test           # PR 4
pnpm --filter @streusel/prompts test                # PR 4: prompt compile check, colour table, v4 request
pnpm --filter @streusel/prompts build && ANTHROPIC_API_KEY=… pnpm --filter @streusel/prompts eval   # PR 4, operator-run, non-blocking; report v3 vs v4
pnpm --filter @streusel/web test                    # protocol, slider widgets, PlayerFrame
pnpm test:e2e                                       # PR 2+: sandbox.spec.ts (unchanged) + visuals.spec.ts
```

No Python is touched.

## Database migration plan

**No migration.** No table, column or constraint changes.

## Logging and alerting

There is no server logging change. The API and worker are untouched. Browser-side handling:

| Failure | Where handled | User sees | Safe console fields |
|---|---|---|---|
| Draw package or canvas initialisation fails | `player/main.ts` init | Playback works and no visual shows | `console.warn('Visual unavailable', { kind })` |
| Visual throws while drawing | Player draw callback | Last frame freezes and audio continues | `console.warn('Visual failed', { visual: '<name>' })` (the function name only, never code) |
| Invalid `sliders` message from the player | `readFromPlayer` | No widgets | Ignored silently, as with other invalid messages |
| More than four inline visuals | Player | The first four show | One `console.warn('Too many inline visuals', { count })` |
| `slider` message for an unknown id | Player | Nothing | Ignored |

No code, slider values, track names or prompts are logged. Alerting: none (stack.md).

## Branches and PRs

| # | Branch | Into | Scope | Issue linkage | Status |
|---|---|---|---|---|---|
| Product + plan | `enhancement/68-code-standard-product-brief` | `develop` | Product doc, product brief, this task brief | PR [#69](https://github.com/wygarner/streusel/pull/69), `Refs #68` | merged by human 2026-11-22 (`2aa9a76`); plan approved |
| 1 | `enhancement/68-standard-core` | `develop` | Shared constants, headless stubs, `checkStandard` | PR [#70](https://github.com/wygarner/streusel/pull/70), `Refs #68` | merged by human 2026-11-22 (`597eac3`) |
| 2 | `enhancement/68-player-visuals-sliders` | `develop` | Player draw and sliders, protocol, visual area, editor widgets, e2e, player-sandbox.md | PR [#71](https://github.com/wygarner/streusel/pull/71), `Refs #68`; after PR 1 | merged by human 2026-11-22 (`954b052`) |
| 3 | `enhancement/68-pattern-gen-standard` | `develop` | Import output in the standard form | PR [#72](https://github.com/wygarner/streusel/pull/72), `Refs #68`; after PR 2 | merged by human 2026-11-22 (`dc8ec5f`) |
| 4 | `enhancement/68-prompt-v4` | `develop` | Docs snapshot, prompt v4, eval checks 15–18, web v4, insert test | PR [#73](https://github.com/wygarner/streusel/pull/73), `Refs #68` (see the E11 note); after PR 3 | in review |

**E11 implementation note (PR 4, for `/engineering`).** E11 assumed the web app already used the v3 agent. It doesn't: `apps/web/src/features/ai/generate.ts` still sends the v2 chat (`CHAT_PROMPT_VERSION`), because #54 PR 4 (`enhancement/54-create-agent-web`, the web agent) hasn't started. PR 4 therefore ships v4 as the agent version (`AGENT_PROMPT_VERSION = 'v4'`), so #54's web agent picks it up when it lands, and does **not** change the web app. It uses `Refs #68`, not `Closes`. **Decision (operator, 2026-11-22): option (a).** #68 is complete when PR 4 merges; because PR 4 uses `Refs`, `/engineering` closes the Issue by hand during completion. Create's chat adopts the standard when #54 PR 4 (`enhancement/54-create-agent-web`) switches the web app to the agent: that PR must send `AGENT_PROMPT_VERSION` (v4), not v3, and the live eval (v4 vs v3) must show no regression before it merges.

Use `Refs #68` in PRs 1–3. Per repository memory, any "closes/fixes #68" wording, even negated, closes the Issue.

## Risks and review focus

- **Sandbox boundary (PR 2).** The new message types must stay strictly validated. Review that the parent never sends anything but code and numbers, that slider ids and ranges from the player are bounded, and that the visual frame's pointer events stay disabled except for the audio-start click.
- **Scheduler behaviour.** `ref()`-based sliders must change the sound without a restart. The e2e test proves this.
- **Budgets.** `@strudel/draw` adds to `player.html`. Measure, and if the budget is exceeded, stop and report rather than lazy-load from the server, because the player must stay self-contained.
- **`arrange` and repeated sections.** `arrange` (core 1.2.6) applies `section.fast(cycles)` and then `stepcat`. PR 3 must prove with headless evaluation that a section's second appearance starts at its bar 1 rather than continuing from where its first appearance stopped. If it doesn't, PR 3 adjusts the E3 helper (for example, with explicit per-occurrence offsets), still in pure Strudel.
- **E3 helper readability.** If reviewers find the `play`/`group` helper too clever, route the readability trade-off to `/product` rather than changing the muting guarantees.
- **Prompt compliance.** The v4 eval scores conformance. A regression against v3 on existing checks blocks the web switch.
