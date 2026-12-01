---
title: "Create: seek bar with pause and resume"
type: enhancement
issue: 173
status: approved
---

# Task brief: Create seek bar

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable product doc:** [Create seek bar](../../docs/product-docs/features/create-seek-bar/README.md) (criteria 1–16)
- **Issue:** [#173](https://github.com/wygarner/streusel/issues/173) (`enhancement`)
- **System contracts:** [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md), [architecture.md](../../docs/system-docs/engineering/architecture.md), [stack.md](../../docs/system-docs/engineering/stack.md)

**Human approval:** the operator merged the specification and said "implement" on 2026-12-01, which approves this plan. Merging the implementation PR needs a separate approval.

## Engineering decisions

- **E1. The parent owns the position.** Stopped and paused positions live in `usePlayer` memory only. `evaluate` gains an optional `from` cycle, used only when nothing is playing.
- **E2. Three messages:** parent → player `pause` and `seek { cycle }`; player → parent `paused { id, cycle }`. Numbers only, bounded by `MAX_CLOCK_CYCLE`. A player with no Create evaluation ignores both, so preview-only players do too.
- **E3. Pause is stop plus remember.** Strudel's `Cyclist.pause()` keeps the clock phase, and on resume it skips ahead through the paused time. The player reads `lastEnd`, stops the scheduler, and Resume is an `evaluate` with that `from`.
- **E4. A seek while playing sets `lastEnd` and re-anchors** (`num_ticks_since_cps_change = 0`). The next tick queries from the target at the existing clock phase: no restart, gap or overlap. Fields are checked first; if one is missing, the seek is refused, and Pause becomes Stop.
- **E5. Visuals.** Pause cancels Strudel's animations and keeps the last frame. After a jump the `Drawer` is cleared and refilled, and each recorded `.draw()` is re-run to refill its lookahead.
- **E6. Stale clocks.** After a seek the parent ignores clocks until one is anchored at the target (or 1 s passes), so the position doesn't jump back.
- **E7. The song map is parsed in the app as text** (`songMap.ts`).

## Subtasks

1. Shared contracts: `apps/web/src/protocol/player.ts` and its tests.
2. API, worker, database: none.
3. Web client: `player/transport.ts`, `player/main.ts`, `player/visuals.ts`; `features/player/{usePlayer,songMap}.ts`, `SeekBar.tsx`; `features/editor/PatternPanel.tsx`; unit and e2e tests.
4. Docs: `player-sandbox.md`, the durable doc, Create workspace.

## Preserve

The opaque-origin sandbox, CSPs and evaluator-free app bundle; Update keeping the position; sliders, highlights and Keys clock alignment; nothing new stored.

## Migration, logging and alerting

No migration. One new console warning, `Seek unavailable`, with no content, where the player refuses a seek or pause. Code, song maps and positions are never logged.

## Test plan

```sh
pnpm --filter @streusel/web typecheck
pnpm --filter @streusel/web test
pnpm --filter @streusel/web test:e2e
pnpm exec eslint apps packages && pnpm exec prettier --check apps docs tasks
```

## Branch / PR table

| Purpose | Branch | Target | Issue link | Status |
|---|---|---|---|---|
| Product specification | `docs/create-seek-bar-product-brief` | `develop` | Refs #173 | Merged: [#174](https://github.com/wygarner/streusel/pull/174) |
| Plan and implementation | `enhancement/173-create-seek-bar` | `develop` | Completes the Issue (closing keyword only in that PR) | Merged: [#175](https://github.com/wygarner/streusel/pull/175) |
