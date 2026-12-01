---
title: "Create: loop a section from the seek bar"
type: enhancement
issue: 176
status: in review
---

# Task brief: Section looping

- **Product brief:** [product-brief.md](product-brief.md)
- **Issue:** [#176](https://github.com/wygarner/streusel/issues/176)
- **System contract:** [player-sandbox.md § Seek, pause and resume](../../docs/system-docs/engineering/player-sandbox.md#seek-pause-and-resume-173)

## Decisions

- **E1. Loop inside the pattern, not the scheduler.** `editPattern` wraps each evaluated pattern. Scheduler ticks are 50 ms, too coarse for a loop point.
- **E2. Clock cycles stay linear.** The app and player share `songCycle`. Ending or moving a loop seeks the clock to the song's place.
- **E3. The app owns the toggle** and derives the range from the song map; the player receives whole cycles only.

## Subtasks

`protocol/{loop,player}.ts`, then `player/{loop,main,visuals}.ts`, then `features/player` and `PatternPanel`, then docs. No API, worker, database, storage, CSP or logging change.

## Tests

Web typecheck, unit tests, the full Playwright suite, eslint and prettier.

## Branch / PR table

| Purpose | Branch | Target | Issue link | Status |
|---|---|---|---|---|
| Product docs, plan and implementation | `enhancement/176-seek-bar-loop` | `develop` | Completes the Issue | Open |
